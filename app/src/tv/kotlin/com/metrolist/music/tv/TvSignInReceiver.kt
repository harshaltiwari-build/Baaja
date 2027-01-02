/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.tv

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Build
import androidx.core.content.getSystemService
import com.metrolist.innertube.YouTube
import com.metrolist.music.App
import com.metrolist.music.constants.AccountChannelHandleKey
import com.metrolist.music.constants.AccountEmailKey
import com.metrolist.music.constants.AccountNameKey
import com.metrolist.music.constants.BaajaAccountImageKey
import com.metrolist.music.constants.DataSyncIdKey
import com.metrolist.music.constants.InnerTubeAuthUserKey
import com.metrolist.music.constants.InnerTubeCookieKey
import com.metrolist.music.constants.VisitorDataKey
import com.metrolist.music.sharedlibrary.SharedLibrary
import com.metrolist.music.tvsignin.TvAccount
import com.metrolist.music.tvsignin.TvSignIn
import com.metrolist.music.utils.safeDataStoreEdit
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import timber.log.Timber
import java.net.ServerSocket
import java.net.Socket

internal sealed interface TvSignInState {
    data class Waiting(val code: String) : TvSignInState

    data object Checking : TvSignInState

    data object Rejected : TvSignInState

    data object NoNetwork : TvSignInState

    data object Done : TvSignInState
}

/** Waits for a phone to pass its sign-in on. Exists only while the sign-in page is open. */
internal class TvSignInReceiver(
    context: Context,
    private val save: suspend (TvAccount) -> Boolean,
) {
    private val nsd = context.applicationContext.getSystemService<NsdManager>()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val _state = MutableStateFlow<TvSignInState>(TvSignInState.Waiting(TvSignIn.newCode()))
    val state = _state.asStateFlow()

    @Volatile private var server: ServerSocket? = null

    @Volatile private var client: Socket? = null
    private var registration: NsdManager.RegistrationListener? = null
    private var wrongCodes = 0

    /** Opens the door for phones; the port it listens on, or null when the TV has no network to use. */
    fun start(): Int? {
        val socket =
            runCatching { ServerSocket(0) }.getOrElse {
                _state.value = TvSignInState.NoNetwork
                return null
            }
        server = socket
        advertise(socket.localPort)
        scope.launch {
            while (isActive) {
                val phone = runCatching { socket.accept() }.getOrNull() ?: break
                client = phone
                phone.use { answer(it) }
                if (_state.value == TvSignInState.Done) break
            }
        }
        scope.launch {
            while (isActive) {
                delay(CODE_LIFETIME_MS)
                if (_state.value is TvSignInState.Waiting) newCode()
            }
        }
        return socket.localPort
    }

    private suspend fun answer(phone: Socket) {
        val code = (_state.value as? TvSignInState.Waiting)?.code ?: return
        when (val received = TvSignIn.receive(phone, code)) {
            is TvSignIn.Received.Account -> {
                _state.value = TvSignInState.Checking
                _state.value = if (save(received.account)) TvSignInState.Done else TvSignInState.Rejected
            }

            TvSignIn.Received.WrongCode -> if (++wrongCodes >= MAX_WRONG_CODES) newCode()

            TvSignIn.Received.Failed -> Unit
        }
    }

    fun newCode() {
        wrongCodes = 0
        _state.value = TvSignInState.Waiting(TvSignIn.newCode())
    }

    private fun advertise(port: Int) {
        val info =
            NsdServiceInfo().apply {
                serviceName = tvName
                serviceType = TvSignIn.SERVICE_TYPE
                setPort(port)
            }
        val listener =
            object : NsdManager.RegistrationListener {
                override fun onServiceRegistered(info: NsdServiceInfo) = Unit

                override fun onRegistrationFailed(
                    info: NsdServiceInfo,
                    errorCode: Int,
                ) {
                    Timber.w("TV sign-in: advertising failed (%d)", errorCode)
                    _state.value = TvSignInState.NoNetwork
                }

                override fun onServiceUnregistered(info: NsdServiceInfo) = Unit

                override fun onUnregistrationFailed(
                    info: NsdServiceInfo,
                    errorCode: Int,
                ) = Unit
            }
        registration = listener
        runCatching { nsd?.registerService(info, NsdManager.PROTOCOL_DNS_SD, listener) }
            .onFailure { _state.value = TvSignInState.NoNetwork }
    }

    fun stop() {
        registration?.let { runCatching { nsd?.unregisterService(it) } }
        registration = null
        runCatching { server?.close() }
        runCatching { client?.close() }
        scope.cancel()
    }

    companion object {
        val tvName: String get() = "Baaja TV (${Build.MODEL})"
        private const val MAX_WRONG_CODES = 5
        private const val CODE_LIFETIME_MS = 10 * 60_000L
    }
}

/** Keeps the account only if YouTube Music accepts it. */
internal suspend fun saveTvAccount(
    context: Context,
    sharedLibrary: SharedLibrary,
    account: TvAccount,
): Boolean =
    try {
        YouTube.cookie = account.cookie
        YouTube.visitorData = account.visitorData
        YouTube.dataSyncId = account.dataSyncId
        YouTube.authUser = account.authUser
        val info = YouTube.accountInfo().getOrThrow()
        context
            .safeDataStoreEdit { settings ->
                settings[InnerTubeCookieKey] = account.cookie
                settings[VisitorDataKey] = account.visitorData
                settings[DataSyncIdKey] = account.dataSyncId
                settings[InnerTubeAuthUserKey] = account.authUser
                settings[AccountNameKey] = info.name.ifBlank { account.name }
                settings[AccountEmailKey] = info.email ?: account.email
                settings[AccountChannelHandleKey] = info.channelHandle ?: account.handle
                settings[BaajaAccountImageKey] = info.thumbnailUrl.orEmpty()
            }.also { saved ->
                if (!saved) {
                    App.forgetAccount(context)
                } else {
                    // The sign-in itself worked, so a library that can't be shared must not undo it.
                    account.library?.let { library -> runCatching { sharedLibrary.join(library) }.onFailure { Timber.w("TV sign-in: no shared library") } }
                }
            }
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        Timber.w(e, "TV sign-in: YouTube Music refused the account")
        App.forgetAccount(context)
        false
    }
