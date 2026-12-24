import { beforeEach, describe, expect, it } from 'vitest'
import {
  clearStoryProgress,
  getSavedStoryProgress,
  saveStoryProgress,
} from '../src/stores/storyProgress'

describe('storyProgress device fallback', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.__READER_API_BASE__ = 'http://service-a:8787'
  })

  it('saves, reads and clears confirmed progress', () => {
    expect(getSavedStoryProgress(3001, 1)).toBeNull()
    saveStoryProgress(3001, 1, 42726)
    expect(getSavedStoryProgress(3001, 1)).toBe(42726)
    clearStoryProgress(3001, 1)
    expect(getSavedStoryProgress(3001, 1)).toBeNull()
  })

  it('isolates progress by service, chapter and version', () => {
    saveStoryProgress(3001, 1, 42726)
    expect(getSavedStoryProgress(3001, 1)).toBe(42726)
    expect(getSavedStoryProgress(3002, 1)).toBeNull()
    expect(getSavedStoryProgress(3001, 2)).toBeNull()
    window.__READER_API_BASE__ = 'http://service-b:8787'
    expect(getSavedStoryProgress(3001, 1)).toBeNull()
    saveStoryProgress(3001, 1, 111)
    expect(getSavedStoryProgress(3001, 1)).toBe(111)
    window.__READER_API_BASE__ = 'http://service-a:8787/'
    expect(getSavedStoryProgress(3001, 1)).toBe(42726)
  })

  it('ignores invalid ids and invalid stored values', () => {
    saveStoryProgress(0, 1, 10)
    expect(getSavedStoryProgress(0, 1)).toBeNull()
    window.localStorage.setItem(
      'mint-story-progress:http%3A%2F%2Fservice-a%3A8787:3001:1',
      'not-a-number',
    )
    expect(getSavedStoryProgress(3001, 1)).toBeNull()
  })
})

describe('StoryProgressWriter ordering', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.__READER_API_BASE__ = 'http://service-a:8787'
  })

  it('late old response cannot overwrite newer page progress', async () => {
    const { StoryProgressWriter } = await import('../src/stores/storyProgress')
    const writer = new StoryProgressWriter()
    const oldToken = writer.begin()
    const newToken = writer.begin()
    // 新页响应先到，旧页响应迟到
    writer.commit(newToken, 3001, 1, 42726)
    writer.commit(oldToken, 3001, 1, 42725)
    expect(getSavedStoryProgress(3001, 1)).toBe(42726)
  })

  it('late old response cannot overwrite progress after replay clear', async () => {
    const { StoryProgressWriter } = await import('../src/stores/storyProgress')
    const writer = new StoryProgressWriter()
    const oldToken = writer.begin()
    writer.clear(3001, 1)
    writer.commit(oldToken, 3001, 1, 42726)
    expect(getSavedStoryProgress(3001, 1)).toBeNull()
    const newToken = writer.begin()
    writer.commit(newToken, 3001, 1, 42725)
    expect(getSavedStoryProgress(3001, 1)).toBe(42725)
  })
})
