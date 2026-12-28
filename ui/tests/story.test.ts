import { afterEach, describe, expect, it, vi } from 'vitest'
import { advanceStory, findNextPage, getStoryArticle, getStorySummary, getStoryVersions } from '../src/api/story'

function stubFetch(data: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ code: 1, message: 'success', data }),
    }),
  )
}

const sentence = (id: number, text: string, translate = '') => ({
  id,
  text,
  translate,
  words: [
    { id: id * 10 + 1, text, type: 0, exams: [] },
    { id: id * 10 + 2, text: '.', type: 2, exams: [] },
  ],
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('story api', () => {
  it('requires an acknowledgement before using the local graph', async () => {
    const input = { articleId: 3001, bookId: 201, versionId: 1, fromPageId: 42725 }
    for (const data of [null, { success: false }, { nextPageId: 42726 }, { nextArticleId: 3001 }]) {
      stubFetch(data)
      await expect(advanceStory(input)).rejects.toThrow()
    }
    stubFetch({ success: true })
    await expect(advanceStory(input)).resolves.toBeNull()
  })

  it('maps interactive article pages, graph, dialogue, aside, choice and ending', async () => {
    stubFetch({
      id: 3001,
      book_id: 201,
      title: 'The Lantern Keeper',
      title_cn: '守灯人',
      author: '原创',
      book: { name: 'The Lantern Keeper', name_cn: '守灯人' },
      article_info: {
        graphMap: {
          nodes: [
            { id: 101, pageIsChapterStartPoint: true },
            { id: 102 },
            { id: 103 },
            { id: 104 },
          ],
          edges: [
            { source: 101, target: 102, sourceLessonId: 1, targetLessonId: 1, type: 'pageToPage' },
            { source: 102, target: 103, sourceLessonId: 1, targetLessonId: 1, type: 'pageToPage' },
          ],
        },
        pages: [
          {
            id: 101,
            lessonId: 1,
            seqNo: 1,
            name: '灯塔下的陌生人',
            items: [
              {
                id: 1,
                comName: 'dialogueBranchCom',
                type: 2,
                dialogueData: {
                  dialogueOptions: [
                    {
                      relateNpc: { id: 11, labelName: '旅人' },
                      content: { paragraphs: [{ id: 1, sentences: [sentence(1, 'Hello')] }] },
                    },
                  ],
                },
              },
            ],
          },
          {
            id: 102,
            lessonId: 1,
            seqNo: 2,
            name: '旧信',
            items: [
              {
                id: 2,
                comName: 'dialogueBranchCom',
                type: 1,
                asideData: { content: { paragraphs: [{ id: 2, sentences: [sentence(2, 'A letter')] }] } },
              },
            ],
          },
          {
            id: 103,
            lessonId: 1,
            seqNo: 3,
            name: '选择',
            items: [
              {
                id: 3,
                comName: 'choiceCom',
                type: 3,
                selectData: {
                  stemContent: { paragraphs: [{ id: 3, sentences: [sentence(3, 'What now?')] }] },
                  options: [
                    {
                      content: { paragraphs: [{ id: 4, sentences: [sentence(4, 'Open it')] }] },
                      nextPage: 104,
                    },
                    {
                      content: { paragraphs: [{ id: 5, sentences: [sentence(5, 'Leave')] }] },
                      nextPage: 102,
                    },
                  ],
                },
              },
            ],
          },
          {
            id: 104,
            lessonId: 1,
            seqNo: 4,
            name: '灯亮着',
            items: [
              {
                id: 4,
                comName: 'ending',
                titleCn: '灯亮着',
                contentCn: '暴风雨过去。',
              },
            ],
          },
        ],
      },
    })

    const article = await getStoryArticle(3001)
    expect(article?.startPageId).toBe(101)
    expect(article?.pages).toHaveLength(4)

    const dialogue = article!.pages[0].items[0]
    expect(dialogue.kind).toBe('dialogue')
    if (dialogue.kind === 'dialogue') {
      expect(dialogue.dialogues[0].npcName).toBe('旅人')
      expect(dialogue.dialogues[0].paragraphs[0].sentences[0].text).toBe('Hello')
    }

    const aside = article!.pages[1].items[0]
    expect(aside.kind).toBe('aside')

    const choice = article!.pages[2].items[0]
    expect(choice.kind).toBe('choice')
    if (choice.kind === 'choice') {
      expect(choice.stem[0].sentences[0].text).toBe('What now?')
      expect(choice.options[0].label).toBe('Open it')
      expect(choice.options[0].jumpToPageId).toBe(104)
      expect(choice.options[1].jumpToPageId).toBe(102)
    }

    const ending = article!.pages[3].items[0]
    expect(ending.kind).toBe('ending')
    if (ending.kind === 'ending') {
      expect(ending.ending.titleCn).toBe('灯亮着')
    }

    expect(findNextPage(article!, 101)).toEqual({ pageId: 102 })
    expect(findNextPage(article!, 104)).toBeNull()
  })

  it('normalizes versions, run state friendly defaults and summary', async () => {
    stubFetch({ versions: [{ versionId: 2, originVersion: false, name: '重制版' }], activeVersionId: 2 })
    const versions = await getStoryVersions(201)
    expect(versions.activeVersionId).toBe(2)
    expect(versions.versions[0].name).toBe('重制版')

    stubFetch({
      cultureCardIds: [],
      wordCount: 42,
      lineCount: 6,
      starWordCount: 1,
      queryWordList: [
        {
          word: 'storm',
          accentUsa: '/stɔːrm/',
          exams: ['中考'],
          means: [{ meanTypeStr: 'n.', mean: '暴风雨' }],
        },
      ],
    })
    const summary = await getStorySummary(3001, 2)
    expect(summary.wordCount).toBe(42)
    expect(summary.queryWordList[0]).toMatchObject({
      word: 'storm',
      phonetic: '/stɔːrm/',
      means: [{ type: 'n.', mean: '暴风雨' }],
    })
  })

  it('treats null data as empty result', async () => {
    stubFetch(null)
    const article = await getStoryArticle(9999)
    expect(article).toBeNull()
  })
})
