package com.metrolist.music.ui.screens.onboarding

import android.content.ActivityNotFoundException
import android.content.Context
import android.text.format.DateFormat
import android.widget.Toast
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.metrolist.music.R
import com.metrolist.music.sharedlibrary.SharedLibrary
import com.metrolist.music.sharedlibrary.SharedLibraryStatus
import com.metrolist.music.ui.component.DefaultDialog
import kotlinx.coroutines.launch
import java.util.Date

/** Connects this phone with the Baaja website, and says how the syncing goes. */
@Composable
internal fun ProfileSharedLibraryRow(library: SharedLibrary) {
    val context = LocalContext.current
    val status by library.status.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    var open by rememberSaveable { mutableStateOf(false) }
    var opening by remember { mutableStateOf(false) }

    ProfileAccountRow(
        R.drawable.devices,
        stringResource(R.string.baaja_shared_library),
        baajaPastel(1),
        detail = if (opening) stringResource(R.string.baaja_shared_library_opening) else status.words(),
    ) { open = !opening }

    if (open) {
        val signIn = !status.connected || status.problem in listOf(R.string.baaja_shared_library_signed_out, R.string.baaja_shared_library_other_account)
        DefaultDialog(
            onDismiss = { open = false },
            title = { Text(stringResource(R.string.baaja_shared_library)) },
            content = {
                Text(
                    text = if (status.connected) stringResource(R.string.baaja_shared_library_connected, status.email.orEmpty()) else stringResource(R.string.baaja_shared_library_about),
                    style = MaterialTheme.typography.bodyLarge,
                    modifier = Modifier.padding(horizontal = 18.dp),
                )
            },
            buttons = {
                if (status.connected) {
                    TextButton(
                        onClick = {
                            library.disconnect()
                            open = false
                        },
                    ) { Text(stringResource(R.string.baaja_shared_library_disconnect)) }
                }
                TextButton(
                    onClick = {
                        open = false
                        if (signIn) {
                            opening = true
                            scope.launch {
                                library.wakeWebsite()
                                opening = false
                                context.openSignIn(library)
                            }
                        } else {
                            library.syncNow()
                        }
                    },
                ) { Text(stringResource(if (signIn) R.string.baaja_shared_library_connect else R.string.baaja_shared_library_sync)) }
            },
        )
    }
}

@Composable
private fun SharedLibraryStatus.words(): String =
    when {
        busy -> stringResource(R.string.baaja_shared_library_busy)
        problem != null -> stringResource(problem)
        !connected -> stringResource(R.string.baaja_shared_library_off)
        syncedAt == 0L -> email.orEmpty()
        else -> stringResource(R.string.baaja_shared_library_synced, DateFormat.getTimeFormat(LocalContext.current).format(Date(syncedAt)))
    }

private fun Context.openSignIn(library: SharedLibrary) {
    try {
        CustomTabsIntent.Builder().build().launchUrl(this, library.signInPage())
    } catch (_: ActivityNotFoundException) {
        Toast.makeText(this, R.string.baaja_shared_library_no_browser, Toast.LENGTH_SHORT).show()
    }
}
