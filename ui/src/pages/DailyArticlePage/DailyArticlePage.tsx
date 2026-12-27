import { Link } from 'react-router-dom'
import { assetUrl } from '../../api/client'
import Empty from '../../components/Empty/Empty'
import ErrorView from '../../components/ErrorView/ErrorView'
import NavBar from '../../components/NavBar/NavBar'
import Skeleton from '../../components/Skeleton/Skeleton'
import styles from './DailyArticlePage.module.css'
import { useDailyArticlePage } from './useDailyArticlePage'

export default function DailyArticlePage() {
  const { dailyQuery } = useDailyArticlePage()
  const articles = dailyQuery.data?.pageItems ?? []

  return (
    <div className={styles.page}>
      <NavBar title="MintDaily 往期" />

      {dailyQuery.isLoading && <Skeleton rows={5} />}
      {dailyQuery.isError && <ErrorView onRetry={() => void dailyQuery.refetch()} />}
      {dailyQuery.isSuccess && articles.length === 0 && (
        <Empty
          description="还没有往期文章"
          action={
            <Link to="/free-read/recommend" className={styles.primaryButton}>
              返回首页
            </Link>
          }
        />
      )}
      {dailyQuery.isSuccess && articles.length > 0 && (
        <ul className={styles.list}>
          {articles.map((article) => (
            <li key={article.articleId}>
              <Link
                to={`/reading-article?articleId=${article.articleId}&bookId=${article.bookId}`}
                className={styles.card}
              >
                {article.thumbnail || article.coverImg ? (
                  <img
                    className={styles.cover}
                    src={assetUrl(article.thumbnail || article.coverImg)}
                    alt={article.titleCn || article.title}
                    loading="lazy"
                  />
                ) : (
                  <div className={`${styles.cover} ${styles.coverFallback}`} />
                )}
                <div className={styles.info}>
                  <div className={styles.titleRow}>
                    <h2 className={styles.title}>{article.titleCn || article.title}</h2>
                    {article.isReadDone && <span className={styles.doneBadge}>已读</span>}
                  </div>
                  <p className={styles.sub}>{article.title}</p>
                  <p className={styles.meta}>
                    {article.author}
                    {article.gradeShowName ? ` · ${article.gradeShowName}` : ''}
                    {article.wordsCount ? ` · ${article.wordsCount} 词` : ''}
                  </p>
                  <p className={styles.date}>{article.onlineTime.slice(0, 10)}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
