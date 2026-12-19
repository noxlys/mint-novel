import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { getBookComments, getBookDetail } from '../../api/book'
import { addBookshelfBook, cancelBookshelfBook } from '../../api/shelf'
import { useToast } from '../../lib/useToast'

export function useBookDetailPage(bookId: number) {
  const queryClient = useQueryClient()
  const { message: toastMessage, showToast } = useToast()
  const [confirmedShelf, setConfirmedShelf] = useState<boolean | null>(null)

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

  // 详情重试成功后与服务端对齐；失败保留旧数据时以已确认写入结果为准
  useEffect(() => {
    if (bookQuery.data) setConfirmedShelf(null)
  }, [bookQuery.data])

  const addShelf = useMutation({
    mutationFn: () => addBookshelfBook(bookId),
    onSuccess: () => {
      setConfirmedShelf(true)
      showToast('已加入书架')
      void queryClient.invalidateQueries({ queryKey: ['book', 'detail', bookId] })
      void queryClient.invalidateQueries({ queryKey: ['shelf'] })
    },
    onError: () => showToast('加入书架失败，请重试'),
  })

  const removeShelf = useMutation({
    mutationFn: () => cancelBookshelfBook(bookId),
    onSuccess: () => {
      setConfirmedShelf(false)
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
    isInBookshelf: confirmedShelf ?? bookQuery.data?.isInBookshelf ?? false,
    toastMessage,
  }
}
