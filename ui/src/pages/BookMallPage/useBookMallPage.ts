import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getBookPackages, getEveryBook, getGrades, getTags } from '../../api/book'

export function useBookMallPage() {
  const [params, setParams] = useSearchParams()
  const selectedTag = params.get('tags') || params.get('activeCategory') || ''

  const booksQuery = useQuery({
    queryKey: ['book-mall', 'books'],
    queryFn: getEveryBook,
    staleTime: 5 * 60_000,
  })
  const tagsQuery = useQuery({
    queryKey: ['book-mall', 'tags'],
    queryFn: getTags,
  })
  const gradesQuery = useQuery({
    queryKey: ['book-mall', 'grades'],
    queryFn: getGrades,
  })
  const packagesQuery = useQuery({
    queryKey: ['book-mall', 'packages'],
    queryFn: getBookPackages,
    staleTime: 5 * 60_000,
  })

  const books = useMemo(() => booksQuery.data?.pageItems ?? [], [booksQuery.data])
  const tags = tagsQuery.data ?? []
  const packages = packagesQuery.data ?? []

  const filteredBooks = useMemo(() => {
    if (!selectedTag) return books
    return books.filter(
      (b) =>
        (b.tags ?? []).includes(selectedTag) || (b.optionTags ?? []).includes(selectedTag),
    )
  }, [books, selectedTag])

  function selectTag(tag: string) {
    const next = new URLSearchParams(params)
    if (tag) {
      next.set('tags', tag)
      next.delete('activeCategory')
    } else {
      next.delete('tags')
      next.delete('activeCategory')
    }
    setParams(next, { replace: true })
  }

  return {
    booksQuery,
    tagsQuery,
    gradesQuery,
    packagesQuery,
    selectedTag,
    selectTag,
    tags,
    packages,
    filteredBooks,
  }
}
