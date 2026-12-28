import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { delNote, getMyNotes } from '../../api/reader'
import { useToast } from '../../lib/useToast'

export function useMyNotesPage() {
  const queryClient = useQueryClient()
  const { message: toastMessage, showToast } = useToast()

  const notesQuery = useQuery({
    queryKey: ['notes', 'mine'],
    queryFn: getMyNotes,
  })

  const deleteNote = useMutation({
    mutationFn: (id: number) => delNote(id),
    onSuccess: () => {
      showToast('笔记已删除')
      void queryClient.invalidateQueries({ queryKey: ['notes'] })
      void queryClient.invalidateQueries({ queryKey: ['user', 'stat'] })
    },
    onError: () => showToast('删除失败，请重试'),
  })

  return { notesQuery, deleteNote, toastMessage }
}
