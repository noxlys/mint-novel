import { initializeReader } from '../src/api/readerSession'
import { request } from '../src/api/client'
import { expect, it } from 'vitest'
import { addNote, getArticleData, getMyNotes, submitArticleAnswer } from '../src/api/reader'
import { getStoryEndings, getStoryPathDetail, getStoryVersions } from '../src/api/story'
import { getUserStatData } from '../src/api/user'

const base = process.env.MINT_TEST_READBACK_BASE

// Android populated this schema. The server has since restarted on a new port.
it.runIf(base)('opens the Android save on WebView and updates one answer', async () => {
  expect(base).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
  window.__READER_API_BASE__ = base
  initializeReader()
  await request('reader/accept', { method: 'POST', body: { code: process.env.MINT_TEST_PAIR_CODE } })
  try {
    const article = await getArticleData({ article_id: 1001 })
    expect(article?.isDone).toBe(true)
    expect(article?.savedAnswers).toEqual({ 41: 0, 72: 1 })
    expect((await getMyNotes()).map((note) => note.content)).toHaveLength(100)
    expect((await getUserStatData()).totalReadMinutes).toBe(2)
    const versions = await getStoryVersions(201)
    expect(versions.activeVersionId).toBe(2)
    expect(versions.versions.map((v) => v.resumeArticleId)).toEqual([3001, 3001])
    for (const version of [1, 2]) {
      const { storyPath } = await getStoryPathDetail(3001, version)
      expect(storyPath).toMatchObject({ hasProgress: true, isComplete: true, resumePageId: 42726 + version })
    }
    expect((await getStoryEndings(201, 2)).endings).toHaveLength(2)
    await submitArticleAnswer({ article_id: 1001, answers: [{ id: 41, answer: 1 }] })
    expect((await getArticleData({ article_id: 1001 }))?.savedAnswers).toEqual({ 41: 1, 72: 1 })
    await addNote({ article_id: 1001, content: '来自另一台设备' })
    expect((await getMyNotes())[0].content).toBe('来自另一台设备')
  } finally {
    delete window.__READER_API_BASE__
  }
}, 15000)
