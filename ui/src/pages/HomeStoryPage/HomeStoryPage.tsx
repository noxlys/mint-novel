import { Link, useNavigate } from 'react-router-dom'
import { assetUrl } from '../../api/client'
import Empty from '../../components/Empty/Empty'
import ErrorView from '../../components/ErrorView/ErrorView'
import Skeleton from '../../components/Skeleton/Skeleton'
import styles from './HomeStoryPage.module.css'
import { useHomeStoryPage } from './useHomeStoryPage'

export default function HomeStoryPage() {
  const navigate = useNavigate()
  const { storyQuery } = useHomeStoryPage()
  const data = storyQuery.data

  return (
    <div className={styles.page}>
      <div className={styles.tabs}>
        <button
          type="button"
          className={styles.tab}
          onClick={() => navigate('/free-read/recommend', { replace: true })}
        >
          推荐
        </button>
        <button
          type="button"
          className={`${styles.tab} ${styles.tabActive}`}
          onClick={() => navigate('/free-read/interactive-fiction', { replace: true })}
        >
          互动小说
        </button>
      </div>

      <div className={styles.body}>
        {storyQuery.isLoading && <Skeleton rows={4} />}
        {storyQuery.isError && <ErrorView onRetry={() => void storyQuery.refetch()} />}
        {storyQuery.isSuccess && (!data || data.books.length === 0) && (
          <Empty description="暂无互动小说" />
        )}
        {storyQuery.isSuccess && data && data.books.length > 0 && (
          <ul className={styles.list}>
            {data.books.map((book) => (
              <li key={book.bookId}>
                <Link
                  to={`/interactive-fiction/catalogue/${book.bookId}`}
                  className={styles.card}
                >
                  <img
                    className={styles.cover}
                    src={assetUrl(book.coverImg)}
                    alt={book.titleCn}
                    loading="lazy"
                  />
                  <div className={styles.info}>
                    <div className={styles.titleRow}>
                      <h2 className={styles.title}>{book.titleCn || book.title}</h2>
                      {book.optionTags.slice(0, 1).map((tag) => (
                        <span key={tag} className={styles.badge}>
                          {tag}
                        </span>
                      ))}
                    </div>
                    <p className={styles.subtitle}>{book.title}</p>
                    <p className={styles.intro}>{book.intro}</p>
                    <div className={styles.meta}>
                      {book.recommendPercent ? <span>推荐值 {book.recommendPercent}%</span> : null}
                      {book.gradeShowName && <span>{book.gradeShowName}</span>}
                      {book.isReadOver && <span className={styles.done}>已读完</span>}
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
