package com.pageturn.reader.core.query

sealed interface UiState<out T> {
    data object Loading : UiState<Nothing>
    data object Empty : UiState<Nothing>
    data class Error(val message: String) : UiState<Nothing>
    data class Content<T>(val data: T) : UiState<T>
}

sealed interface QueryState<out T> {
    data object Loading : QueryState<Nothing>
    data class Success<T>(val data: T) : QueryState<T>
    data class Error<T>(val message: String, val data: T? = null) : QueryState<T>
}
