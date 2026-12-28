type Raw = Record<string, unknown>

// The legacy self-hosted server selects only chapters present in its local
// database but leaves the original publication flag at zero.
function isLocalCatalog(book: Raw) {
  return book.readable === true && Number(book.buy_status) > 0
}

export function canOpenChapter(book: Raw, chapter: Raw): boolean {
  if (book.readable === false || !(Number(chapter.chapter_id) > 0)) return false
  return Number(chapter.is_online) === 1 ||
    (chapter.is_online === 0 && isLocalCatalog(book))
}

export function catalogChapterCount(book: Raw): number {
  if (isLocalCatalog(book) && Array.isArray(book.chapter_simple_info)) return book.chapter_simple_info.length
  const count = Number(book.chapter_count)
  return Number.isFinite(count) ? count : 0
}
