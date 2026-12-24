package com.pageturn.reader.core.network

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull

/** 全局 JSON 配置：序列化时输出默认值，省略 null 字段（与 TS 中 undefined 的省略语义接近）。 */
val ApiJson: Json = Json {
    ignoreUnknownKeys = true
    isLenient = true
    explicitNulls = false
    encodeDefaults = true
}

fun JsonElement?.asObjectOrEmpty(): JsonObject = this as? JsonObject ?: JsonObject(emptyMap())

fun JsonElement?.asArrayOrEmpty(): JsonArray = this as? JsonArray ?: JsonArray(emptyList())

fun JsonObject.obj(key: String): JsonObject? = this[key] as? JsonObject

fun JsonObject.arr(key: String): JsonArray? = this[key] as? JsonArray

fun JsonObject.strList(key: String): List<String>? {
    val array = this[key] as? JsonArray ?: return null
    return array.map { element ->
        when (element) {
            is JsonPrimitive -> element.content
            else -> element.toString()
        }
    }
}

/** TS 中 `typeof v === 'string' ? v : fallback` 的严格语义。 */
fun JsonElement?.strictStringOrNull(): String? {
    val primitive = this as? JsonPrimitive ?: return null
    return if (primitive.isString) primitive.content else null
}

fun JsonElement?.strictString(fallback: String = ""): String = strictStringOrNull() ?: fallback

/** TS 中 `typeof v === 'number' ? v : fallback` 的严格语义。 */
fun JsonElement?.strictNumberOrNull(): Double? {
    val primitive = this as? JsonPrimitive ?: return null
    return if (primitive.isNumberPrimitive()) primitive.content.toDoubleOrNull() else null
}

fun JsonElement?.strictNumber(fallback: Double = 0.0): Double = strictNumberOrNull() ?: fallback

fun JsonElement?.strictLong(fallback: Long = 0L): Long {
    val number = strictNumberOrNull() ?: return fallback
    return number.toLong()
}

/**
 * 对应 TS 的 `const n = Number(v); return Number.isFinite(n) ? n : fallback`。
 * 缺失（undefined）按 JS 语义是 NaN，所以走 fallback；显式 null 是 0。
 */
fun JsonElement?.jsNumber(fallback: Double = 0.0): Double {
    if (this == null) return fallback
    if (this is JsonNull) return 0.0
    val primitive = this as? JsonPrimitive ?: return fallback
    return when {
        primitive.isNumberPrimitive() -> primitive.content.toDoubleOrNull() ?: fallback
        primitive.isString -> {
            val text = primitive.content.trim()
            when {
                text.isEmpty() -> 0.0
                text == "Infinity" || text == "+Infinity" -> Double.POSITIVE_INFINITY
                text == "-Infinity" -> Double.NEGATIVE_INFINITY
                else -> text.toDoubleOrNull() ?: fallback
            }
        }
        primitive.isBooleanPrimitive() -> if (primitive.booleanOrNull == true) 1.0 else 0.0
        else -> fallback
    }
}

fun JsonElement?.jsLong(fallback: Long = 0L): Long {
    val number = jsNumber(fallback.toDouble())
    return if (number.isFinite()) number.toLong() else fallback
}

/** 对应 TS 的 Boolean(v) 真值判断。 */
fun JsonElement?.jsBoolean(): Boolean {
    return when (this) {
        null, JsonNull -> false
        is JsonArray -> true
        is JsonObject -> true
        is JsonPrimitive -> when {
            isString -> content.isNotEmpty()
            isBooleanPrimitive() -> booleanOrNull == true
            isNumberPrimitive() -> (content.toDoubleOrNull() ?: 0.0) != 0.0
            else -> false
        }
    }
}

fun JsonObject.stringOrNull(key: String): String? = this[key].strictStringOrNull()

/** 对应 TS 的 a ?? b ?? c：跳过缺失与显式 null，但保留 0 / 空串。 */
fun JsonObject.firstNotNull(vararg keys: String): JsonElement? {
    for (key in keys) {
        val value = this[key]
        if (value != null && value !is JsonNull) return value
    }
    return null
}

fun JsonElement?.primitiveContentOrNull(): String? = (this as? JsonPrimitive)?.content

fun JsonObject.objOrNull(key: String): JsonObject? = this[key] as? JsonObject

fun JsonObject.arrayOrNull(key: String): JsonArray? = this[key] as? JsonArray

private fun JsonPrimitive.isNumberPrimitive(): Boolean {
    if (isString) return false
    if (content == "true" || content == "false" || content == "null") return false
    return content.toDoubleOrNull() != null
}

private fun JsonPrimitive.isBooleanPrimitive(): Boolean {
    return !isString && (content == "true" || content == "false")
}
