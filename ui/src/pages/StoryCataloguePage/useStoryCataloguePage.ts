import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo, useState } from 'react'
import {
  getStoryBookDetail,
  getStoryCapacities,
  getStoryEndings,
  getStoryPathDetail,
  getStoryRunState,
  getStoryTasks,
  getStoryVersions,
  switchStoryVersion,
} from '../../api/story'
import { useToast } from '../../lib/useToast'

export function useStoryCataloguePage(bookId: number) {
  const queryClient = useQueryClient()
  const { message: toastMessage, showToast } = useToast()
  const [chapterIndex, setChapterIndex] = useState(0)
  const [showVersions, setShowVersions] = useState(false)
  const [showEndings, setShowEndings] = useState(false)

  const bookQuery = useQuery({
    queryKey: ['story', 'book', bookId],
    queryFn: () => getStoryBookDetail(bookId),
    enabled: bookId > 0,
  })

  const versionsQuery = useQuery({
    queryKey: ['story', 'versions', bookId],
    queryFn: () => getStoryVersions(bookId),
    enabled: bookId > 0,
  })

  const versionId = versionsQuery.data?.activeVersionId ?? 1

  const chapters = useMemo(
    () => (bookQuery.data?.chapters ?? []).filter((c) => c.isOnline),
    [bookQuery.data],
  )
  const safeIndex = chapters.length ? Math.min(chapterIndex, chapters.length - 1) : 0
  const chapter = chapters[safeIndex]

  const pathQuery = useQuery({
    queryKey: ['story', 'path', chapter?.chapterId, versionId],
    queryFn: () => getStoryPathDetail(chapter!.chapterId, versionId),
    enabled: Boolean(chapter),
  })

  const runStateQuery = useQuery({
    queryKey: ['story', 'run-state', bookId, versionId],
    queryFn: () => getStoryRunState(bookId, versionId),
    enabled: bookId > 0,
  })

  const endingsQuery = useQuery({
    queryKey: ['story', 'endings', bookId, versionId],
    queryFn: () => getStoryEndings(bookId, versionId),
    enabled: bookId > 0,
  })

  useQuery({
    queryKey: ['story', 'capacities', bookId, versionId],
    queryFn: () => getStoryCapacities(bookId, versionId),
    enabled: bookId > 0,
  })
  useQuery({
    queryKey: ['story', 'tasks', bookId, versionId],
    queryFn: () => getStoryTasks(bookId, versionId),
    enabled: bookId > 0,
  })

  const switchVersion = useMutation({
    mutationFn: (nextVersionId: number) => switchStoryVersion(bookId, nextVersionId),
    onSuccess: () => {
      setShowVersions(false)
      showToast('已切换版本')
      void queryClient.invalidateQueries({ queryKey: ['story'] })
    },
    onError: () => showToast('版本切换失败，请重试'),
  })

  const pathDetail = pathQuery.data
  const resumePageId = useMemo(() => {
    const nodes = pathDetail?.pathNodes ?? []
    for (let i = nodes.length - 1; i >= 0; i -= 1) {
      if (nodes[i]?.pageId) return nodes[i].pageId
    }
    return null
  }, [pathDetail])

  const completed = Boolean(
    pathDetail?.storyPath.isComplete || runStateQuery.data?.isEnded,
  )

  const selectChapter = useCallback((index: number) => {
    setChapterIndex(index)
  }, [])

  return {
    bookQuery,
    versionsQuery,
    pathQuery,
    runStateQuery,
    endingsQuery,
    versionId,
    chapters,
    chapterIndex: safeIndex,
    chapter,
    completed,
    resumePageId,
    showVersions,
    setShowVersions,
    showEndings,
    setShowEndings,
    switchVersion,
    selectChapter,
    toastMessage,
    showToast,
  }
}
