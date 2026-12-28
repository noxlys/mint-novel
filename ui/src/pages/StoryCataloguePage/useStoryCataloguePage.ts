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
import { getSavedStoryProgress } from '../../stores/storyProgress'

export function useStoryCataloguePage(bookId: number) {
  const queryClient = useQueryClient()
  const { message: toastMessage, showToast } = useToast()
  const [chapterIndex, setChapterIndex] = useState<number | null>(null)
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
  const lastChapter = versionsQuery.data?.versions.find((v) => v.versionId === versionId)?.resumeArticleId
  const savedIndex = chapters.findIndex((c) => c.chapterId === lastChapter)
  const safeIndex = Math.max(0, Math.min(chapterIndex ?? savedIndex, chapters.length - 1))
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
      setChapterIndex(null)
      setShowVersions(false)
      showToast('已切换版本')
      void queryClient.invalidateQueries({ queryKey: ['story'] })
    },
    onError: () => showToast('版本切换失败，请重试'),
  })

  const pathDetail = pathQuery.data
  const serverResumePageId = useMemo(() => {
    if (pathDetail?.storyPath.hasProgress === false) return null
    if (pathDetail?.storyPath.resumePageId) return pathDetail.storyPath.resumePageId
    const nodes = pathDetail?.pathNodes ?? []
    for (let i = nodes.length - 1; i >= 0; i -= 1) {
      if (nodes[i]?.pageId) return nodes[i].pageId
    }
    return null
  }, [pathDetail])

  // 按钮文案可用设备进度兜底；进入故事时只把服务端有效进度作为显式 pageId，
  // 设备进度由正文页在 path 查询结束后兜底，避免抢在较晚返回的服务端进度之前。
  const resumePageId = pathDetail?.storyPath.hasProgress === false || !chapter?.chapterId
    ? null
    : serverResumePageId ?? getSavedStoryProgress(chapter.chapterId, versionId)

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
    serverResumePageId,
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
