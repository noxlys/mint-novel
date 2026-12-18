package com.pageturn.reader

import com.pageturn.reader.core.network.ApiJson
import com.pageturn.reader.data.UserApi
import com.pageturn.reader.data.model.UserInfo
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * 双端一致测试：用与 React 相同的 fixture 调 Kotlin mapper，
 * 结果序列化后与 ui/src/api/__golden__/<name>.golden.json 比对。
 */
class GoldenTest {

    private fun assertGolden(name: String, actual: JsonElement) {
        val goldenText = TestFixtures.readResource("$name.golden.json")
        val golden = ApiJson.parseToJsonElement(goldenText)
        assertEquals("golden 不一致：$name（先确认 npm test / npm run golden）", normalize(golden), normalize(actual))
    }

    private fun normalize(element: JsonElement): JsonElement = when (element) {
        is JsonObject -> JsonObject(
            element.entries
                .sortedBy { it.key }
                .mapNotNull { (key, value) ->
                    if (value is JsonNull) null else key to normalize(value)
                }
                .toMap(),
        )
        is JsonArray -> JsonArray(element.map(::normalize))
        else -> element
    }

    @Test
    fun getUserInfo() = runBlocking {
        val api = UserApi(TestFixtures.apiClient("get_user_info.json"))
        val actual = api.getUserInfo()
        assertGolden("get_user_info", ApiJson.encodeToJsonElement(UserInfo.serializer(), actual))
    }
}
