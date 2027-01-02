/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.tvsignin

import com.metrolist.music.deviceconnect.DeviceConnectProtocol.receive
import com.metrolist.music.deviceconnect.DeviceConnectProtocol.send
import com.metrolist.music.deviceconnect.DeviceConnectProtocol.str
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.net.Socket
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.MessageDigest
import java.security.SecureRandom
import java.security.spec.ECGenParameterSpec
import java.security.spec.X509EncodedKeySpec
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

/** The YouTube Music sign-in a phone passes to a TV. [library]: how to share the library too, from SharedLibrary. */
@Serializable
data class TvAccount(
    val cookie: String,
    val visitorData: String,
    val dataSyncId: String,
    val authUser: String,
    val name: String = "",
    val email: String = "",
    val handle: String = "",
    val library: String? = null,
)

/**
 * Passes a sign-in from a phone to a TV on the same Wi-Fi.
 *
 * The TV shows a code. Both sides make a fresh Diffie-Hellman key for each try and mix the code into it, so
 * someone listening learns nothing, and someone in the middle can't go on without the code. The phone sends
 * the account only after the TV has proved it knows the code too. The code is stretched with PBKDF2, which
 * makes guessing it from a recorded try take far longer than the few minutes it is valid.
 */
object TvSignIn {
    const val SERVICE_TYPE = "_baajatv._tcp."
    const val CODE_LENGTH = 8

    /** No 0/O or 1/I/L, which look alike on a TV across the room. */
    private const val CODE_LETTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
    private const val STRETCH_ROUNDS = 120_000
    private const val TIMEOUT_MS = 15_000

    private val random = SecureRandom()
    private val json = Json { ignoreUnknownKeys = true }

    sealed interface Received {
        data class Account(val account: TvAccount) : Received

        data object WrongCode : Received

        data object Failed : Received
    }

    enum class Sent { DONE, WRONG_CODE, FAILED }

    fun newCode(): String = buildString { repeat(CODE_LENGTH) { append(CODE_LETTERS[random.nextInt(CODE_LETTERS.length)]) } }

    /** "k7qm 4xpt" and "K7QM-4XPT" are the same code. */
    fun cleanCode(typed: String): String = typed.uppercase().filter { it in CODE_LETTERS }.take(CODE_LENGTH)

    /** The TV's side of one try. */
    fun receive(
        socket: Socket,
        code: String,
    ): Received =
        runCatching {
            socket.soTimeout = TIMEOUT_MS
            val reader = socket.getInputStream().bufferedReader()
            val writer = socket.getOutputStream().bufferedWriter()
            val own = newKeyPair()
            val salt = ByteArray(16).also(random::nextBytes)
            writer.send(message("tv") { put("key", own.public.encoded.text()); put("salt", salt.text()) })

            val hello = reader.receive()?.takeIf { it.str("type") == "phone" } ?: return Received.Failed
            val phoneKey = hello.bytes("key")
            val keys = sessionKeys(own, phoneKey, code, tvKey = own.public.encoded, phoneKey = phoneKey, salt = salt)
            if (!MessageDigest.isEqual(hello.bytes("proof"), keys.phoneProof)) {
                writer.send(message("wrong_code"))
                return Received.WrongCode
            }
            writer.send(message("ready") { put("proof", keys.tvProof.text()) })

            val sealed = reader.receive()?.takeIf { it.str("type") == "account" } ?: return Received.Failed
            val plain = cipher(Cipher.DECRYPT_MODE, keys.data, sealed.bytes("iv")).doFinal(sealed.bytes("data"))
            val account = json.decodeFromString(TvAccount.serializer(), plain.decodeToString())
            writer.send(message("done"))
            Received.Account(account)
        }.getOrDefault(Received.Failed)

    /** The phone's side of one try. */
    fun send(
        socket: Socket,
        code: String,
        account: TvAccount,
    ): Sent =
        runCatching {
            socket.soTimeout = TIMEOUT_MS
            val reader = socket.getInputStream().bufferedReader()
            val writer = socket.getOutputStream().bufferedWriter()
            val hello = reader.receive()?.takeIf { it.str("type") == "tv" } ?: return Sent.FAILED
            val own = newKeyPair()
            val tvKey = hello.bytes("key")
            val keys = sessionKeys(own, tvKey, code, tvKey = tvKey, phoneKey = own.public.encoded, salt = hello.bytes("salt"))
            writer.send(message("phone") { put("key", own.public.encoded.text()); put("proof", keys.phoneProof.text()) })

            val answer = reader.receive() ?: return Sent.FAILED
            if (answer.str("type") == "wrong_code") return Sent.WRONG_CODE
            if (answer.str("type") != "ready" || !MessageDigest.isEqual(answer.bytes("proof"), keys.tvProof)) return Sent.FAILED

            val iv = ByteArray(12).also(random::nextBytes)
            val plain = json.encodeToString(TvAccount.serializer(), account).encodeToByteArray()
            val data = cipher(Cipher.ENCRYPT_MODE, keys.data, iv).doFinal(plain)
            writer.send(message("account") { put("iv", iv.text()); put("data", data.text()) })
            if (reader.receive()?.str("type") == "done") Sent.DONE else Sent.FAILED
        }.getOrDefault(Sent.FAILED)

    private class SessionKeys(
        val phoneProof: ByteArray,
        val tvProof: ByteArray,
        val data: ByteArray,
    )

    private fun sessionKeys(
        own: KeyPair,
        other: ByteArray,
        code: String,
        tvKey: ByteArray,
        phoneKey: ByteArray,
        salt: ByteArray,
    ): SessionKeys {
        val shared =
            KeyAgreement.getInstance("ECDH").run {
                init(own.private)
                doPhase(KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(other)), true)
                generateSecret()
            }
        val stretched =
            SecretKeyFactory
                .getInstance("PBKDF2WithHmacSHA256")
                .generateSecret(PBEKeySpec(cleanCode(code).toCharArray(), salt, STRETCH_ROUNDS, 256))
                .encoded
        val master = hmac(stretched, shared + tvKey + phoneKey + salt)
        return SessionKeys(
            phoneProof = hmac(master, "phone".toByteArray()),
            tvProof = hmac(master, "tv".toByteArray()),
            data = hmac(master, "data".toByteArray()),
        )
    }

    private fun newKeyPair(): KeyPair =
        KeyPairGenerator.getInstance("EC").run {
            initialize(ECGenParameterSpec("secp256r1"), random)
            generateKeyPair()
        }

    private fun hmac(
        key: ByteArray,
        data: ByteArray,
    ): ByteArray = Mac.getInstance("HmacSHA256").run { init(SecretKeySpec(key, "HmacSHA256")); doFinal(data) }

    private fun cipher(
        mode: Int,
        key: ByteArray,
        iv: ByteArray,
    ): Cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(mode, SecretKeySpec(key, "AES"), GCMParameterSpec(128, iv)) }

    private inline fun message(
        type: String,
        content: kotlinx.serialization.json.JsonObjectBuilder.() -> Unit = {},
    ): JsonObject = buildJsonObject { put("type", type); content() }

    private fun ByteArray.text(): String = Base64.getEncoder().encodeToString(this)

    private fun JsonObject.bytes(key: String): ByteArray = Base64.getDecoder().decode(requireNotNull(str(key)) { "No $key" })
}
