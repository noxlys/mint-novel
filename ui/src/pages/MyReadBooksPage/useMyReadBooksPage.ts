import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { getMyDoneArticles, getMyReadBooks } from '../../api/book'

export type ReadTab = 'books' | 'articles'

export function useMyReadBooksPage() {
  const [params, setParams] = useSearchParams()
  const rawTab = params.get('showTab')
  const tab: ReadTab = rawTab === 'articles' || rawTab === 'article' ? 'articles' : 'books'

  const booksQuery = useQuery({
    queryKey: ['read', 'books'],
    queryFn: getMyReadBooks,
  })
  const articlesQuery = useQuery({
    queryKey: ['read', 'articles'],
    queryFn: getMyDoneArticles,
  })

  function setTab(next: ReadTab) {
    const nextParams = new URLSearchParams(params)
    nextParams.set('showTab', next)
    setParams(nextParams, { replace: true })
  }

  return { tab, setTab, booksQuery, articlesQuery }
}
