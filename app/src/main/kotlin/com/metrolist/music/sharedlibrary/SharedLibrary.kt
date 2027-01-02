package com.metrolist.music.sharedlibrary

import android.content.Context
import android.net.Uri
import android.util.Base64
import androidx.annotation.StringRes
import androidx.core.net.toUri
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import com.metrolist.innertube.utils.parseCookieString
import com.metrolist.music.R
import com.metrolist.music.constants.DataSyncIdKey
import com.metrolist.music.constants.InnerTubeCookieKey
import com.metrolist.music.db.MusicDatabase
import com.metrolist.music.di.ApplicationScope
import com.metrolist.music.utils.contentBlocklist
import com.metrolist.music.utils.dataStore
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.conflate
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import timber.log.Timber
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import java.security.SecureRandom
import javax.inject.Inject
import javax.inject.Singleton

/** [syncedAt]: 0 before the first sync. [problem]: why it isn't syncing now. */
data class SharedLibraryStatus(
    val connected: Boolean = false,
    val email: String? = null,
    val busy: Boolean = false,
    val syncedAt: Long = 0,
    @StringRes val problem: Int? = null,
)

/** Keeps this phone's library the same as the one of the Baaja website, once the person connected them. */
@Singleton
class SharedLibrary
    @Inject
    constructor(
        @ApplicationContext private val context: Context,
        private val database: MusicDatabase,
        @ApplicationScope private val scope: CoroutineScope,
    ) {
        /**
         * [account]: the YouTube account the app was using. Another one has another library.
         * [joined]: another device passed this on, so what the library says about settings wins the first time.
         */
        @Serializable
        private data class Connection(
            val session: String,
            val owner: String,
            val email: String?,
            val account: String,
            val joined: Boolean = false,
        )

        private val files = Files(context)
        private val drive by lazy { LibraryDrive() }
        private val state = MutableStateFlow(SharedLibraryStatus())
        val status: StateFlow<SharedLibraryStatus> = state.asStateFlow()

        @Volatile private var visible = false
        private var watching: Job? = null
        private var triedAt = 0L

        fun start() {
            scope.launch(Dispatchers.IO) {
                val connection = connection() ?: return@launch
                state.update { it.copy(connected = true, email = connection.email) }
                watch()
            }
        }

        /** Gets the website ready to show [signInPage]. When that fails, the page itself says why. */
        suspend fun wakeWebsite() {
            withContext(Dispatchers.IO) {
                try {
                    drive.wake()
                } catch (e: IOException) {
                    Timber.w(e, "Shared library: the website doesn't answer")
                }
            }
        }

        /** The page where the person allows this. It is the website's own sign-in, which then comes back to this app. */
        fun signInPage(): Uri {
            val verifier = ByteArray(32).also(SecureRandom()::nextBytes).base64()
            files.verifier.writeText(verifier)
            val challenge = MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray()).base64()
            return "${LibraryDrive.SITE}/auth/app".toUri().buildUpon()
                .appendQueryParameter("app", context.packageName)
                .appendQueryParameter("challenge", challenge)
                .build()
        }

        /** Whether [link] comes from the sign-in page, in which case it is taken care of. */
        fun handle(link: Uri): Boolean {
            if (link.scheme != context.packageName || link.host != "signin") return false
            val code = link.getQueryParameter("code")
            scope.launch(Dispatchers.IO) {
                if (code == null) state.update { it.copy(problem = R.string.baaja_shared_library_sign_in_failed) } else connect(code)
            }
            return true
        }

        /** What a TV signed in to the same YouTube account needs to share this library too. Null when nothing is shared. */
        suspend fun forAnotherDevice(): String? =
            withContext(Dispatchers.IO) {
                lock.withLock { connection()?.takeIf { it.account == account() }?.let { json.encodeToString(it.copy(joined = true)) } }
            }

        /** Shares the library that [passed], from [forAnotherDevice] of another device, stands for. */
        suspend fun join(passed: String) {
            val connection = json.decodeFromString<Connection>(passed).copy(account = account(), joined = true)
            withContext(Dispatchers.IO) {
                lock.withLock { files.connection.replaceText(json.encodeToString(connection)) }
            }
            state.value = SharedLibraryStatus(connected = true, email = connection.email)
            watch()
        }

        private suspend fun connect(code: String) {
            val verifier = files.verifier.readOrNull() ?: return
            state.update { it.copy(busy = true, problem = null) }
            try {
                val session = drive.finishSignIn(code, verifier)
                val (owner, email) = drive.owner(session)
                lock.withLock {
                    files.connection.replaceText(json.encodeToString(Connection(session, owner, email, account())))
                    files.verifier.delete()
                }
                state.update { SharedLibraryStatus(connected = true, email = email) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Timber.w(e, "Shared library: signing in failed")
                state.update { it.copy(busy = false, problem = R.string.baaja_shared_library_sign_in_failed) }
                return
            }
            sync()
            watch()
        }

        /** Stops sharing. What is on this phone and in the shared library stays as it is. */
        fun disconnect() {
            watching?.cancel()
            scope.launch(Dispatchers.IO) {
                lock.withLock { files.connection.delete() }
                state.value = SharedLibraryStatus()
            }
        }

        fun syncNow() {
            scope.launch(Dispatchers.IO) { sync() }
        }

        private fun watch() {
            watching?.cancel()
            watching =
                scope.launch(Dispatchers.IO) {
                    launch(Dispatchers.Main) {
                        val observer =
                            object : DefaultLifecycleObserver {
                                override fun onStart(owner: LifecycleOwner) {
                                    visible = true
                                }

                                override fun onStop(owner: LifecycleOwner) {
                                    visible = false
                                    scope.launch(Dispatchers.IO) { sync(look = false) }
                                }
                            }
                        val lifecycle = ProcessLifecycleOwner.get().lifecycle
                        lifecycle.addObserver(observer)
                        try {
                            // Only while Baaja is on the screen: this is how a change made on the website shows up here.
                            lifecycle.currentStateFlow.map { it.isAtLeast(Lifecycle.State.STARTED) }.distinctUntilChanged().collectLatest { shown ->
                                while (shown) {
                                    // Leaving the app must not stop a sync halfway.
                                    scope.launch(Dispatchers.IO) { sync() }.join()
                                    delay(LOOK_EVERY)
                                }
                            }
                        } finally {
                            withContext(NonCancellable) { lifecycle.removeObserver(observer) }
                        }
                    }
                    launch {
                        val settings = context.dataStore.data.map { prefs -> SharedSettings.all.map { "${it.read(prefs)}" } }.distinctUntilChanged()
                        combine(database.sharedLibraryDao.changes(), settings, context.contentBlocklist) { _, _, _ -> }
                            .drop(1)
                            .conflate()
                            .collect {
                                delay(if (visible) SOON else LATER)
                                sync(look = false)
                            }
                    }
                }
        }

        /** [look]: also find out whether another device changed something, which needs the internet. */
        private suspend fun sync(look: Boolean = true) =
            lock.withLock {
                val connection = connection() ?: return@withLock
                if (connection.account != account()) {
                    state.update { it.copy(problem = R.string.baaja_shared_library_other_account) }
                    return@withLock
                }
                try {
                    val signedIn = "SAPISID" in parseCookieString(context.dataStore.data.first()[InnerTubeCookieKey].orEmpty())
                    val sync = LibrarySync(LibraryStore(context, database, youTube = signedIn), settingsFromHere = !connection.joined)
                    val known = known(connection.owner)
                    val again = known?.unfinished == true && look && System.currentTimeMillis() - triedAt > TRY_AGAIN_EVERY
                    val changed = known == null || known.sum == null || again || sync.changedHere(known)
                    if (!look && !changed) return@withLock
                    val file = drive.find(connection.session)
                    if (changed || file?.sum != known.sum) {
                        state.update { it.copy(busy = true) }
                        val cloud = file?.let { drive.download(connection.session, it.id) } ?: LibraryFile()
                        triedAt = System.currentTimeMillis()
                        val result = sync.run(known, cloud)
                        val fresh = result.known.copy(owner = connection.owner)
                        // Saved before the upload: if that fails, the next sync sees that the file is behind and sends it again.
                        keep(fresh.copy(sum = if (result.file == null) file?.sum else null))
                        if (result.file != null) {
                            keep(fresh.copy(sum = drive.upload(connection.session, file?.id, result.file).sum))
                        }
                    }
                    state.update { it.copy(busy = false, syncedAt = System.currentTimeMillis(), problem = null) }
                } catch (e: CancellationException) {
                    state.update { it.copy(busy = false) }
                    throw e
                } catch (e: Exception) {
                    Timber.w(e, "Shared library: sync failed")
                    val problem =
                        when (e) {
                            is SignedOutException -> R.string.baaja_shared_library_signed_out
                            is NewerLibraryException -> R.string.baaja_shared_library_newer
                            is DriveRefusedException -> R.string.baaja_shared_library_refused
                            is IOException -> R.string.baaja_shared_library_offline
                            else -> R.string.baaja_shared_library_failed
                        }
                    state.update { it.copy(busy = false, problem = problem) }
                }
            }

        private suspend fun account() = context.dataStore.data.first()[DataSyncIdKey].orEmpty()

        private fun connection(): Connection? = files.connection.readOrNull()?.let { runCatching { json.decodeFromString<Connection>(it) }.getOrNull() }

        private suspend fun known(owner: String): Known? {
            val known = files.known.readOrNull()?.let { runCatching { json.decodeFromString<Known>(it) }.getOrNull() } ?: return null
            // What was known about another library would make everything that isn't in this one look removed.
            if (known.owner != owner) return null
            // The database was made anew, so nothing in it was removed by anyone.
            return known.takeUnless { database.sharedLibraryDao.songCount() == 0 && it.lists["plays"].orEmpty().isNotEmpty() }
        }

        private fun keep(known: Known) = files.known.replaceText(json.encodeToString(known))

        private class Files(
            context: Context,
        ) {
            // Outside of every backup: a restored phone must not think that what it lacks was removed.
            val connection = File(context.noBackupFilesDir, "shared_library")
            val known = File(context.noBackupFilesDir, "shared_library_known")
            val verifier = File(context.noBackupFilesDir, "shared_library_sign_in")
        }

        companion object {
            private const val LOOK_EVERY = 60_000L
            private const val TRY_AGAIN_EVERY = 900_000L
            private const val SOON = 5_000L
            private const val LATER = 300_000L

            private val json = Json { ignoreUnknownKeys = true }
            private val lock = Mutex()

            /** Runs [block], which replaces or empties the library of this phone, without that counting as removing things everywhere. */
            suspend fun <T> withoutSharing(
                context: Context,
                block: suspend () -> T,
            ): T =
                lock.withLock {
                    Files(context).known.delete()
                    block()
                }

            private fun ByteArray.base64() = Base64.encodeToString(this, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)

            private fun File.readOrNull() = runCatching { readText() }.getOrNull()

            private fun File.replaceText(text: String) {
                val fresh = File(parentFile, "$name.new")
                fresh.writeText(text)
                if (!fresh.renameTo(this)) throw IOException("Can't save $name")
            }
        }
    }
