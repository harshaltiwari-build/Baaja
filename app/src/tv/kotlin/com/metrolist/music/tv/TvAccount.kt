/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.tv

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.metrolist.music.BuildConfig
import com.metrolist.music.LocalSyncUtils
import com.metrolist.music.R
import com.metrolist.music.constants.AccountNameKey
import com.metrolist.music.constants.BaajaAccountImageKey
import com.metrolist.music.constants.HideExplicitKey
import com.metrolist.music.utils.rememberPreference
import com.metrolist.music.viewmodels.AccountSettingsViewModel
import kotlinx.coroutines.launch

@Composable
internal fun TvAccountScreen(
    signedIn: Boolean,
    onSignIn: () -> Unit,
    viewModel: AccountSettingsViewModel = hiltViewModel(),
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val sync = LocalSyncUtils.current
    val (name) = rememberPreference(AccountNameKey, "")
    val (image) = rememberPreference(BaajaAccountImageKey, "")
    val (hideExplicit, onHideExplicit) = rememberPreference(HideExplicitKey, true)
    val library by viewModel.sharedLibrary.status.collectAsStateWithLifecycle()
    var busy by remember { mutableStateOf(false) }

    TvAccountContent(
        name = name.takeIf { signedIn },
        image = image,
        hideExplicit = hideExplicit,
        busy = busy || library.busy,
        sharing = library.problem?.let { stringResource(it) } ?: stringResource(if (library.connected) R.string.baaja_tv_shared else R.string.baaja_tv_shared_off),
        onSignIn = onSignIn,
        onHideExplicit = { onHideExplicit(!hideExplicit) },
        onSync = {
            scope.launch {
                busy = true
                viewModel.sharedLibrary.syncNow()
                try {
                    sync.performFullSyncSuspend()
                } finally {
                    busy = false
                }
            }
        },
        onSignOut = {
            viewModel.sharedLibrary.disconnect()
            scope.launch { viewModel.logoutAndClearLibraryData(context.applicationContext) }
        },
    )
}

@Composable
internal fun TvAccountContent(
    /** Null when nobody is signed in. */
    name: String?,
    image: String?,
    hideExplicit: Boolean,
    busy: Boolean,
    sharing: String,
    onSignIn: () -> Unit,
    onHideExplicit: () -> Unit,
    onSync: () -> Unit,
    onSignOut: () -> Unit,
) {
    var asking by remember { mutableStateOf(false) }
    Column(
        Modifier.fillMaxSize().padding(horizontal = TvEdge, vertical = TvTopEdge),
        verticalArrangement = Arrangement.spacedBy(18.dp),
    ) {
        Text(stringResource(R.string.account), style = MaterialTheme.typography.headlineMedium)
        if (name == null) {
            Text(stringResource(R.string.baaja_tv_account_signed_out), style = MaterialTheme.typography.titleMedium)
            TvButton(stringResource(R.string.baaja_tv_sign_in_button), onSignIn, Modifier.tvRemembersFocus("sign_in"), icon = R.drawable.login, primary = true)
        } else {
            Row(horizontalArrangement = Arrangement.spacedBy(18.dp), verticalAlignment = Alignment.CenterVertically) {
                TvArtwork(image, 72.dp, shape = CircleShape)
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(stringResource(R.string.baaja_tv_account_signed_in, name), style = MaterialTheme.typography.titleLarge)
                    Text(sharing, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                TvButton(
                    stringResource(if (busy) R.string.baaja_tv_syncing else R.string.baaja_tv_sync),
                    { if (!busy) onSync() },
                    Modifier.tvRemembersFocus("sync"),
                    icon = R.drawable.sync,
                    primary = true,
                )
                TvButton(stringResource(R.string.action_logout), { asking = true }, icon = R.drawable.logout)
            }
        }
        TvButton(
            stringResource(R.string.hide_explicit) + ": " + stringResource(if (hideExplicit) R.string.baaja_fix2_state_on else R.string.baaja_fix2_state_off),
            onHideExplicit,
            icon = if (hideExplicit) R.drawable.check else null,
        )
        Text(
            stringResource(R.string.baaja_tv_version, BuildConfig.VERSION_NAME),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
    if (asking) {
        TvDialog(
            title = stringResource(R.string.baaja_tv_sign_out_question),
            onDismiss = { asking = false },
            choices =
                listOf(
                    TvChoice(stringResource(R.string.cancel)) {},
                    TvChoice(stringResource(R.string.action_logout), R.drawable.logout, onSignOut),
                ),
        )
    }
}

@Composable
internal fun TvSignInScreen(
    onDone: () -> Unit,
    viewModel: AccountSettingsViewModel = hiltViewModel(),
) {
    val context = LocalContext.current
    val sync = LocalSyncUtils.current
    val receiver = remember { TvSignInReceiver(context) { saveTvAccount(context.applicationContext, viewModel.sharedLibrary, it) } }
    DisposableEffect(receiver) {
        receiver.start()
        onDispose { receiver.stop() }
    }
    val state by receiver.state.collectAsStateWithLifecycle()
    LaunchedEffect(state) {
        if (state == TvSignInState.Done) {
            sync.performFullSync()
            onDone()
        }
    }
    TvSignInContent(state, receiver::newCode)
}

@Composable
internal fun TvSignInContent(
    state: TvSignInState,
    onRetry: () -> Unit,
) {
    Column(
        Modifier.fillMaxSize().padding(horizontal = 72.dp, vertical = TvTopEdge),
        verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
    ) {
        Text(stringResource(R.string.baaja_tv_sign_in_button), style = MaterialTheme.typography.headlineLarge)
        when (state) {
            is TvSignInState.Waiting -> {
                listOf(
                    stringResource(R.string.baaja_tv_sign_in_step_1),
                    stringResource(R.string.baaja_tv_sign_in_step_2),
                    stringResource(R.string.baaja_tv_sign_in_step_3, TvSignInReceiver.tvName),
                ).forEachIndexed { index, step ->
                    Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                        Text("${index + 1}", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                        Text(step, fontSize = 20.sp)
                    }
                }
                Text(
                    state.code.chunked(4).joinToString("  "),
                    fontSize = 64.sp,
                    fontWeight = FontWeight.ExtraBold,
                    letterSpacing = 8.sp,
                    color = MaterialTheme.colorScheme.primary,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(strokeWidth = 3.dp)
                    Text(stringResource(R.string.baaja_tv_sign_in_waiting), color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }

            TvSignInState.Checking, TvSignInState.Done -> {
                Row(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator()
                    Text(stringResource(R.string.baaja_tv_sign_in_checking), fontSize = 20.sp)
                }
            }

            TvSignInState.Rejected -> {
                Text(stringResource(R.string.baaja_tv_sign_in_rejected), fontSize = 20.sp)
                TvButton(stringResource(R.string.retry), onRetry, Modifier.tvRemembersFocus("retry"), primary = true)
            }

            TvSignInState.NoNetwork -> Text(stringResource(R.string.baaja_tv_sign_in_no_network), fontSize = 20.sp)
        }
    }
}
