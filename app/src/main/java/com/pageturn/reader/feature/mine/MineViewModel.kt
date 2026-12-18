package com.pageturn.reader.feature.mine

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.pageturn.reader.app.AppGraph
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.UserInfo
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn

class MineViewModel(private val graph: AppGraph) : ViewModel() {
    val userState: StateFlow<QueryState<UserInfo>> =
        graph.queryCache.observe(listOf("user", "info")) { graph.userApi.getUserInfo() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    fun retry() = graph.queryCache.invalidate(listOf("user", "info"))
}
