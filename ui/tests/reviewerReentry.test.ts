import { expect, it } from 'vitest'
import { StoryProgressWriter, getSavedStoryProgress } from '../src/stores/storyProgress'

it('a request from a closed reader cannot undo newer progress after reopening', () => {
  window.localStorage.clear()
  window.__READER_API_BASE__ = 'http://service-a:8787'
  const closedReader = new StoryProgressWriter()
  const oldToken = closedReader.begin()
  const reopenedReader = new StoryProgressWriter()
  const latestToken = reopenedReader.begin()
  reopenedReader.commit(latestToken, 3001, 1, 42726)
  expect(getSavedStoryProgress(3001, 1)).toBe(42726)
  closedReader.commit(oldToken, 3001, 1, 42725)
  expect(getSavedStoryProgress(3001, 1)).toBe(42726)
})

it('replay from another instance invalidates in-flight old response across writers', () => {
  window.localStorage.clear()
  window.__READER_API_BASE__ = 'http://service-a:8787'
  const closedReader = new StoryProgressWriter()
  const oldToken = closedReader.begin()
  const reopenedReader = new StoryProgressWriter()
  reopenedReader.clear(3001, 1)
  closedReader.commit(oldToken, 3001, 1, 42726)
  expect(getSavedStoryProgress(3001, 1)).toBeNull()
  const newToken = reopenedReader.begin()
  reopenedReader.commit(newToken, 3001, 1, 42725)
  expect(getSavedStoryProgress(3001, 1)).toBe(42725)
})

it('coordinates per service/chapter/version scope without blocking other scopes', () => {
  window.localStorage.clear()
  window.__READER_API_BASE__ = 'http://service-a:8787'
  const writerA = new StoryProgressWriter()
  const tokenA = writerA.begin()
  const writerB = new StoryProgressWriter()
  const tokenB = writerB.begin()
  writerB.commit(tokenB, 3002, 1, 111)
  writerA.commit(tokenA, 3001, 1, 222)
  expect(getSavedStoryProgress(3002, 1)).toBe(111)
  expect(getSavedStoryProgress(3001, 1)).toBe(222)
})
