import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import BottomSheet from '../../components/BottomSheet/BottomSheet'
import Empty from '../../components/Empty/Empty'
import ErrorView from '../../components/ErrorView/ErrorView'
import Skeleton from '../../components/Skeleton/Skeleton'
import Toast from '../../components/Toast/Toast'
import styles from './ReaderPage.module.css'
import { useReaderPage } from './useReaderPage'

export default function ReaderPage() {
  const [params] = useSearchParams()
  const articleId = Number(params.get('articleId') || 0)
  const bookId = Number(params.get('bookId') || 0)
  return <ReaderView key={articleId} articleId={articleId} bookId={bookId} />
}

function ReaderView({ articleId, bookId }: { articleId: number; bookId: number }) {
  const navigate = useNavigate()
  const reader = useReaderPage(articleId, bookId)
  const {
    articleQuery,
    notesQuery,
    wordQuery,
    article,
    notes,
    sheet,
    isStarred,
    matchedCard,
    addedWords,
    expandedSentences,
    showTranslation,
    fontSize,
    darkMode,
    toastMessage,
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
  } = reader

  const [noteContent, setNoteContent] = useState('')
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({})
  const [quizSubmitted, setQuizSubmitted] = useState(false)

  function handleBack() {
    if (window.history.length > 1) navigate(-1)
    else navigate('/free-read/recommend', { replace: true })
  }

  function handleOpenQuiz() {
    setQuizAnswers(article?.savedAnswers ?? {})
    setQuizSubmitted(false)
    openQuiz()
  }

  function handleCloseSheet() {
    setNoteContent('')
    reader.closeSheet()
  }

  const bookChapters = article?.book?.chapters ?? []
  const currentIndex = bookChapters.findIndex((c) => c.chapterId === articleId)
  const nextChapter =
    currentIndex >= 0
      ? bookChapters.slice(currentIndex + 1).find((c) => c.isOnline)
      : undefined

  const done = Boolean(article?.isDone) || justDone
  const starredCount = article?.userStarWords.length ?? 0

  return (
    <div className={`${styles.page}${darkMode ? ` ${styles.dark}` : ''}`}>
      <header className={styles.topBar}>
        <button type="button" className={styles.iconButton} aria-label="返回" onClick={handleBack}>
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path
              d="M12.5 4.2L6.7 10l5.8 5.8"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        <div className={styles.topActions}>
          <button
            type="button"
            className={`${styles.translateToggle}${showTranslation ? ` ${styles.translateOn}` : ''}`}
            aria-label="显示译文"
            aria-pressed={showTranslation}
            onClick={toggleTranslation}
          >
            译
          </button>
          <Link to="/words-book" className={styles.wordbookLink} aria-label="单词本">
            <span className={styles.wordbookA}>A</span>
            {starredCount > 0 && <span className={styles.badge}>{starredCount}</span>}
          </Link>
          <button
            type="button"
            className={styles.iconButton}
            aria-label="阅读设置"
            onClick={openSettings}
          >
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path
                d="M3 6h8M15 6h2M3 14h2M9 14h8M13 4v4M7 12v4"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
      </header>

      {articleQuery.isLoading && <Skeleton rows={5} />}
      {articleQuery.isError && (
        <ErrorView message="文章加载失败" onRetry={() => void articleQuery.refetch()} />
      )}
      {articleQuery.isSuccess && !article && (
        <Empty
          description="文章不存在或已下架"
          action={
            <Link to="/free-read/recommend" className={styles.primaryButton}>
              返回首页
            </Link>
          }
        />
      )}

      {article && (
        <>
          <article className={styles.article}>
            <h1 className={styles.title}>{article.title}</h1>
            {article.author && <div className={styles.meta}>作者：{article.author}</div>}
            <div className={styles.meta}>
              {article.wordsCount}词{article.gradeShowName ? ` · ${article.gradeShowName}` : ''}
            </div>

            <div className={styles.content} style={{ fontSize: `${fontSize}px` }}>
              {article.paragraphs.map((paragraph) => (
                <div key={paragraph.id} className={styles.paragraph}>
                  {paragraph.sentences.map((sentence) => {
                    const showTrans = showTranslation || expandedSentences.has(sentence.id)
                    return (
                      <span key={sentence.id} className={styles.sentence}>
                        {sentence.words.map((word) => {
                          if (word.type === 1) {
                            return <span key={word.id}>{word.text}</span>
                          }
                          if (word.type === 2) {
                            return (
                              <span key={word.id} className={styles.punct}>
                                {word.text}
                              </span>
                            )
                          }
                          const lower = word.text.toLowerCase()
                          const isKeyWord = word.exams.length > 0
                          const starred =
                            article.userStarWords.includes(lower) || addedWords.has(lower)
                          return (
                            <button
                              key={word.id}
                              type="button"
                              className={`${styles.word}${isKeyWord ? ` ${styles.keyWord}` : ''}${starred ? ` ${styles.starred}` : ''}`}
                              onClick={() =>
                                openWord(word.text, sentence.id, sentence.text, sentence.translate)
                              }
                            >
                              {word.text}
                            </button>
                          )
                        })}
                        <button
                          type="button"
                          className={styles.sentenceAction}
                          aria-label="显示译文"
                          aria-pressed={showTrans}
                          onClick={() => toggleSentence(sentence.id)}
                        >
                          译
                        </button>
                        <button
                          type="button"
                          className={styles.sentenceAction}
                          aria-label="句子笔记"
                          onClick={() => openNotes(sentence.id, sentence.text)}
                        >
                          记
                        </button>
                        {showTrans && sentence.translate && (
                          <span className={styles.translation}>{sentence.translate}</span>
                        )}
                      </span>
                    )
                  })}
                </div>
              ))}
            </div>

            <section className={styles.endSection}>
              {article.problems.length > 0 && (
                <button
                  type="button"
                  className={styles.outlineButton}
                  onClick={handleOpenQuiz}
                >
                  {done ? '查看题目' : '回答文末题目'}
                </button>
              )}
              {!done ? (
                <button
                  type="button"
                  className={styles.primaryButton}
                  onClick={() => markDone.mutate()}
                  disabled={markDone.isPending}
                >
                  {markDone.isPending ? '提交中…' : '完成阅读'}
                </button>
              ) : (
                <div className={styles.doneCard}>
                  <div className={styles.doneTitle}>已完成阅读</div>
                  <div className={styles.doneActions}>
                    {nextChapter && (
                      <button
                        type="button"
                        className={styles.primaryButton}
                        onClick={() =>
                          navigate(
                            `/reading-article?articleId=${nextChapter.chapterId}&bookId=${article.bookId}`,
                          )
                        }
                      >
                        下一篇：{nextChapter.chapterTitleCn || nextChapter.chapterTitle}
                      </button>
                    )}
                    <Link to="/free-read/recommend" className={styles.outlineButton}>
                      返回首页
                    </Link>
                  </div>
                </div>
              )}
            </section>
          </article>

          <nav className={styles.toolbar} aria-label="阅读工具栏">
            <button type="button" className={styles.toolButton} aria-label="目录" onClick={openToc}>
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path
                  d="M3 5h14M3 10h14M3 15h14"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
            </button>
            <button
              type="button"
              className={styles.toolButton}
              aria-label="字体设置"
              onClick={openSettings}
            >
              <span className={styles.toolLetter}>A</span>
            </button>
            <button
              type="button"
              className={styles.toolButton}
              aria-label="我的笔记"
              onClick={() => openNotes()}
            >
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path
                  d="M14.5 3.5l2 2-9 9-2.8.8.8-2.8 9-9z"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </nav>
        </>
      )}

      {/* 查词弹层 */}
      <BottomSheet
        open={sheet?.type === 'word'}
        onClose={handleCloseSheet}
        title="查词"
      >
        {wordQuery.isLoading && <div className={styles.sheetHint}>查询中…</div>}
        {wordQuery.isError && (
          <div className={styles.sheetHint}>
            查询失败
            <button
              type="button"
              className={styles.linkButton}
              onClick={() => void wordQuery.refetch()}
            >
              重试
            </button>
          </div>
        )}
        {wordQuery.isSuccess && wordQuery.data && (
          <div className={styles.wordSheet}>
            <div className={styles.wordHead}>
              <span className={styles.wordTitle}>{wordQuery.data.word}</span>
              {wordQuery.data.phonetic && (
                <span className={styles.phonetic}>{wordQuery.data.phonetic}</span>
              )}
            </div>
            <ul className={styles.means}>
              {wordQuery.data.means.map((m, idx) => (
                <li key={idx} className={styles.meanLine}>
                  {m.type}
                  {m.means}
                </li>
              ))}
            </ul>
            {matchedCard && (
              <div className={styles.knowledgeCard}>
                <div className={styles.knowledgeTitle}>{matchedCard.translate}</div>
                <div className={styles.knowledgeText}>{matchedCard.explain}</div>
              </div>
            )}
            {sheet?.type === 'word' && sheet.sentence && (
              <div className={styles.contextBox}>
                <div className={styles.contextLabel}>例句</div>
                <div className={styles.contextEn}>{sheet.sentence}</div>
                {sheet.sentenceTranslate && (
                  <div className={styles.contextZh}>{sheet.sentenceTranslate}</div>
                )}
              </div>
            )}
            <button
              type="button"
              className={styles.primaryButton}
              disabled={isStarred || addWord.isPending}
              onClick={() => {
                if (wordQuery.data) addWord.mutate(wordQuery.data)
              }}
            >
              {isStarred ? '已加入单词本' : addWord.isPending ? '加入中…' : '加入生词本'}
            </button>
          </div>
        )}
      </BottomSheet>

      {/* 阅读设置弹层 */}
      <BottomSheet
        open={sheet?.type === 'settings'}
        onClose={handleCloseSheet}
        title="阅读设置"
      >
        <div className={styles.settings}>
          <div className={styles.settingRow}>
            <span>字号</span>
            <div className={styles.fontControls}>
              <button
                type="button"
                className={styles.stepButton}
                aria-label="减小字号"
                disabled={fontSize <= 14}
                onClick={() => setFontSize(Math.max(14, fontSize - 1))}
              >
                A-
              </button>
              <span className={styles.fontValue}>{fontSize}</span>
              <button
                type="button"
                className={styles.stepButton}
                aria-label="增大字号"
                disabled={fontSize >= 24}
                onClick={() => setFontSize(Math.min(24, fontSize + 1))}
              >
                A+
              </button>
            </div>
          </div>
          <div className={styles.settingRow}>
            <span>显示译文</span>
            <button
              type="button"
              role="switch"
              aria-checked={showTranslation}
              className={`${styles.switch}${showTranslation ? ` ${styles.switchOn}` : ''}`}
              onClick={toggleTranslation}
            />
          </div>
          <div className={styles.settingRow}>
            <span>夜间模式</span>
            <button
              type="button"
              role="switch"
              aria-checked={darkMode}
              className={`${styles.switch}${darkMode ? ` ${styles.switchOn}` : ''}`}
              onClick={toggleDarkMode}
            />
          </div>
        </div>
      </BottomSheet>

      {/* 笔记弹层 */}
      <BottomSheet
        open={sheet?.type === 'notes'}
        onClose={handleCloseSheet}
        title={sheet?.type === 'notes' && sheet.sentenceId ? '句子笔记' : '我的笔记'}
      >
        {sheet?.type === 'notes' && sheet.sentenceText && (
          <div className={styles.contextBox}>
            <div className={styles.contextLabel}>选中句子</div>
            <div className={styles.contextEn}>{sheet.sentenceText}</div>
          </div>
        )}

        {notesQuery.isLoading && <div className={styles.sheetHint}>加载中…</div>}
        {notesQuery.isError && (
          <div className={styles.sheetHint}>
            笔记加载失败
            <button
              type="button"
              className={styles.linkButton}
              onClick={() => void notesQuery.refetch()}
            >
              重试
            </button>
          </div>
        )}
        {notesQuery.isSuccess && notes.length === 0 && (
          <div className={styles.sheetHint}>还没有笔记</div>
        )}
        {notes.length > 0 && (
          <ul className={styles.noteList}>
            {notes.map((note) => (
              <li key={note.id} className={styles.noteItem}>
                <div className={styles.noteContent}>{note.content}</div>
                <div className={styles.noteFooter}>
                  <span className={styles.noteTime}>{note.createdAt}</span>
                  <button
                    type="button"
                    className={styles.linkButton}
                    aria-label="删除笔记"
                    onClick={() => delNoteMutation.mutate(note.id)}
                  >
                    删除
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className={styles.noteEditor}>
          <textarea
            className={styles.textarea}
            placeholder="写下你的笔记…"
            value={noteContent}
            maxLength={500}
            onChange={(event) => setNoteContent(event.target.value)}
          />
          <button
            type="button"
            className={styles.primaryButton}
            disabled={!noteContent.trim() || addNoteMutation.isPending}
            onClick={() => {
              if (!noteContent.trim()) return
              addNoteMutation.mutate(
                {
                  sentenceId:
                    sheet?.type === 'notes' && sheet.sentenceId
                      ? String(sheet.sentenceId)
                      : undefined,
                  content: noteContent.trim(),
                },
                { onSuccess: () => setNoteContent('') },
              )
            }}
          >
            {addNoteMutation.isPending ? '保存中…' : '保存笔记'}
          </button>
        </div>
      </BottomSheet>

      {/* 目录弹层 */}
      <BottomSheet open={sheet?.type === 'toc'} onClose={handleCloseSheet} title="目录">
        {article?.book && (
          <div className={styles.tocBook}>
            {article.book.nameCn || article.book.name} · {bookChapters.length} 章
          </div>
        )}
        {bookChapters.length === 0 && <div className={styles.sheetHint}>暂无目录</div>}
        <ul className={styles.tocList}>
          {bookChapters.map((chapter) => (
            <li key={chapter.chapterId}>
              <button
                type="button"
                className={`${styles.tocItem}${chapter.chapterId === articleId ? ` ${styles.tocActive}` : ''}`}
                disabled={!chapter.isOnline}
                onClick={() =>
                  navigate(
                    `/reading-article?articleId=${chapter.chapterId}&bookId=${article?.bookId ?? bookId}`,
                    { replace: true },
                  )
                }
              >
                <span className={styles.tocNum}>{chapter.chapterNum}</span>
                <span className={styles.tocTitle}>
                  {chapter.chapterTitleCn || chapter.chapterTitle}
                  {chapter.chapterTitle && chapter.chapterTitleCn ? (
                    <span className={styles.tocSub}>{chapter.chapterTitle}</span>
                  ) : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </BottomSheet>

      {/* 答题弹层 */}
      <BottomSheet open={sheet?.type === 'quiz'} onClose={handleCloseSheet} title="文末答题">
        {article && article.problems.length > 0 ? (
          <div className={styles.quiz}>
            {article.problems.map((problem, qIndex) => {
              const selected = quizAnswers[problem.id]
              return (
                <div key={problem.id} className={styles.question}>
                  <div className={styles.questionTitle}>
                    {qIndex + 1}. {problem.title}
                  </div>
                  <ul className={styles.options}>
                    {problem.options.map((option, oIndex) => {
                      const chosen = selected === oIndex
                      let stateClass = ''
                      if (quizSubmitted) {
                        if (option.isRight) stateClass = styles.optionRight
                        else if (chosen) stateClass = styles.optionWrong
                      } else if (chosen) {
                        stateClass = styles.optionChosen
                      }
                      return (
                        <li key={oIndex}>
                          <button
                            type="button"
                            className={`${styles.option} ${stateClass}`}
                            disabled={quizSubmitted}
                            onClick={() =>
                              setQuizAnswers((prev) => ({ ...prev, [problem.id]: oIndex }))
                            }
                          >
                            {String.fromCharCode(65 + oIndex)}. {option.text}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                  {quizSubmitted && problem.analysis && (
                    <div className={styles.analysis}>解析：{problem.analysis}</div>
                  )}
                </div>
              )
            })}
            {!quizSubmitted ? (
              <button
                type="button"
                className={styles.primaryButton}
                disabled={
                  submitAnswer.isPending ||
                  article.problems.some((p) => quizAnswers[p.id] === undefined)
                }
                onClick={() => {
                  const answers = article.problems.map((p) => ({
                    id: p.id,
                    answer: quizAnswers[p.id] ?? -1,
                  }))
                  submitAnswer.mutate(answers, {
                    onSuccess: () => setQuizSubmitted(true),
                    onError: () => reader.showToast('提交失败，请重试'),
                  })
                }}
              >
                {submitAnswer.isPending ? '提交中…' : '提交答案'}
              </button>
            ) : (
              <button type="button" className={styles.primaryButton} onClick={handleCloseSheet}>
                完成
              </button>
            )}
          </div>
        ) : (
          <div className={styles.sheetHint}>本文暂无题目</div>
        )}
      </BottomSheet>

      <Toast message={toastMessage} />
    </div>
  )
}
