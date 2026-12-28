package com.pageturn.reader.data

import com.pageturn.reader.core.network.jsLong
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

// The original self-hosted server already filtered this list to chapters with
// local content, but forwarded the publisher's stale is_online=0 flags.
private fun JsonObject.isLocalCatalog(): Boolean =
    this["readable"] == JsonPrimitive(true) && this["buy_status"].jsLong() > 0

internal fun JsonObject.canOpenChapter(chapter: JsonObject): Boolean {
    if (this["readable"] == JsonPrimitive(false) || chapter["chapter_id"].jsLong() <= 0) return false
    val online = chapter["is_online"]
    return online == JsonPrimitive(true) || online.jsLong() == 1L ||
        (online == JsonPrimitive(0) && isLocalCatalog())
}

internal fun JsonObject.catalogChapterCount(): Long {
    val chapters = this["chapter_simple_info"] as? JsonArray
    return if (isLocalCatalog() && chapters != null) chapters.size.toLong() else this["chapter_count"].jsLong()
}
