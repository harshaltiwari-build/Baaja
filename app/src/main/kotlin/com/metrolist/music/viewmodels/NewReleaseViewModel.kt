/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.viewmodels

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.metrolist.innertube.models.YTItem
import com.metrolist.music.utils.NewReleaseFinder
import com.metrolist.music.utils.reportException
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class NewReleaseViewModel
@Inject
constructor(
    private val newReleaseFinder: NewReleaseFinder,
) : ViewModel() {
    private val _newReleases = MutableStateFlow<List<YTItem>>(emptyList())
    val newReleases = _newReleases.asStateFlow()

    private val _isLoading = MutableStateFlow(true)
    val isLoading = _isLoading.asStateFlow()

    private val _hasError = MutableStateFlow(false)
    val hasError = _hasError.asStateFlow()

    private var loadJob: Job? = null

    init {
        viewModelScope.launch {
            newReleaseFinder.chosenLanguages.collect {
                loadJob?.cancel()
                loadJob = null
                load()
            }
        }
    }

    fun load() {
        if (loadJob?.isActive == true) return
        loadJob = viewModelScope.launch(Dispatchers.IO) {
            _isLoading.value = true
            _hasError.value = false
            try {
                _newReleases.value = newReleaseFinder.find().map { it.item }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                reportException(e)
            }
            _hasError.value = _newReleases.value.isEmpty()
            _isLoading.value = false
        }
    }
}
