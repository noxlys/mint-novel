import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  findNextPage,
  getStoryArticle,
  getStoryPathDetail,
  getStoryRunState,
  getStorySummary,
  getStoryVersions,
  recordStoryJumpEntry,
  recordStoryNode,
  replayStory,
} from '../../api/story'
import type { StoryOption } from '../../api/story'
import { useToast } from '../../lib/useToast'
import { getSavedStoryProgress, StoryProgressWriter } from '../../stores/storyProgress'

export function useStoryStagePage(
  articleId: number,
  bookIdParam: number,
  pageIdParam: number | null,
) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { message: toastMessage, showToast } = useToast()

  const progressWriter = useRef(new StoryProgressWriter()).current
  const [currentPageId, setCurrentPageId] = useState<number | null>(null)
  const [stepIndex, setStepIndex] = useState(0)
  const [dialogueIndex, setDialogueIndex] = useState(0)
  const [translatedSentences, setTranslatedSentences] = useState<Set<number>>(new Set())
  const [showSummary, setShowSummary] = useState(false)

  const articleQuery = useQuery({
    queryKey: ['story', 'article', articleId],
    queryFn: () => getStoryArticle(articleId),
    enabled: articleId > 0,
  })
  const article = articleQuery.data ?? null
  const bookId = article?.bookId || bookIdParam

  const versionsQuery = useQuery({
    queryKey: ['story', 'versions', bookId],
    queryFn: () => getStoryVersions(bookId),
    enabled: bookId > 0,
  })
  const versionId = versionsQuery.data?.activeVersionId ?? 1

  const pathQuery = useQuery({
    queryKey: ['story', 'path', articleId, versionId],
    queryFn: () => getStoryPathDetail(articleId, versionId),
    enabled: Boolean(article),
  })

  useQuery({
    queryKey: ['story', 'run-state', bookId, versionId],
    queryFn: () => getStoryRunState(bookId, versionId),
    enabled: bookId > 0,
  })

  const summaryQuery = useQuery({
    queryKey: ['story', 'summary', articleId, versionId],
    queryFn: () => getStorySummary(articleId, versionId),
    enabled: showSummary && articleId > 0,
  })

  const goToPage = useCallback((pageId: number) => {
    setCurrentPageId(pageId)
    setStepIndex(0)
    setDialogueIndex(0)
    setTranslatedSentences(new Set())
  }, [])

  // 决定初始页面：显式 pageId → 服务端有效进度 → 设备已确认进度 → 章节入口 → 第一页
  const initialPageId = useMemo(() => {
    if (!article || pathQuery.isLoading) return null
    const exists = (id: number) => article.pages.some((p) => p.id === id)
    if (pageIdParam != null && exists(pageIdParam)) return pageIdParam
    if (pathQuery.data) {
      const nodes = pathQuery.data.pathNodes
      for (let i = nodes.length - 1; i >= 0; i -= 1) {
        if (nodes[i]?.pageId && exists(nodes[i].pageId)) return nodes[i].pageId
      }
    }
    const savedPageId = getSavedStoryProgress(articleId, versionId)
    if (savedPageId != null && exists(savedPageId)) return savedPageId
    if (pathQuery.data) {
      const entryId = pathQuery.data.storyEntry?.targetPageId
      if (entryId && exists(entryId)) return entryId
    }
    if (article.startPageId && exists(article.startPageId)) return article.startPageId
    return article.pages[0]?.id ?? null
  }, [article, pathQuery.isLoading, pathQuery.data, pageIdParam, articleId, versionId])

  const effectivePageId = currentPageId ?? initialPageId
  const initializing = Boolean(article && pathQuery.isLoading && effectivePageId == null)

  // 记录访问过的节点（供后端保存进度）；成功后刷新 path，保证再次进入目录时 resumePageId 是最新进度
  useEffect(() => {
    if (!article || effectivePageId == null) return
    const page = article.pages.find((p) => p.id === effectivePageId)
    if (!page) return
    const progressToken = progressWriter.begin()
    void recordStoryNode({
      articleId: article.articleId,
      bookId: article.bookId,
      versionId,
      pageId: effectivePageId,
      lessonId: page.lessonId,
    })
      .then(() => {
        progressWriter.commit(progressToken, article.articleId, versionId, effectivePageId)
        void queryClient.invalidateQueries({ queryKey: ['story', 'path', articleId] })
      })
      .catch(() => undefined)
  }, [article, effectivePageId, versionId, articleId, queryClient, progressWriter])

  const currentPage = article?.pages.find((p) => p.id === effectivePageId) ?? null
  const currentItem = currentPage?.items[stepIndex] ?? null

  const advanceItemOrPage = useCallback(() => {
    if (!article || !currentPage || effectivePageId == null) return
    if (stepIndex + 1 < currentPage.items.length) {
      setStepIndex(stepIndex + 1)
      setDialogueIndex(0)
      setTranslatedSentences(new Set())
      return
    }
    const next = findNextPage(article, effectivePageId)
    if (next?.pageId && article.pages.some((p) => p.id === next.pageId)) {
      goToPage(next.pageId)
      return
    }
    if (next?.crossChapter) {
      void recordStoryJumpEntry({
        bookId: article.bookId,
        versionId,
        articleId: article.articleId,
        sourcePageId: effectivePageId,
        sourceType: 'PAGE_NEXT',
        targetLessonId: next.crossChapter.targetLessonId,
        targetPageId: next.crossChapter.targetPageId,
      }).catch(() => undefined)
      navigate(
        `/interactive-fiction/stage/${next.crossChapter.targetLessonId}?pageId=${next.crossChapter.targetPageId}`,
      )
      return
    }
    // 没有下一页也没有结局：直接进入总结
    setShowSummary(true)
  }, [article, currentPage, effectivePageId, stepIndex, versionId, goToPage, navigate])

  const handleAdvance = useCallback(() => {
    if (!currentItem || !currentPage) return
    if (currentItem.kind === 'dialogue') {
      if (dialogueIndex + 1 < currentItem.dialogues.length) {
        setDialogueIndex(dialogueIndex + 1)
        return
      }
      setDialogueIndex(0)
      advanceItemOrPage()
      return
    }
    if (currentItem.kind === 'aside') {
      advanceItemOrPage()
    }
  }, [currentItem, currentPage, dialogueIndex, advanceItemOrPage])

  const handleChooseOption = useCallback(
    (option: StoryOption) => {
      if (!article || !currentPage || effectivePageId == null) return
      if (option.crossChapter) {
        void recordStoryJumpEntry({
          bookId: article.bookId,
          versionId,
          articleId: article.articleId,
          sourcePageId: effectivePageId,
          sourceType: 'OPTION_SELECT',
          targetLessonId: option.crossChapter.targetLessonId,
          targetPageId: option.crossChapter.targetPageId,
        }).catch(() => undefined)
        navigate(
          `/interactive-fiction/stage/${option.crossChapter.targetLessonId}?pageId=${option.crossChapter.targetPageId}`,
        )
        return
      }
      if (option.jumpToPageId && article.pages.some((p) => p.id === option.jumpToPageId)) {
        void recordStoryJumpEntry({
          bookId: article.bookId,
          versionId,
          articleId: article.articleId,
          sourcePageId: effectivePageId,
          sourceType: 'OPTION_SELECT',
          targetLessonId: currentPage.lessonId,
          targetPageId: option.jumpToPageId,
        }).catch(() => undefined)
        goToPage(option.jumpToPageId)
        return
      }
      advanceItemOrPage()
    },
    [article, currentPage, effectivePageId, versionId, navigate, goToPage, advanceItemOrPage],
  )

  const startPageId = article
    ? (article.startPageId ?? article.pages[0]?.id ?? null)
    : null

  const replay = useMutation({
    mutationFn: () =>
      replayStory({
        articleId,
        versionId,
        fromPageId: effectivePageId ?? undefined,
        toPageId: startPageId ?? undefined,
        content: '',
      }),
    onSuccess: () => {
      progressWriter.clear(articleId, versionId)
      setShowSummary(false)
      if (startPageId != null) goToPage(startPageId)
      showToast('已重新开始本章')
      void queryClient.invalidateQueries({ queryKey: ['story', 'path', articleId] })
      void queryClient.invalidateQueries({ queryKey: ['story', 'run-state', bookId] })
    },
    onError: () => showToast('重玩失败，请重试'),
  })

  const toggleTranslation = useCallback((sentenceId: number) => {
    setTranslatedSentences((prev) => {
      const next = new Set(prev)
      if (next.has(sentenceId)) next.delete(sentenceId)
      else next.add(sentenceId)
      return next
    })
  }, [])

  const handleContinueAfterEnding = useCallback(() => {
    setShowSummary(true)
  }, [])

  const goCatalogue = useCallback(() => {
    navigate(`/interactive-fiction/catalogue/${bookId}`, { replace: true })
  }, [navigate, bookId])

  const handleBack = useCallback(() => {
    if (window.history.length > 1) navigate(-1)
    else navigate('/free-read/interactive-fiction', { replace: true })
  }, [navigate])

  const currentDialogue =
    currentItem?.kind === 'dialogue'
      ? (currentItem.dialogues[dialogueIndex] ?? currentItem.dialogues[0] ?? null)
      : null

  return {
    articleQuery,
    versionsQuery,
    pathQuery,
    summaryQuery,
    article,
    bookId,
    versionId,
    currentPage,
    initializing,
    currentItem,
    currentDialogue,
    stepIndex,
    showSummary,
    translatedSentences,
    replay,
    toastMessage,
    showToast,
    handleAdvance,
    advanceItemOrPage,
    handleChooseOption,
    handleContinueAfterEnding,
    toggleTranslation,
    goCatalogue,
    handleBack,
  }
}
