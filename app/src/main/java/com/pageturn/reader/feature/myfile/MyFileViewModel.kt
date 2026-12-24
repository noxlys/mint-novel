package com.pageturn.reader.feature.myfile

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.pageturn.reader.app.AppGraph
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.UserInfo
import com.pageturn.reader.data.model.UserStatData
import com.pageturn.reader.data.model.WeeklyStatDetail
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.serialization.json.JsonObject

class MyFileViewModel(private val graph: AppGraph) : ViewModel() {
    private val cache = graph.queryCache

    val statState: StateFlow<QueryState<UserStatData>> =
        cache.observe(listOf("user", "stat")) { graph.userApi.getUserStatData() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    val weekState: StateFlow<QueryState<WeeklyStatDetail>> =
        cache.observe(listOf("user", "stat-week")) { graph.userApi.getWeeklyStatDetail() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    val totalState: StateFlow<QueryState<JsonObject>> =
        cache.observe(listOf("user", "stat-total")) { graph.userApi.getUserStatDetailTotal() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    val userState: StateFlow<QueryState<UserInfo>> =
        cache.observe(listOf("user", "info")) { graph.userApi.getUserInfo() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    fun retryStat() = cache.invalidate(listOf("user", "stat"))

    fun retryWeek() = cache.invalidate(listOf("user", "stat-week"))
}
