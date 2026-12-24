import { request } from './client'
import { mapBookBrief } from './home'
import type { BookBrief } from './types/common'

export function getBooks(params?: {
  category?: string
  tags?: string
  grade?: number
  page?: number
}): Promise<{ pageItems: BookBrief[]; pageOver: boolean }> {
  return request<{ page_items?: Record<string, unknown>[]; page_over?: boolean }>('get_books', {
    query: params,
  }).then((raw) => ({
    pageItems: (raw?.page_items ?? []).map((item) => mapBookBrief((item.book ?? item) as Record<string, unknown>)),
    pageOver: raw?.page_over ?? true,
  }))
}

export function getBookInfo(bookId: number): Promise<Record<string, unknown> | null> {
  return request<Record<string, unknown>>('get_book_info', { query: { book_id: bookId } })
}

export function getTags(): Promise<Record<string, unknown>[]> {
  return request<Record<string, unknown>[]>('get_tags').then((d) => d ?? [])
}

export function getGrades(): Promise<Record<string, unknown>[]> {
  return request<Record<string, unknown>[]>('get_grades').then((d) => d ?? [])
}

export function getBookPackages(): Promise<Record<string, unknown>[]> {
  return request<Record<string, unknown>[]>('get_book_packages').then((d) => d ?? [])
}

export function getBookPackageInfo(packageId: number): Promise<Record<string, unknown> | null> {
  return request<Record<string, unknown>>('get_book_package_info', {
    query: { package_id: packageId },
  })
}
