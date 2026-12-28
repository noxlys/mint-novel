import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  addNote,
  delNote,
  getArticleData,
  getKnowledgeCards,
  getNotes,
  queryWordDict,
  recordLookup,
  submitArticleAnswer,
  submitArticleDone,
  updateReadingTime,
} from '../../api/reader'
import type { WordDictResult } from '../../api/reader'
import { addStarWord } from '../../api/words'
import { useReaderSettings } from '../../stores/readerSettings'
import { useToast } from '../../lib/useToast'

export type ReaderSheet =
  | {
      type: 'word'
      word: string
      sentenceId: number
      sentence: string
      sentenceTranslate: string
    }
  | { type: 'settings' }
  | { type: 'notes'; sentenceId?: number; sentenceText?: string }
  | { type: 'toc' }
  | { type: 'quiz' }
  | null

export function useReaderPage(articleId: number, bookId: number) {
  const queryClient = useQueryClient()
  const { message: toastMessage, showToast } = useToast()

  const [sheet, setSheet] = useState<ReaderSheet>(null)
  const [expandedSentences, setExpandedSentences] = useState<Set<number>>(new Set())
  const [addedWords, setAddedWords] = useState<Set<string>>(new Set())
  const [justDone, setJustDone] = useState(false)

  const showTranslation = useReaderSettings((s) => s.showTranslation)
  const fontSize = useReaderSettings((s) => s.fontSize)
  const darkMode = useReaderSettings((s) => s.darkMode)
  const setFontSize = useReaderSettings((s) => s.setFontSize)
  const toggleDarkMode = useReaderSettings((s) => s.toggleDarkMode)
  const toggleTranslation = useReaderSettings((s) => s.toggleTranslation)

  const articleQuery = useQuery({
    queryKey: ['article', articleId],
    queryFn: () => getArticleData({ article_id: articleId, book_id: bookId || undefined }),
    enabled: articleId > 0,
  })
  const notesQuery = useQuery({
    queryKey: ['notes', articleId],
    queryFn: () => getNotes(articleId),
    enabled: articleId > 0,
  })
  const cardsQuery = useQuery({
    queryKey: ['cards', articleId],
    queryFn: () => getKnowledgeCards(articleId),
    enabled: articleId > 0,
  })

  const sheetWord = sheet?.type === 'word' ? sheet.word : ''
  const wordQuery = useQuery({
    queryKey: ['word', sheetWord.toLowerCase()],
    queryFn: () => queryWordDict(sheetWord),
    enabled: Boolean(sheetWord),
    staleTime: 5 * 60_000,
  })

  const article = articleQuery.data ?? null

  const addWord = useMutation({
    mutationFn: (dict: WordDictResult) => {
      if (!sheet || sheet.type !== 'word') throw new Error('no word selected')
      return addStarWord({
        word: dict.word || sheet.word,
        articleId,
        phonetic: dict.phonetic,
        means: dict.means,
        sentence: sheet.sentence,
        translate: sheet.sentenceTranslate,
      })
    },
    onSuccess: (_data, dict) => {
      const word = (dict.word || sheetWord).toLowerCase()
      setAddedWords((prev) => new Set(prev).add(word))
      showToast('已加入单词本')
      void queryClient.invalidateQueries({ queryKey: ['article', articleId] })
      void queryClient.invalidateQueries({ queryKey: ['words'] })
      void queryClient.invalidateQueries({ queryKey: ['user', 'stat'] })
    },
    onError: () => showToast('加入单词本失败，请重试'),
  })

  const addNoteMutation = useMutation({
    mutationFn: (input: { sentenceId?: string; content: string }) =>
      addNote({
        article_id: articleId,
        sentence_id: input.sentenceId,
        content: input.content,
      }),
    onSuccess: () => {
      showToast('笔记已保存')
      void queryClient.invalidateQueries({ queryKey: ['notes'] })
      void queryClient.invalidateQueries({ queryKey: ['user', 'stat'] })
    },
    onError: () => showToast('保存笔记失败，请重试'),
  })

  const delNoteMutation = useMutation({
    mutationFn: (id: number) => delNote(id),
    onSuccess: () => {
      showToast('笔记已删除')
      void queryClient.invalidateQueries({ queryKey: ['notes'] })
      void queryClient.invalidateQueries({ queryKey: ['user', 'stat'] })
    },
    onError: () => showToast('删除笔记失败'),
  })

  const markDone = useMutation({
    mutationFn: () => submitArticleDone(articleId),
    onSuccess: () => {
      setJustDone(true)
      showToast('已完成阅读')
      void queryClient.invalidateQueries({ queryKey: ['article', articleId] })
      void queryClient.invalidateQueries({ queryKey: ['shelf'] })
      void queryClient.invalidateQueries({ queryKey: ['read'] })
      void queryClient.invalidateQueries({ queryKey: ['book', 'detail'] })
      void queryClient.invalidateQueries({ queryKey: ['user'] })
    },
    onError: () => showToast('提交失败，请重试'),
  })

  const submitAnswer = useMutation({
    mutationFn: (answers: { id: number; answer: number }[]) =>
      submitArticleAnswer({ article_id: articleId, answers }),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ['article', articleId] }) },
    onError: () => showToast('提交失败，请重试'),
  })

  // 只累计正文已加载且页面可见的时长。
  const loadedId = article?.articleId
  useEffect(() => {
    if (!loadedId || loadedId !== articleId) return
    let start: number | null = document.hidden ? null : performance.now()
    const flush = () => {
      if (start === null) return
      const now = performance.now()
      const seconds = Math.round((now - start) / 1000)
      start = now
      if (seconds >= 3) {
        void updateReadingTime(articleId, seconds).then(() => {
          void queryClient.invalidateQueries({ queryKey: ['read', 'books'] })
          void queryClient.invalidateQueries({ queryKey: ['user'] })
        }).catch(() => undefined)
      }
    }
    const pause = () => {
      flush()
      start = null
    }
    const timer = window.setInterval(flush, 30_000)
    const onVisibility = () => {
      if (document.hidden) pause()
      else start ??= performance.now()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', pause)
    window.addEventListener('pageshow', onVisibility)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', pause)
      window.removeEventListener('pageshow', onVisibility)
      pause()
    }
  }, [articleId, loadedId, queryClient])

  const toggleSentence = useCallback((sentenceId: number) => {
    setExpandedSentences((prev) => {
      const next = new Set(prev)
      if (next.has(sentenceId)) next.delete(sentenceId)
      else next.add(sentenceId)
      return next
    })
  }, [])

  const openWord = useCallback(
    (word: string, sentenceId: number, sentence: string, sentenceTranslate: string) => {
      if (articleId > 0 && word.trim()) void recordLookup(articleId, word).catch(() => undefined)
      setSheet({ type: 'word', word, sentenceId, sentence, sentenceTranslate })
    },
    [articleId],
  )
  const openSettings = useCallback(() => setSheet({ type: 'settings' }), [])
  const openNotes = useCallback(
    (sentenceId?: number, sentenceText?: string) =>
      setSheet({ type: 'notes', sentenceId, sentenceText }),
    [],
  )
  const openToc = useCallback(() => setSheet({ type: 'toc' }), [])
  const openQuiz = useCallback(() => setSheet({ type: 'quiz' }), [])
  const closeSheet = useCallback(() => setSheet(null), [])

  const isStarred = useMemo(() => {
    if (!sheet || sheet.type !== 'word') return false
    const word = sheet.word.toLowerCase()
    return Boolean(article?.userStarWords.includes(word)) || addedWords.has(word)
  }, [sheet, article, addedWords])

  const matchedCard = useMemo(() => {
    if (!sheet || sheet.type !== 'word') return null
    const word = sheet.word.toLowerCase()
    return (cardsQuery.data ?? []).find((c) => c.name.toLowerCase() === word) ?? null
  }, [sheet, cardsQuery.data])

  const notes = notesQuery.data ?? []

  return {
    articleQuery,
    notesQuery,
    cardsQuery,
    wordQuery,
    article,
    notes,
    sheet,
    sheetWord,
    isStarred,
    matchedCard,
    addedWords,
    expandedSentences,
    showTranslation,
    fontSize,
    darkMode,
    toastMessage,
    showToast,
    addWord,
    addNoteMutation,
    delNoteMutation,
    markDone,
    submitAnswer,
    justDone,
    setFontSize,
    toggleDarkMode,
    toggleTranslation,
    toggleSentence,
    openWord,
    openSettings,
    openNotes,
    openToc,
    openQuiz,
    closeSheet,
  }
}
