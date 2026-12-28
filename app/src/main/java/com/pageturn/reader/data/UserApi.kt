package com.pageturn.reader.data

import com.pageturn.reader.core.network.ApiClient
import com.pageturn.reader.core.network.asObjectOrEmpty
import com.pageturn.reader.core.network.firstNotNull
import com.pageturn.reader.core.network.jsBoolean
import com.pageturn.reader.core.network.jsLong
import com.pageturn.reader.core.network.primitiveContentOrNull
import com.pageturn.reader.core.network.strictString
import com.pageturn.reader.core.network.strList
import com.pageturn.reader.data.model.ReadDayInfo
import com.pageturn.reader.data.model.SettingItem
import com.pageturn.reader.data.model.UserInfo
import com.pageturn.reader.data.model.UserStatData
import com.pageturn.reader.data.model.WeeklyStatDetail
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject

class UserApi(private val client: ApiClient) {
    suspend fun connectedDevices(): Int? =
        client.request("reader/status").asObjectOrEmpty()["devices"]?.jsLong()?.toInt()?.takeIf { it > 0 }

    suspend fun issuePairingCode(): String {
        val data = client.request("reader/pair", body = JsonObject(emptyMap())).asObjectOrEmpty()
        return data["code"].strictString().also { require(it.length == 16) }
    }

    suspend fun acceptPairingCode(code: String) {
        val data = client.request("reader/accept", body = JsonObject(mapOf("code" to JsonPrimitive(code))))
        require(data.asObjectOrEmpty()["readerId"].jsLong() > 0)
    }

    suspend fun revokeOtherDevices() {
        client.request("reader/revoke_others", body = JsonObject(emptyMap()))
    }

    suspend fun getUserInfo(): UserInfo {
        val data = client.request("get_user_info").asObjectOrEmpty()
        return UserInfo(
            id = data.firstNotNull("id", "userId", "user_id")?.jsLong() ?: 0L,
            userId = data.firstNotNull("userId", "user_id", "id")?.jsLong() ?: 0L,
            nickname = data.firstNotNull("nickname", "name")?.primitiveContentOrNull() ?: "读者",
            name = data.firstNotNull("name", "nickname")?.primitiveContentOrNull() ?: "读者",
            wordLevel = data.firstNotNull("wordLevel", "wordsLevel", "word_level")?.primitiveContentOrNull() ?: "",
            level = data.firstNotNull("wordLevel", "wordsLevel", "word_level")?.primitiveContentOrNull() ?: "",
            avatar = data.firstNotNull("avatar")?.primitiveContentOrNull() ?: "",
        )
    }

    suspend fun getSettings(): List<SettingItem> {
        val raw = client.request("get_settings")
        val array = raw as? kotlinx.serialization.json.JsonArray ?: return emptyList()
        return array.mapNotNull { element ->
            val s = element as? JsonObject ?: return@mapNotNull null
            val buttonName = s["button_name"].strictString(s["name"].strictString()).takeIf { it.isNotEmpty() }
                ?: return@mapNotNull null
            SettingItem(
                buttonName = buttonName,
                buttonStatus = s["button_status"].jsLong(1L),
                settingDetail = s["setting_detail"].strictString(),
            )
        }
    }

    suspend fun submitSetting(buttonName: String, buttonStatus: Long, settingDetail: String) {
        client.request(
            action = "submit_setting",
            body = JsonObject(
                mapOf(
                    "button_name" to JsonPrimitive(buttonName),
                    "button_status" to JsonPrimitive(buttonStatus),
                    "setting_detail" to JsonPrimitive(settingDetail),
                ),
            ),
        )
    }

    suspend fun getUserStatData(): UserStatData {
        val data = client.request("user_stat_data").asObjectOrEmpty()
        return UserStatData(
            weekReadMinutes = data["week_read_minutes"].jsLong(),
            weekReadWordCount = data["week_read_word_count"].jsLong(),
            weekReadDays = data["week_read_days"].jsLong(),
            todayReadWordsCount = data["today_read_words_count"].jsLong(),
            totalReadMinutes = data["total_read_minutes"].jsLong(),
            totalReadWordCount = data["total_read_word_count"].jsLong(),
            totalReadDays = data["total_read_days"].jsLong(),
            maxContinuousDays = data["max_continuous_days"].jsLong(),
            starWordCount = data["star_word_count"].jsLong(),
            totalNoteCount = data["total_note_count"].jsLong(),
            favorArticleCount = data["favor_article_count"].jsLong(),
            favorBookPackageCount = data["favor_book_package_count"].jsLong(),
            doneCount = data["done_count"].jsLong(),
            doneBookCount = data["done_book_count"].jsLong(),
            userCredit = data["user_credit"].jsLong(),
        )
    }

    suspend fun getWeeklyStatDetail(): WeeklyStatDetail {
        val data = client.request("user_stat_detail/week").asObjectOrEmpty()
        val infos = (data["read_days_infos"] as? kotlinx.serialization.json.JsonArray)?.mapNotNull { item ->
            val d = item as? JsonObject ?: return@mapNotNull null
            ReadDayInfo(
                date = d["date"].strictString(),
                readMinutes = d["read_minutes"].jsLong(),
                isDaka = d["is_daka"].jsBoolean(),
            )
        } ?: emptyList()
        return WeeklyStatDetail(
            weekReadMinutes = data["week_read_minutes"].jsLong(),
            weekReadDays = data["week_read_days"].jsLong(),
            readDaysInfos = infos,
        )
    }

    suspend fun getUserStatDetailTotal(): JsonObject {
        return client.request("user_stat_detail_total")?.jsonObject ?: JsonObject(emptyMap())
    }
}
