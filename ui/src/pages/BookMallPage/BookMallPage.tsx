import { Link, useNavigate } from 'react-router-dom'
import BookCover from '../../components/BookCover/BookCover'
import Empty from '../../components/Empty/Empty'
import ErrorView from '../../components/ErrorView/ErrorView'
import NavBar from '../../components/NavBar/NavBar'
import Skeleton from '../../components/Skeleton/Skeleton'
import styles from './BookMallPage.module.css'
import { useBookMallPage } from './useBookMallPage'

export default function BookMallPage() {
  const navigate = useNavigate()
  const {
    booksQuery,
    tagsQuery,
    packagesQuery,
    selectedTag,
    selectTag,
    tags,
    packages,
    filteredBooks,
  } = useBookMallPage()

  return (
    <div className={styles.page}>
      <NavBar title="书城" />

      <section className={styles.filters}>
        {tagsQuery.isLoading && <div className={styles.filterHint}>加载分类…</div>}
        {tagsQuery.isError && (
          <div className={styles.filterHint}>
            分类加载失败
            <button type="button" className={styles.linkButton} onClick={() => void tagsQuery.refetch()}>
              重试
            </button>
          </div>
        )}
        {tagsQuery.isSuccess && (
          <div className={styles.chips}>
            <button
              type="button"
              className={`${styles.chip}${!selectedTag ? ` ${styles.chipActive}` : ''}`}
              onClick={() => selectTag('')}
            >
              全部
            </button>
            {tags.map((tag) => (
              <button
                key={tag.id || tag.name}
                type="button"
                className={`${styles.chip}${selectedTag === tag.name ? ` ${styles.chipActive}` : ''}`}
                onClick={() => selectTag(tag.name)}
              >
                {tag.name}
              </button>
            ))}
          </div>
        )}
      </section>

      <div className={styles.body}>
        {packagesQuery.isError && (
          <div className={styles.filterHint} role="alert">
            书单加载失败
            <button type="button" className={styles.linkButton} onClick={() => void packagesQuery.refetch()}>
              重试
            </button>
          </div>
        )}
        {packages.length > 0 && (
          <section className={styles.section}>
            <h2 className={styles.sectionTitle}>精选书单</h2>
            <div className={styles.packageList}>
              {packages.map((pkg) => (
                <Link
                  key={pkg.packageId}
                  to={`/book-group-detail?packageId=${pkg.packageId}`}
                  className={styles.packageCard}
                >
                  <div className={styles.packageTitle}>{pkg.nameCn || pkg.name}</div>
                  <div className={styles.packageMeta}>{pkg.bookCount} 本</div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {booksQuery.isLoading && <Skeleton rows={5} />}
        {booksQuery.isError && <ErrorView onRetry={() => void booksQuery.refetch()} />}
        {booksQuery.isSuccess && filteredBooks.length === 0 && (
          <Empty description={selectedTag ? '该分类下暂无书籍' : '书城暂无书籍'} />
        )}
        {booksQuery.isSuccess && filteredBooks.length > 0 && (
          <ul className={styles.grid}>
            {filteredBooks.map((book) => (
              <li key={book.bookId}>
                <button
                  type="button"
                  className={styles.bookCard}
                  onClick={() => navigate(`/book-detail?bookId=${book.bookId}`)}
                >
                  <BookCover src={book.coverImg} title={book.titleCn} />
                  <div className={styles.bookInfo}>
                    <div className={styles.bookTitle}>{book.titleCn || book.title}</div>
                    <div className={styles.bookSub}>{book.title}</div>
                    <div className={styles.bookMeta}>
                      {book.author}
                      {book.gradeShowName ? ` · ${book.gradeShowName}` : ''}
                    </div>
                    {book.tags && book.tags.length > 0 && (
                      <div className={styles.bookTags}>
                        {book.tags.slice(0, 3).map((tag) => (
                          <span key={tag} className={styles.tag}>
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
