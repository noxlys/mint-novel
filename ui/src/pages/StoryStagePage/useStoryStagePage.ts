import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  advanceStory,
  findNextPage,
  getStoryArticle,
  getStoryPathDetail,
  getStoryRunState,
  getStorySummary,
  getStoryVersions,
  recordStoryNode,
  replayStory,
} from '../../api/story'
import type { StoryOption, StoryVersions } from '../../api/story'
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

  const [progressWriter] = useState(() => new StoryProgressWriter())
  const advancing = useRef(false)
  const confirmedPage = useRef<{ articleId: number; versionId: number; pageId: number } | null>(null)
  const active = useRef(true)
  useEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])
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
    enabled: Boolean(article) && !versionsQuery.isLoading,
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

  // PostgreSQL 的游标也能表示刚重玩或跨章时没有节点的存档。
  const initialPageId = useMemo(() => {
    if (!article || versionsQuery.isLoading || pathQuery.isLoading) return null
    const exists = (id: number) => article.pages.some((p) => p.id === id)
    const cursor = pathQuery.data?.storyPath.resumePageId
    if (cursor && exists(cursor)) return cursor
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
  }, [article, versionsQuery.isLoading, pathQuery.isLoading, pathQuery.data, pageIdParam, articleId, versionId])

  const effectivePageId = currentPageId ?? initialPageId
  const initializing = Boolean(article && (versionsQuery.isLoading || pathQuery.isLoading) && effectivePageId == null)

  // 记录访问过的节点（供后端保存进度）；成功后刷新 path，保证再次进入目录时 resumePageId 是最新进度
  useEffect(() => {
    if (!article || effectivePageId == null) return
    const saved = confirmedPage.current
    if (saved?.articleId === articleId && saved.versionId === versionId && saved.pageId === effectivePageId) return
    const page = article.pages.find((p) => p.id === effectivePageId)
    if (!page) return
    const progressToken = progressWriter.begin()
    void recordStoryNode({
      articleId: article.articleId,
      bookId: article.bookId,
      versionId,
      pageId: effectivePageId,
      fromPageId: 0,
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

  const finishPage = useCallback(async (option?: StoryOption) => {
    if (advancing.current || !article || !currentPage) return
    advancing.current = true
    const token = progressWriter.begin()
    try {
      const saved = await advanceStory({
        articleId, bookId, versionId, fromPageId: currentPage.id,
        option: option && currentItem ? { index: option.id, componentId: currentItem.id } : undefined,
      })
      // SQLite has no story cursor. Preserve its local graph navigation.
      const edge = findNextPage(article, currentPage.id)
      const cross = option?.crossChapter ?? (option?.jumpToPageId ? undefined : edge?.crossChapter)
      const target = saved?.nextArticleId ?? cross?.targetLessonId ?? articleId
      const page = saved ? saved.nextPageId : cross?.targetPageId ?? option?.jumpToPageId ?? edge?.pageId
      if (page) progressWriter.commit(token, target, versionId, page)
      void queryClient.invalidateQueries({ queryKey: ['story', 'path', articleId] })
      for (const key of ['run-state', 'endings', 'capacities', 'tasks']) {
        void queryClient.invalidateQueries({ queryKey: ['story', key, bookId] })
      }
      if (!page || target !== articleId) {
        for (const key of ['read', 'user', 'shelf']) void queryClient.invalidateQueries({ queryKey: [key] })
        void queryClient.invalidateQueries({ queryKey: ['story', 'summary', articleId] })
        void queryClient.invalidateQueries({ queryKey: ['story', 'versions', bookId] })
        void queryClient.invalidateQueries({ queryKey: ['story', 'book', bookId] })
      }
      if (!active.current) return
      if (!page) setShowSummary(true)
      else if (target === articleId) {
        confirmedPage.current = saved ? { articleId, versionId, pageId: page } : null
        goToPage(page)
      }
      else {
        void queryClient.invalidateQueries({ queryKey: ['story', 'path', target] })
        navigate(`/interactive-fiction/stage/${target}?pageId=${page}`)
      }
    } catch {
      if (active.current) showToast('进度未确认，请重试')
    } finally {
      advancing.current = false
    }
  }, [article, articleId, bookId, currentPage, currentItem, versionId, goToPage, navigate,
    progressWriter, queryClient, showToast])

  const advanceItemOrPage = useCallback(() => {
    if (!currentPage || advancing.current) return
    if (stepIndex + 1 < currentPage.items.length) {
      setStepIndex(stepIndex + 1)
      setDialogueIndex(0)
      setTranslatedSentences(new Set())
      return
    }
    void finishPage()
  }, [currentPage, stepIndex, finishPage])

  const handleAdvance = useCallback(() => {
    if (!currentItem || !currentPage || advancing.current) return
    if (currentItem.kind === 'dialogue') {
      if (dialogueIndex + 1 < currentItem.dialogues.length) {
        setDialogueIndex(dialogueIndex + 1)
        return
      }
      advanceItemOrPage()
      return
    }
    if (currentItem.kind === 'aside') {
      advanceItemOrPage()
    }
  }, [currentItem, currentPage, dialogueIndex, advanceItemOrPage])

  const handleChooseOption = useCallback((option: StoryOption) => {
    void finishPage(option)
  }, [finishPage])

  const startPageId = article
    ? (article.startPageId ?? article.pages[0]?.id ?? null)
    : null

  const replay = useMutation({
    mutationFn: () =>
      replayStory({
        mode: 'restart',
        articleId,
        versionId,
        fromPageId: effectivePageId ?? undefined,
        toPageId: startPageId ?? undefined,
        content: '',
      }),
    onSuccess: (targetVersion) => {
      confirmedPage.current = null
      progressWriter.clear(articleId, targetVersion ?? versionId)
      if (targetVersion && targetVersion !== versionId) {
        queryClient.setQueryData<StoryVersions>(['story', 'versions', bookId], (old) =>
          old && { ...old, activeVersionId: targetVersion },
        )
      }
      setShowSummary(false)
      if (startPageId != null) goToPage(startPageId)
      showToast('已重新开始本章')
      void queryClient.invalidateQueries({ queryKey: ['story'] })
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
    void finishPage()
  }, [finishPage])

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
