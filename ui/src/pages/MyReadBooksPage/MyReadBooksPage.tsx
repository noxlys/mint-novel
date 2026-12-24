import { Link } from 'react-router-dom'
import { assetUrl } from '../../api/client'
import BookCover from '../../components/BookCover/BookCover'
import Empty from '../../components/Empty/Empty'
import ErrorView from '../../components/ErrorView/ErrorView'
import NavBar from '../../components/NavBar/NavBar'
import Skeleton from '../../components/Skeleton/Skeleton'
import styles from './MyReadBooksPage.module.css'
import { useMyReadBooksPage } from './useMyReadBooksPage'

export default function MyReadBooksPage() {
  const { tab, setTab, booksQuery, articlesQuery } = useMyReadBooksPage()
  const books = booksQuery.data?.pageItems ?? []
  const articles = articlesQuery.data?.pageItems ?? []

  return (
    <div className={styles.page}>
      <NavBar title="已读" />

      <div className={styles.tabs} role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'books'}
          className={`${styles.tab}${tab === 'books' ? ` ${styles.tabActive}` : ''}`}
          onClick={() => setTab('books')}
        >
          已读书籍
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'articles'}
          className={`${styles.tab}${tab === 'articles' ? ` ${styles.tabActive}` : ''}`}
          onClick={() => setTab('articles')}
        >
          已完成文章
        </button>
      </div>

      {tab === 'books' && (
        <div className={styles.body}>
          {booksQuery.isLoading && <Skeleton rows={3} />}
          {booksQuery.isError && <ErrorView onRetry={() => void booksQuery.refetch()} />}
          {booksQuery.isSuccess && books.length === 0 && (
            <Empty
              description="还没有读完的书"
              action={
                <Link to="/book-mall" className={styles.primaryButton}>
                  去书城看看
                </Link>
              }
            />
          )}
          {booksQuery.isSuccess && books.length > 0 && (
            <ul className={styles.bookList}>
              {books.map((book) => (
                <li key={book.bookId}>
                  <Link to={`/book-detail?bookId=${book.bookId}`} className={styles.bookItem}>
                    <BookCover src={book.coverImg} title={book.titleCn} />
                    <div className={styles.bookInfo}>
                      <div className={styles.title}>{book.titleCn || book.title}</div>
                      <div className={styles.sub}>{book.title}</div>
                      <div className={styles.meta}>{book.author}</div>
                    </div>
                    <span className={styles.doneBadge}>已读完</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {tab === 'articles' && (
        <div className={styles.body}>
          {articlesQuery.isLoading && <Skeleton rows={3} />}
          {articlesQuery.isError && <ErrorView onRetry={() => void articlesQuery.refetch()} />}
          {articlesQuery.isSuccess && articles.length === 0 && (
            <Empty
              description="还没有完成的文章"
              action={
                <Link to="/free-read/recommend" className={styles.primaryButton}>
                  去阅读
                </Link>
              }
            />
          )}
          {articlesQuery.isSuccess && articles.length > 0 && (
            <ul className={styles.articleList}>
              {articles.map((article) => (
                <li key={article.articleId}>
                  <Link
                    to={`/reading-article?articleId=${article.articleId}&bookId=${article.bookId}`}
                    className={styles.articleItem}
                  >
                    {article.thumbnail || article.coverImg ? (
                      <img
                        className={styles.articleCover}
                        src={assetUrl(article.thumbnail || article.coverImg)}
                        alt={article.titleCn || article.title}
                        loading="lazy"
                      />
                    ) : (
                      <div className={`${styles.articleCover} ${styles.articleCoverFallback}`} />
                    )}
                    <div className={styles.bookInfo}>
                      <div className={styles.title}>{article.titleCn || article.title}</div>
                      <div className={styles.sub}>{article.title}</div>
                      <div className={styles.meta}>
                        {article.wordsCount ? `${article.wordsCount} 词` : ''}
                        {article.onlineTime ? ` · ${article.onlineTime.slice(0, 10)}` : ''}
                      </div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
