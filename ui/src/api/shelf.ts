import { request } from './client'
import { mapBookBrief } from './home'
import type { BookBrief, PageResult } from './types/common'

export function getMyBookshelf(): Promise<PageResult<BookBrief>> {
  return request<{ page_items?: Record<string, unknown>[]; page_over?: boolean }>(
    'get_my_bookshelf',
  ).then((raw) => ({
    pageItems: (raw?.page_items ?? []).map((item) =>
      mapBookBrief((item.book ?? item) as Record<string, unknown>),
    ),
    pageOver: raw?.page_over ?? true,
  }))
}

export function addBookshelfBook(bookId: number): Promise<void> {
  return request<unknown>('add_bookshelf/books', {
    method: 'POST',
    query: { collectable_id: bookId, book_id: bookId },
    body: { book_id: bookId, collectable_id: bookId },
  }).then(() => undefined)
}

export function cancelBookshelfBook(bookId: number): Promise<void> {
  return request<unknown>('cancel_bookshelf/books', {
    method: 'POST',
    query: { collectable_id: bookId, book_id: bookId },
    body: { book_id: bookId, collectable_id: bookId },
  }).then(() => undefined)
}

export function addBookshelfPackage(packageId: number): Promise<void> {
  return request<unknown>('add_bookshelf/book_packages', {
    method: 'POST',
    query: { collectable_id: packageId },
    body: { collectable_id: packageId },
  }).then(() => undefined)
}

export function cancelBookshelfPackage(packageId: number): Promise<void> {
  return request<unknown>('cancel_bookshelf/book_packages', {
    method: 'POST',
    query: { collectable_id: packageId },
    body: { collectable_id: packageId },
  }).then(() => undefined)
}

export function addBookshelfArticle(articleId: number): Promise<void> {
  return request<unknown>('add_bookshelf/articles', {
    method: 'POST',
    query: { collectable_id: articleId },
    body: { collectable_id: articleId },
  }).then(() => undefined)
}

export function cancelBookshelfArticle(articleId: number): Promise<void> {
  return request<unknown>('cancel_bookshelf/articles', {
    method: 'POST',
    query: { collectable_id: articleId },
    body: { collectable_id: articleId },
  }).then(() => undefined)
}
