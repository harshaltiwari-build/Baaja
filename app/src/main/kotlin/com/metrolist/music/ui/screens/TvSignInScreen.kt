/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.ui.screens

import android.content.Context
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavController
import com.metrolist.innertube.utils.parseCookieString
import com.metrolist.music.LocalPlayerAwareWindowInsets
import com.metrolist.music.R
import com.metrolist.music.constants.AccountChannelHandleKey
import com.metrolist.music.constants.AccountEmailKey
import com.metrolist.music.constants.AccountNameKey
import com.metrolist.music.constants.DataSyncIdKey
import com.metrolist.music.constants.InnerTubeAuthUserKey
import com.metrolist.music.constants.InnerTubeCookieKey
import com.metrolist.music.constants.VisitorDataKey
import com.metrolist.music.deviceconnect.DeviceConnectClient
import com.metrolist.music.deviceconnect.RemoteDevice
import com.metrolist.music.sharedlibrary.SharedLibrary
import com.metrolist.music.tvsignin.TvAccount
import com.metrolist.music.tvsignin.TvSignIn
import com.metrolist.music.ui.component.IconButton
import com.metrolist.music.ui.theme.BaajaCard
import com.metrolist.music.ui.theme.BaajaPillButton
import com.metrolist.music.ui.utils.backToMain
import com.metrolist.music.utils.dataStore
import com.metrolist.music.utils.rememberPreference
import com.metrolist.music.viewmodels.AccountSettingsViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.net.InetSocketAddress
import java.net.Socket

private enum class TvSending { IDLE, SENDING, DONE, WRONG_CODE, FAILED }

/** Signs a TV running Baaja in to the account used on this phone. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TvSignInScreen(
    navController: NavController,
    viewModel: AccountSettingsViewModel = hiltViewModel(),
) {
    val library = viewModel.sharedLibrary
    val libraryStatus by library.status.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val client = remember { DeviceConnectClient(context, TvSignIn.SERVICE_TYPE) }
    DisposableEffect(client) {
        client.startDiscovery()
        onDispose { client.release() }
    }
    val tvs by client.devices.collectAsStateWithLifecycle()
    val (cookie) = rememberPreference(InnerTubeCookieKey, "")
    val (accountName) = rememberPreference(AccountNameKey, "")
    val signedIn = remember(cookie) { "SAPISID" in parseCookieString(cookie) }
    var chosen by remember { mutableStateOf<RemoteDevice?>(null) }
    var code by remember { mutableStateOf("") }
    var sending by remember { mutableStateOf(TvSending.IDLE) }

    Column(
        Modifier
            .windowInsetsPadding(LocalPlayerAwareWindowInsets.current.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom))
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Spacer(Modifier.windowInsetsPadding(LocalPlayerAwareWindowInsets.current.only(WindowInsetsSides.Top)))

        if (!signedIn) {
            Text(stringResource(R.string.baaja_tv_phone_signed_out))
            BaajaPillButton(
                text = stringResource(R.string.login),
                onClick = { navController.navigate("login") },
                modifier = Modifier.fillMaxWidth(),
            )
            return@Column
        }

        Text(stringResource(R.string.baaja_tv_phone_steps, accountName), color = MaterialTheme.colorScheme.onSurfaceVariant)

        if (!libraryStatus.connected && sending != TvSending.DONE) {
            Text(stringResource(R.string.baaja_tv_phone_library_off), color = MaterialTheme.colorScheme.onSurfaceVariant)
            TextButton(onClick = { navController.navigate("profile") }) { Text(stringResource(R.string.baaja_tv_phone_library_open)) }
        }

        when (sending) {
            TvSending.DONE -> Text(stringResource(R.string.baaja_tv_phone_done), fontWeight = FontWeight.Bold, fontSize = 18.sp)
            TvSending.WRONG_CODE -> Text(stringResource(R.string.baaja_tv_phone_wrong_code), color = MaterialTheme.colorScheme.error)
            TvSending.FAILED -> Text(stringResource(R.string.baaja_tv_phone_failed), color = MaterialTheme.colorScheme.error)
            TvSending.SENDING -> Text(stringResource(R.string.baaja_dc_connecting))
            TvSending.IDLE -> Unit
        }

        if (sending != TvSending.DONE) {
            if (tvs.isEmpty()) Text(stringResource(R.string.baaja_tv_phone_searching))
            tvs.forEach { tv ->
                BaajaCard(modifier = Modifier.fillMaxWidth(), onClick = { chosen = tv; sending = TvSending.IDLE }) {
                    Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(painterResource(R.drawable.devices), contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                        Text(tv.name, fontSize = 17.sp, modifier = Modifier.weight(1f).padding(start = 14.dp))
                        Icon(painterResource(R.drawable.navigate_next), contentDescription = null)
                    }
                }
            }
        }

        // The TV leaves the list when it stops waiting, so a stale choice can't be sent to.
        chosen?.takeIf { it in tvs && sending != TvSending.DONE }?.let { tv ->
            BaajaCard(modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(stringResource(R.string.baaja_dc_enter_code, tv.name), fontSize = 16.sp)
                    OutlinedTextField(
                        value = code,
                        onValueChange = { code = TvSignIn.cleanCode(it) },
                        singleLine = true,
                        keyboardOptions =
                            KeyboardOptions(
                                capitalization = KeyboardCapitalization.Characters,
                                autoCorrectEnabled = false,
                                keyboardType = KeyboardType.Ascii,
                            ),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    BaajaPillButton(
                        text = stringResource(R.string.baaja_tv_phone_sign_in),
                        enabled = code.length == TvSignIn.CODE_LENGTH && sending != TvSending.SENDING,
                        onClick = {
                            sending = TvSending.SENDING
                            scope.launch {
                                sending =
                                    when (sendAccount(context.applicationContext, library, tv, code)) {
                                        TvSignIn.Sent.DONE -> TvSending.DONE
                                        TvSignIn.Sent.WRONG_CODE -> TvSending.WRONG_CODE
                                        TvSignIn.Sent.FAILED -> TvSending.FAILED
                                    }
                                code = ""
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        }
        Spacer(Modifier.height(16.dp))
    }

    TopAppBar(
        title = { Text(stringResource(R.string.baaja_tv_phone_title)) },
        navigationIcon = {
            IconButton(onClick = navController::navigateUp, onLongClick = navController::backToMain) {
                Icon(painterResource(R.drawable.arrow_back), contentDescription = null)
            }
        },
    )
}

private suspend fun sendAccount(
    context: Context,
    library: SharedLibrary,
    tv: RemoteDevice,
    code: String,
): TvSignIn.Sent =
    withContext(Dispatchers.IO) {
        val settings = context.dataStore.data.first()
        val account =
            TvAccount(
                cookie = settings[InnerTubeCookieKey].orEmpty(),
                visitorData = settings[VisitorDataKey].orEmpty(),
                dataSyncId = settings[DataSyncIdKey].orEmpty(),
                authUser = settings[InnerTubeAuthUserKey] ?: "0",
                name = settings[AccountNameKey].orEmpty(),
                email = settings[AccountEmailKey].orEmpty(),
                handle = settings[AccountChannelHandleKey].orEmpty(),
                library = library.forAnotherDevice(),
            )
        runCatching {
            Socket().use { socket ->
                socket.connect(InetSocketAddress(tv.host, tv.port), 5_000)
                TvSignIn.send(socket, code, account)
            }
        }.getOrDefault(TvSignIn.Sent.FAILED)
    }
