import { request } from './client'
import { mapBookBrief } from './home'
import type { BookBrief, PageResult } from './types/common'

export function getMyBookshelf(): Promise<PageResult<BookBrief>> {
  return request<{ page_items?: Record<string, unknown>[]; page_over?: boolean }>(
    'get_my_bookshelf',
  ).then((raw) => ({
    pageItems: (raw?.page_items ?? []).map((item) => mapBookBrief((item.book ?? item) as Record<string, unknown>)),
    pageOver: raw?.page_over ?? true,
  }))
}

export function addBookshelfBook(bookId: number): Promise<void> {
  return request<unknown>('add_bookshelf/books', {
    method: 'POST',
    body: { book_id: bookId },
  }).then(() => undefined)
}

export function cancelBookshelfBook(bookId: number): Promise<void> {
  return request<unknown>('cancel_bookshelf/books', {
    method: 'POST',
    body: { book_id: bookId },
  }).then(() => undefined)
}
