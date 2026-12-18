import { afterEach, describe, expect, it, vi } from 'vitest'
import { getArticleData, queryWordDict } from '../src/api/reader'
import { addStarWord, getStarWords } from '../src/api/words'

function stubFetch(data: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ code: 1, message: 'success', data }),
    }),
  )
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('reader api', () => {
  it('maps article detail, sentences and highlights', async () => {
    stubFetch({
      id: 1005,
      book_id: 103,
      title: 'The Fox and the Crow',
      title_cn: '狐狸和乌鸦',
      author: '伊索',
      words_count: 51,
      article_info: {
        articleId: 1005,
        content: {
          paragraphs: [
            {
              id: 1,
              sentences: [
                {
                  id: 11,
                  text: 'A crow found cheese.',
                  translate: '乌鸦找到了奶酪。',
                  words: [
                    { id: 1, text: 'A', type: 0, exams: [] },
                    { id: 2, text: ' ', type: 1, exams: [] },
                    { id: 3, text: 'cheese', type: 0, exams: ['中考'] },
                    { id: 4, text: '.', type: 2, exams: [] },
                  ],
                },
              ],
            },
          ],
        },
      },
      user_star_words: [{ word: 'cheese', word_attr: '{}' }],
      user_read_info: { is_done: 1 },
      problem_info: null,
      book: { book_id: 103, name_cn: '伊索寓言', chapter_simple_info: [] },
    })

    const article = await getArticleData({ article_id: 1005, book_id: 103 })
    expect(article).not.toBeNull()
    expect(article?.title).toBe('The Fox and the Crow')
    expect(article?.paragraphs[0].sentences[0].translate).toBe('乌鸦找到了奶酪。')
    expect(article?.paragraphs[0].sentences[0].words[2].exams).toEqual(['中考'])
    expect(article?.userStarWords).toEqual(['cheese'])
    expect(article?.isDone).toBe(true)
    expect(article?.problems).toEqual([])
  })

  it('maps word dictionary result', async () => {
    stubFetch({
      origin_word: 'cheese',
      is_valid: 1,
      mean_info: [{ type: 'n. ', means: '奶酪' }],
      ukPhonetic: { accent: '/tʃiːz/', audio: '' },
      usPhonetic: { accent: '/tʃiːz/', audio: '' },
    })

    const dict = await queryWordDict('cheese')
    expect(dict.word).toBe('cheese')
    expect(dict.phonetic).toBe('/tʃiːz/')
    expect(dict.isValid).toBe(true)
    expect(dict.means).toEqual([{ type: 'n. ', means: '奶酪' }])
  })
})

describe('words api', () => {
  it('maps star_words payload including word_attr json string', async () => {
    stubFetch({
      star_words_count: 1,
      new_star_words_count: 1,
      statistic_overall: { learned: 0, learning: 0, not_learned: 1 },
      statistic_by_exam: [],
      star_words_list: [
        {
          id: 1,
          word: 'cheese',
          word_attr: JSON.stringify({
            phonetic: '/tʃiːz/',
            means: [{ type: 'n. ', means: '奶酪' }],
          }),
          sentence: 'A crow found a piece of cheese.',
          translate: '乌鸦找到了一块奶酪。',
          created_at: '2026-12-18 21:02:59',
        },
      ],
    })

    const data = await getStarWords()
    expect(data.starWordsCount).toBe(1)
    expect(data.starWordsList[0]).toMatchObject({
      word: 'cheese',
      phonetic: '/tʃiːz/',
      means: [{ type: 'n. ', means: '奶酪' }],
    })
  })

  it('sends add_star_word with word_attr string in JSON body', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ code: 1, message: 'success', data: {} }),
    })
    vi.stubGlobal('fetch', fetchMock)

    await addStarWord({
      word: 'cheese',
      phonetic: '/tʃiːz/',
      means: [{ type: 'n. ', means: '奶酪' }],
      sentence: 'A piece of cheese.',
      translate: '一块奶酪。',
    })

    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toContain('/add_star_word')
    expect(init.method).toBe('POST')
    const body = JSON.parse(init.body)
    expect(body.word).toBe('cheese')
    expect(JSON.parse(body.word_attr)).toEqual({
      phonetic: '/tʃiːz/',
      means: [{ type: 'n. ', means: '奶酪' }],
    })
  })
})
