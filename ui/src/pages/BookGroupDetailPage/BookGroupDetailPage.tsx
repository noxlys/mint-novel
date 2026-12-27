import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import BookCover from '../../components/BookCover/BookCover'
import Empty from '../../components/Empty/Empty'
import ErrorView from '../../components/ErrorView/ErrorView'
import NavBar from '../../components/NavBar/NavBar'
import Skeleton from '../../components/Skeleton/Skeleton'
import Toast from '../../components/Toast/Toast'
import styles from './BookGroupDetailPage.module.css'
import { useBookGroupDetailPage } from './useBookGroupDetailPage'

export default function BookGroupDetailPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const packageId = Number(params.get('packageId') || 0)
  const { packageQuery, addPackage, toastMessage } = useBookGroupDetailPage(packageId)
  const pkg = packageQuery.data ?? null

  return (
    <div className={styles.page}>
      <NavBar title="书单详情" />

      {packageQuery.isLoading && <Skeleton rows={4} />}
      {packageQuery.isError && <ErrorView onRetry={() => void packageQuery.refetch()} />}
      {packageQuery.isSuccess && !pkg && (
        <Empty
          description="书单不存在或已下架"
          action={
            <Link to="/book-mall" className={styles.primaryButton}>
              去书城看看
            </Link>
          }
        />
      )}

      {pkg && (
        <>
          <section className={styles.header}>
            <h1 className={styles.title}>{pkg.nameCn || pkg.name}</h1>
            {pkg.intro && <p className={styles.intro}>{pkg.intro}</p>}
            <div className={styles.headerFooter}>
              <span className={styles.count}>{pkg.books.length} 本</span>
              <button
                type="button"
                className={styles.outlineButton}
                disabled={addPackage.isPending}
                onClick={() => addPackage.mutate()}
              >
                {addPackage.isPending ? '处理中…' : '收藏书单'}
              </button>
            </div>
          </section>

          {pkg.books.length === 0 ? (
            <Empty description="书单暂时没有书籍" />
          ) : (
            <ul className={styles.bookList}>
              {pkg.books.map((book) => (
                <li key={book.bookId}>
                  <button
                    type="button"
                    className={styles.bookItem}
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
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <Toast message={toastMessage} />
    </div>
  )
}
