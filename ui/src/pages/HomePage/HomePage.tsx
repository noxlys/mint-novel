import { Link, useNavigate } from 'react-router-dom'
import { assetUrl } from '../../api/client'
import Empty from '../../components/Empty/Empty'
import ErrorView from '../../components/ErrorView/ErrorView'
import Skeleton from '../../components/Skeleton/Skeleton'
import styles from './HomePage.module.css'
import { useHomePage } from './useHomePage'

export default function HomePage() {
  const navigate = useNavigate()
  const { commendQuery, hotQuery, quoteQuery, freeBookQuery, switchLevel } = useHomePage()

  const commend = commendQuery.data
  const hotBooks = hotQuery.data ?? []
  const quote = quoteQuery.data
  const freeBook = freeBookQuery.data
  const today = commend?.todayArticle?.[0]

  function handleSwitchLevel() {
    if (!commend) return
    const levels = commend.mintDailyLevels
    const idx = levels.findIndex((l) => l.readLevel === commend.curMintDailyLevel)
    const next = levels[(idx + 1) % levels.length]
    if (next) switchLevel.mutate(next.readLevel)
  }

  return (
    <div className={styles.page}>
      <div className={styles.tabs}>
        <button
          type="button"
          className={`${styles.tab} ${styles.tabActive}`}
          onClick={() => navigate('/free-read/recommend', { replace: true })}
        >
          推荐
        </button>
        <button
          type="button"
          className={styles.tab}
          onClick={() => navigate('/free-read/interactive-fiction', { replace: true })}
        >
          互动小说
        </button>
      </div>

      <div className={styles.quickRow}>
        <Link to="/search" className={styles.searchEntry}>
          搜索书籍 / 文章
        </Link>
        <Link to="/book-mall" className={styles.mallEntry}>
          书城
        </Link>
      </div>

      <div className={styles.sections}>
        {commendQuery.isLoading && <Skeleton rows={4} />}
        {commendQuery.isError && (
          <ErrorView onRetry={() => void commendQuery.refetch()} />
        )}

        {commendQuery.isSuccess && (
          <section className={styles.mintCard}>
            <div className={styles.mintHeader}>
              <div>
                <span className={styles.mintTitle}>MintDaily</span>
                <span className={styles.mintSub}>科学分级</span>
              </div>
              <button
                type="button"
                className={styles.levelButton}
                onClick={handleSwitchLevel}
                disabled={switchLevel.isPending}
              >
                当前等级 | {commend?.curMintDailyLevel || '—'} ⇄
              </button>
            </div>

            {today ? (
              <Link
                to={`/reading-article?articleId=${today.articleId}&bookId=${today.bookId}`}
                className={styles.mintBody}
              >
                <div className={styles.mintCover}>
                  {today.coverImg ? (
                    <img src={assetUrl(today.coverImg)} alt="" />
                  ) : (
                    <span>MINT NOVEL</span>
                  )}
                </div>
                <h2 className={styles.mintArticleTitle}>{today.titleCn || today.title}</h2>
                <p className={styles.mintArticleSub}>{today.title}</p>
                <div className={styles.tagRow}>
                  <span className={styles.tag}>{today.wordsCount} 词</span>
                  {today.gradeShowName && <span className={styles.tag}>{today.gradeShowName}</span>}
                  {today.tags.slice(0, 3).map((tag) => (
                    <span key={tag} className={styles.tag}>
                      {tag}
                    </span>
                  ))}
                </div>
              </Link>
            ) : (
              <Empty description="今日暂未推荐文章" />
            )}

            <div className={styles.mintActions}>
              <Link to="/daily-article" className={styles.textLink}>
                查看往期 ≡
              </Link>
              {today ? (
                <Link
                  to={`/reading-article?articleId=${today.articleId}&bookId=${today.bookId}`}
                  className={styles.readButton}
                >
                  开始阅读
                </Link>
              ) : (
                <span className={styles.readButtonDisabled}>开始阅读</span>
              )}
            </div>
          </section>
        )}

        <Link to="/words-book" className={styles.wordbookEntry}>
          <span className={styles.wordbookIcon}>A</span>
          <span>单词本</span>
        </Link>

        <section>
          <h3 className={styles.sectionTitle}>热门榜单</h3>
          {hotQuery.isLoading && <Skeleton rows={2} />}
          {hotQuery.isError && <ErrorView onRetry={() => void hotQuery.refetch()} />}
          {hotQuery.isSuccess && hotBooks.length === 0 && <Empty description="暂无榜单内容" />}
          {hotQuery.isSuccess && hotBooks.length > 0 && (
            <div className={styles.hotList}>
              {hotBooks.map((book, index) => (
                <Link
                  key={book.bookId}
                  to={`/book-detail?bookId=${book.bookId}`}
                  className={styles.hotCard}
                >
                  <div className={styles.hotRankWrap}>
                    <span className={styles.hotRank}>{index + 1}</span>
                    {book.coverImg ? (
                      <img
                        className={styles.hotCover}
                        src={assetUrl(book.coverImg)}
                        alt={book.titleCn}
                        loading="lazy"
                      />
                    ) : (
                      <div className={`${styles.hotCover} ${styles.hotCoverFallback}`} />
                    )}
                  </div>
                  <div className={styles.hotInfo}>
                    <div className={styles.hotTitle}>{book.titleCn || book.title}</div>
                    <div className={styles.hotMeta}>
                      {book.gradeShowName && <span>{book.gradeShowName}</span>}
                      {book.chapterCount ? <span>{book.chapterCount} 章</span> : null}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        {freeBook && (
          <section className={styles.freeCard} style={{ background: freeBook.backgroundColor }}>
            <div className={styles.freeLabel}>{freeBook.editorNote || '今日限免'}</div>
            <div className={styles.freeContent}>
              <div>
                <h3 className={styles.freeTitle}>{freeBook.title}</h3>
                <p className={styles.freeIntro}>{freeBook.bookIntro}</p>
              </div>
              <Link to={`/book-detail?bookId=${freeBook.bookId}`} className={styles.readButton}>
                查看书籍
              </Link>
            </div>
          </section>
        )}

        {quote && (
          <section className={styles.quoteCard}>
            <div className={styles.quoteLabel}>{quote.editorNote || '每日金句'}</div>
            <p className={styles.quoteText}>{quote.sentence}</p>
            <p className={styles.quoteTranslate}>{quote.translate}</p>
            <div className={styles.quoteFrom}>
              —— {quote.titleCn} · {quote.author}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
