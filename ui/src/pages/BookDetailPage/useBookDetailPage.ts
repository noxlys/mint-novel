import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getBookComments, getBookDetail } from '../../api/book'
import type { BookDetail } from '../../api/book'
import { addBookshelfBook, cancelBookshelfBook } from '../../api/shelf'
import { useToast } from '../../lib/useToast'

export function useBookDetailPage(bookId: number) {
  const queryClient = useQueryClient()
  const { message: toastMessage, showToast } = useToast()

  const bookQuery = useQuery({
    queryKey: ['book', 'detail', bookId],
    queryFn: () => getBookDetail(bookId),
    enabled: bookId > 0,
  })
  const commentsQuery = useQuery({
    queryKey: ['book', 'comments', bookId],
    queryFn: () => getBookComments(bookId),
    enabled: bookId > 0,
  })

  function confirmShelf(isInBookshelf: boolean) {
    const queryKey = ['book', 'detail', bookId]
    // A failed refetch should retain the last acknowledged shelf change.
    queryClient.setQueryData<BookDetail | null>(queryKey, (book) => book && { ...book, isInBookshelf })
    void queryClient.invalidateQueries({ queryKey })
    void queryClient.invalidateQueries({ queryKey: ['shelf'] })
  }

  const addShelf = useMutation({
    mutationFn: () => addBookshelfBook(bookId),
    onSuccess: () => {
      confirmShelf(true)
      showToast('已加入书架')
    },
    onError: () => showToast('加入书架失败，请重试'),
  })

  const removeShelf = useMutation({
    mutationFn: () => cancelBookshelfBook(bookId),
    onSuccess: () => {
      confirmShelf(false)
      showToast('已移出书架')
    },
    onError: () => showToast('移出书架失败，请重试'),
  })

  return {
    bookQuery,
    commentsQuery,
    addShelf,
    removeShelf,
    isInBookshelf: bookQuery.data?.isInBookshelf ?? false,
    toastMessage,
  }
}
