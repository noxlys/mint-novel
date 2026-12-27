package com.pageturn.reader.core.network

class ApiException(message: String, val action: String) : Exception(message)
