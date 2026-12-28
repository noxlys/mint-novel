import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useState } from 'react'
import { batchDelStarWords, getStarWords } from '../../api/words'
import { useToast } from '../../lib/useToast'

export function useWordbookPage() {
  const queryClient = useQueryClient()
  const { message: toastMessage, showToast } = useToast()

  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const wordsQuery = useQuery({
    queryKey: ['words', 'star'],
    queryFn: getStarWords,
  })

  const batchRemove = useMutation({
    mutationFn: (words: string[]) => batchDelStarWords(words),
    onSuccess: () => {
      showToast('已移除选中单词')
      setSelected(new Set())
      setSelecting(false)
      void queryClient.invalidateQueries({ queryKey: ['words'] })
      void queryClient.invalidateQueries({ queryKey: ['user', 'stat'] })
      void queryClient.invalidateQueries({ queryKey: ['article'] })
    },
    onError: () => showToast('移除失败，请重试'),
  })

  const toggleSelecting = useCallback(() => {
    setSelecting((prev) => {
      if (prev) setSelected(new Set())
      return !prev
    })
  }, [])

  const toggleWord = useCallback((word: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(word)) next.delete(word)
      else next.add(word)
      return next
    })
  }, [])

  const removeSelected = useCallback(() => {
    if (selected.size === 0) return
    batchRemove.mutate([...selected])
  }, [selected, batchRemove])

  return {
    wordsQuery,
    selecting,
    selected,
    batchRemove,
    toggleSelecting,
    toggleWord,
    removeSelected,
    toastMessage,
    showToast,
  }
}
