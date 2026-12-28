package com.pageturn.reader.core.network

class ApiException(
    message: String,
    val action: String,
    val status: Int? = null,
    val deviceInvalid: Boolean = false,
) : Exception(message)
