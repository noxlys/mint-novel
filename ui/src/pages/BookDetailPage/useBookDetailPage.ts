import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getBookComments, getBookDetail } from '../../api/book'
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

  const addShelf = useMutation({
    mutationFn: () => addBookshelfBook(bookId),
    onSuccess: () => {
      showToast('已加入书架')
      void queryClient.invalidateQueries({ queryKey: ['book', 'detail', bookId] })
      void queryClient.invalidateQueries({ queryKey: ['shelf'] })
    },
    onError: () => showToast('加入书架失败，请重试'),
  })

  const removeShelf = useMutation({
    mutationFn: () => cancelBookshelfBook(bookId),
    onSuccess: () => {
      showToast('已移出书架')
      void queryClient.invalidateQueries({ queryKey: ['book', 'detail', bookId] })
      void queryClient.invalidateQueries({ queryKey: ['shelf'] })
    },
    onError: () => showToast('移出书架失败，请重试'),
  })

  return {
    bookQuery,
    commentsQuery,
    addShelf,
    removeShelf,
    toastMessage,
  }
}
