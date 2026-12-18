import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { cancelBookshelfBook, getMyBookshelf } from '../../api/shelf'

export function useBookshelfPage() {
  const queryClient = useQueryClient()
  const shelfQuery = useQuery({
    queryKey: ['shelf'],
    queryFn: getMyBookshelf,
  })

  const removeBook = useMutation({
    mutationFn: (bookId: number) => cancelBookshelfBook(bookId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['shelf'] })
    },
  })

  return { shelfQuery, removeBook }
}
