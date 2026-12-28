package com.metrolist.music.utils

import android.content.Context
import android.net.ConnectivityManager
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowNetwork

@RunWith(RobolectricTestRunner::class)
class NetworkConnectivityObserverTest {
    @Test
    fun networkStatusIsSharedAcrossCollectors() = runBlocking {
        val observer = NetworkConnectivityObserver(ApplicationProvider.getApplicationContext<Context>())

        withTimeout(1_000) {
            val firstCollector = async { observer.networkStatus.first() }
            val secondCollector = async { observer.networkStatus.first() }

            assertEquals(firstCollector.await(), secondCollector.await())
        }
    }

    @Test
    @Config(sdk = [33], application = android.app.Application::class)
    fun `an app cut off by battery saving is online again as soon as it is let back`() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val manager = context.getSystemService(ConnectivityManager::class.java)
        val observer = NetworkConnectivityObserver(context)
        val callback = shadowOf(manager).networkCallbacks.single()
        val network = ShadowNetwork.newInstance(1)

        callback.onAvailable(network)
        callback.onBlockedStatusChanged(network, true)
        assertFalse(observer.networkStatus.value)
        callback.onBlockedStatusChanged(network, false)
        assertTrue(observer.networkStatus.value)
        callback.onLost(network)
        assertFalse(observer.networkStatus.value)
    }
}
