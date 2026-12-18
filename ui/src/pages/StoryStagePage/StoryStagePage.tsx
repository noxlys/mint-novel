import { useParams, useSearchParams } from 'react-router-dom'
import { assetUrl } from '../../api/client'
import type { ArticleParagraph } from '../../api/reader'
import Empty from '../../components/Empty/Empty'
import ErrorView from '../../components/ErrorView/ErrorView'
import Skeleton from '../../components/Skeleton/Skeleton'
import Toast from '../../components/Toast/Toast'
import styles from './StoryStagePage.module.css'
import { useStoryStagePage } from './useStoryStagePage'

export default function StoryStagePage() {
  const { articleId: articleIdParam } = useParams()
  const [params] = useSearchParams()
  const articleId = Number(articleIdParam || 0)
  const bookIdParam = Number(params.get('bookId') || 0)
  const pageIdParam = params.get('pageId') ? Number(params.get('pageId')) : null
  return (
    <StoryStageView
      key={`${articleId}-${pageIdParam ?? ''}`}
      articleId={articleId}
      bookIdParam={bookIdParam}
      pageIdParam={pageIdParam}
    />
  )
}

interface ParagraphsProps {
  paragraphs: ArticleParagraph[]
  translated: Set<number>
  onToggle: (sentenceId: number) => void
}

function StoryParagraphs({ paragraphs, translated, onToggle }: ParagraphsProps) {
  return (
    <div className={styles.paragraphs}>
      {paragraphs.map((paragraph) => (
        <p key={paragraph.id} className={styles.paragraph}>
          {paragraph.sentences.map((sentence) => {
            const show = translated.has(sentence.id)
            return (
              <span key={sentence.id} className={styles.sentence}>
                {sentence.words.length > 0
                  ? sentence.words.map((word) =>
                      word.type === 0 ? (
                        <span
                          key={word.id}
                          className={word.exams.length > 0 ? styles.keyWord : undefined}
                        >
                          {word.text}
                        </span>
                      ) : (
                        <span key={word.id}>{word.text}</span>
                      ),
                    )
                  : sentence.text}
                <button
                  type="button"
                  className={styles.translateButton}
                  aria-label="显示译文"
                  aria-pressed={show}
                  onClick={() => onToggle(sentence.id)}
                >
                  译
                </button>
                {show && sentence.translate && (
                  <span className={styles.translation}>{sentence.translate}</span>
                )}
              </span>
            )
          })}
        </p>
      ))}
    </div>
  )
}

