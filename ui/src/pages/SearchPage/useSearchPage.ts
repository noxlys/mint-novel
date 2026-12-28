import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getEveryArticle, getEveryBook } from '../../api/book'
import type { ArticleBrief, BookBrief } from '../../api/types/common'

export interface SearchResult {
  books: BookBrief[]
  articles: ArticleBrief[]
}

function matches(keyword: string, fields: (string | undefined)[]): boolean {
  const k = keyword.toLowerCase()
  return fields.some((f) => (f ?? '').toLowerCase().includes(k))
}

export function useSearchPage() {
  const [params, setParams] = useSearchParams()
  const keyword = (params.get('keyword') || '').trim()

  const booksQuery = useQuery({
    queryKey: ['book-mall', 'books'],
    queryFn: getEveryBook,
    enabled: Boolean(keyword),
    staleTime: 5 * 60_000,
  })
  const articlesQuery = useQuery({
    queryKey: ['search', 'articles', keyword],
    queryFn: () => getEveryArticle(keyword),
    enabled: Boolean(keyword),
    staleTime: 5 * 60_000,
  })

  const results = useMemo<SearchResult>(() => {
    if (!keyword) return { books: [], articles: [] }
    const books = (booksQuery.data?.pageItems ?? []).filter((b) =>
      matches(keyword, [b.title, b.titleCn, b.name, b.nameCn, b.author, ...(b.tags ?? [])]),
    )
    const articles = (articlesQuery.data?.pageItems ?? []).filter((a) =>
      matches(keyword, [a.title, a.titleCn, a.author, ...(a.tags ?? [])]),
    )
    return { books, articles }
  }, [keyword, booksQuery.data, articlesQuery.data])

  function setKeyword(next: string) {
    const nextParams = new URLSearchParams(params)
    if (next.trim()) nextParams.set('keyword', next.trim())
    else nextParams.delete('keyword')
    setParams(nextParams, { replace: true })
  }

  return {
    keyword,
    setKeyword,
    booksQuery,
    articlesQuery,
    results,
  }
}
