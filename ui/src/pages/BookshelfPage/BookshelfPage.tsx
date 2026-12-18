import { useState } from 'react'
import { Link } from 'react-router-dom'
import BookCover from '../../components/BookCover/BookCover'
import Empty from '../../components/Empty/Empty'
import ErrorView from '../../components/ErrorView/ErrorView'
import Skeleton from '../../components/Skeleton/Skeleton'
import styles from './BookshelfPage.module.css'
import { useBookshelfPage } from './useBookshelfPage'

const SHELF_TABS = [
  { key: 'books', label: '书籍' },
  { key: 'story', label: '互动小说' },
  { key: 'articles', label: '文章' },
  { key: 'import', label: '我的导入' },
] as const

type ShelfTab = (typeof SHELF_TABS)[number]['key']

export default function BookshelfPage() {
  const [activeTab, setActiveTab] = useState<ShelfTab>('books')
  const { shelfQuery, removeBook } = useBookshelfPage()
  const shelf = shelfQuery.data

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>书架</h1>

      <nav className={styles.tabs} aria-label="书架分类">
        {SHELF_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            className={`${styles.tab}${activeTab === tab.key ? ` ${styles.tabActive}` : ''}`}
            onClick={() => setActiveTab(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {activeTab === 'books' && (
        <div className={styles.body}>
          {shelfQuery.isLoading && <Skeleton rows={3} />}
          {shelfQuery.isError && <ErrorView onRetry={() => void shelfQuery.refetch()} />}
          {shelfQuery.isSuccess && (!shelf || shelf.pageItems.length === 0) && (
            <Empty
              description="喜欢的书籍、收藏的文章都会放在书架这里哦，查阅更方便"
              action={
                <Link to="/book-mall" className={styles.primaryButton}>
                  去找书
                </Link>
              }
            />
          )}
          {shelfQuery.isSuccess && shelf && shelf.pageItems.length > 0 && (
            <ul className={styles.bookList}>
              {shelf.pageItems.map((book) => (
                <li key={book.bookId} className={styles.bookItem}>
                  <Link to={`/book-detail?bookId=${book.bookId}`} className={styles.bookLink}>
                    <BookCover src={book.coverImg} title={book.titleCn} />
                    <div className={styles.bookInfo}>
                      <div className={styles.bookTitle}>{book.titleCn || book.title}</div>
                      <div className={styles.bookSub}>{book.title}</div>
                      <div className={styles.bookAuthor}>{book.author}</div>
                    </div>
                  </Link>
                  <button
                    type="button"
                    className={styles.removeButton}
                    onClick={() => removeBook.mutate(book.bookId)}
                    disabled={removeBook.isPending}
                  >
                    移出
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {activeTab === 'story' && <Empty description="还没有收藏的互动小说" />}
      {activeTab === 'articles' && <Empty description="还没有收藏的文章" />}
      {activeTab === 'import' && <Empty description="暂无导入内容" />}
    </div>
  )
}