function StoryStageView({
  articleId,
  bookIdParam,
  pageIdParam,
}: {
  articleId: number
  bookIdParam: number
  pageIdParam: number | null
}) {
  const {
    articleQuery,
    summaryQuery,
    article,
    initializing,
    currentItem,
    currentDialogue,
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
  } = useStoryStagePage(articleId, bookIdParam, pageIdParam)

  const summary = summaryQuery.data

  if (articleQuery.isLoading || initializing) {
    return (
      <div className={`${styles.page} ${styles.loadingPage}`}>
        <Skeleton rows={4} />
      </div>
    )
  }
  if (articleQuery.isError) {
    return (
      <div className={`${styles.page} ${styles.loadingPage}`}>
        <ErrorView message="故事加载失败" onRetry={() => void articleQuery.refetch()} />
      </div>
    )
  }
  if (!article) {
    return (
      <div className={`${styles.page} ${styles.loadingPage}`}>
        <Empty description="故事不存在或已下架" />
      </div>
    )
  }

  /* 总结 */
  if (showSummary) {
    return (
      <div className={`${styles.page} ${styles.summaryPage}`}>
        <header className={styles.topBarLight}>
          <button type="button" className={styles.backButtonDark} aria-label="返回" onClick={goCatalogue}>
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
          <span className={styles.summaryHeaderTitle}>阅读总结</span>
          <span className={styles.headerSpacer} />
        </header>

        <div className={styles.summaryBody}>
          <h1 className={styles.summaryTitle}>{article.titleCn || article.title}</h1>
          {summaryQuery.isLoading && <p className={styles.summaryHint}>加载总结中…</p>}
          {summaryQuery.isError && (
            <div className={styles.summaryHint}>
              总结加载失败
              <button
                type="button"
                className={styles.linkButton}
                onClick={() => void summaryQuery.refetch()}
              >
                重试
              </button>
            </div>
          )}
          {summary && (
            <>
              <div className={styles.statGrid}>
                <div className={styles.statItem}>
                  <span className={styles.statValue}>{summary.wordCount}</span>
                  <span className={styles.statLabel}>阅读词数</span>
                </div>
                <div className={styles.statItem}>
                  <span className={styles.statValue}>{summary.lineCount}</span>
                  <span className={styles.statLabel}>句子数</span>
                </div>
                <div className={styles.statItem}>
                  <span className={styles.statValue}>{summary.starWordCount}</span>
                  <span className={styles.statLabel}>生词数</span>
                </div>
              </div>

              {summary.queryWordList.length > 0 && (
                <section className={styles.wordSection}>
                  <h2 className={styles.sectionTitle}>本文查过的词</h2>
                  <ul className={styles.wordList}>
                    {summary.queryWordList.map((word) => (
                      <li key={word.word} className={styles.wordItem}>
                        <div className={styles.wordHead}>
                          <span className={styles.wordText}>{word.word}</span>
                          {word.phonetic && (
                            <span className={styles.wordPhonetic}>{word.phonetic}</span>
                          )}
                          {word.exams.map((exam) => (
                            <span key={exam} className={styles.examTag}>
                              {exam}
                            </span>
                          ))}
                        </div>
                        <div className={styles.wordMeans}>
                          {word.means
                            .map((m) => `${m.type}${m.mean}`)
                            .filter(Boolean)
                            .join('；')}
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}

          <div className={styles.summaryActions}>
            <button
              type="button"
              className={styles.secondaryButton}
              disabled={replay.isPending}
              onClick={() => replay.mutate()}
            >
              {replay.isPending ? '重玩中…' : '重玩本章'}
            </button>
            <button type="button" className={styles.primaryButton} onClick={goCatalogue}>
              返回目录
            </button>
          </div>
        </div>
        <Toast message={toastMessage} />
      </div>
    )
  }

  /* 结局 */
  if (currentItem?.kind === 'ending') {
    const ending = currentItem.ending
    return (
      <div className={`${styles.page} ${styles.endingPage}`}>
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
        </header>
        <div className={styles.endingBody}>
          <div className={styles.endingGhost} aria-hidden="true">
            UNLOCKED
          </div>
          <div className={styles.endingYour}>你的结局</div>
          <div className={styles.endingSmall}>The ending</div>
          <h1 className={styles.endingTitle}>{ending.titleCn || article.titleCn}</h1>
          <div className={styles.endingDivider} />
          <p className={styles.endingContent}>{ending.contentCn}</p>
        </div>
        <div className={styles.endingActions}>
          <button
            type="button"
            className={styles.endingShareButton}
            onClick={() => showToast('分享功能暂未开放')}
          >
            分享结局
          </button>
          <button
            type="button"
            className={styles.endingContinueButton}
            onClick={handleContinueAfterEnding}
          >
            继续
          </button>
        </div>
        <Toast message={toastMessage} />
      </div>
    )
  }

  /* 正文 */
  const bgImage = currentDialogue?.bgImg || (currentItem && 'bgImg' in currentItem ? currentItem.bgImg : '')
  const bgUrl = bgImage ? assetUrl(bgImage) : ''

  return (
    <div className={styles.page}>
      {bgUrl ? (
        <img className={styles.bgImage} src={bgUrl} alt="" />
      ) : (
        <div className={styles.bgFallback} aria-hidden="true" />
      )}
      <div className={styles.bgMask} aria-hidden="true" />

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
        <span className={styles.chapterName}>{article.bookNameCn || article.titleCn}</span>
        <span className={styles.headerSpacer} />
      </header>

      <div className={styles.stageBody}>
        {!currentItem && (
          <button type="button" className={styles.primaryButton} onClick={advanceItemOrPage}>
            继续
          </button>
        )}

        {currentDialogue && (
          <section className={styles.panel}>
            <div className={styles.nameRibbon}>{currentDialogue.npcName}</div>
            <StoryParagraphs
              paragraphs={currentDialogue.paragraphs}
              translated={translatedSentences}
              onToggle={toggleTranslation}
            />
          </section>
        )}

        {currentItem?.kind === 'aside' && (
          <section className={styles.panel}>
            <div className={`${styles.nameRibbon} ${styles.narrationRibbon}`}>旁白</div>
            <StoryParagraphs
              paragraphs={currentItem.paragraphs}
              translated={translatedSentences}
              onToggle={toggleTranslation}
            />
          </section>
        )}

        {currentItem?.kind === 'choice' && (
          <section className={styles.panel}>
            <div className={`${styles.nameRibbon} ${styles.choiceRibbon}`}>选择</div>
            {currentItem.stem.length > 0 && (
              <StoryParagraphs
                paragraphs={currentItem.stem}
                translated={translatedSentences}
                onToggle={toggleTranslation}
              />
            )}
            <ul className={styles.optionList}>
              {currentItem.options.map((option) => (
                <li key={option.id}>
                  <button
                    type="button"
                    className={styles.optionButton}
                    onClick={() => handleChooseOption(option)}
                  >
                    {option.label}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {(currentDialogue || currentItem?.kind === 'aside') && (
        <button
          type="button"
          className={styles.advanceButton}
          aria-label="继续"
          onClick={handleAdvance}
        >
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M4 12l15-7-4.5 7L19 19 4 12z"
              fill="currentColor"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      )}

      <Toast message={toastMessage} />
    </div>
  )
}
