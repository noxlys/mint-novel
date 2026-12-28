import { useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import BookCover from '../../components/BookCover/BookCover'
import Empty from '../../components/Empty/Empty'
import ErrorView from '../../components/ErrorView/ErrorView'
import NavBar from '../../components/NavBar/NavBar'
import Skeleton from '../../components/Skeleton/Skeleton'
import styles from './SearchPage.module.css'
import { useSearchPage } from './useSearchPage'

export default function SearchPage() {
  const navigate = useNavigate()
  const { keyword, setKeyword, booksQuery, articlesQuery, results } = useSearchPage()
  const [input, setInput] = useState(keyword)
  const searchInput = useRef<HTMLInputElement>(null)

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setKeyword(input)
    searchInput.current?.blur()
  }

  const loading = booksQuery.isLoading || articlesQuery.isLoading
  const error = booksQuery.isError || articlesQuery.isError
  const hasKeyword = Boolean(keyword)
  const total = results.books.length + results.articles.length

  return (
    <div className={styles.page}>
      <NavBar title="搜索" />

      <form className={styles.searchBar} onSubmit={handleSubmit}>
        <input
          className={styles.input}
          ref={searchInput}
          type="search"
          placeholder="搜索书名、文章或作者"
          value={input}
          onChange={(event) => setInput(event.target.value)}
        />
        <button type="submit" className={styles.searchButton}>
          搜索
        </button>
      </form>

      <div className={styles.body}>
        {!hasKeyword && (
          <Empty description="输入书名、文章名或作者开始搜索" />
        )}
        {hasKeyword && error && (
          <ErrorView
            message={booksQuery.isError
              ? (articlesQuery.isError ? '搜索失败，请重试' : '书籍搜索失败')
              : '文章搜索失败'}
            onRetry={() => {
              if (booksQuery.isError) void booksQuery.refetch()
              if (articlesQuery.isError) void articlesQuery.refetch()
            }}
          />
        )}
        {hasKeyword && !loading && !error && total === 0 && (
          <Empty description={`没有找到与「${keyword}」相关的内容`} />
        )}

        {hasKeyword && results.books.length > 0 && (
          <section className={styles.section}>
            <h2 className={styles.sectionTitle}>书籍 · {results.books.length}</h2>
            <ul className={styles.bookList}>
              {results.books.map((book) => (
                <li key={book.bookId}>
                  <button
                    type="button"
                    className={styles.bookItem}
                    onClick={() => navigate(`/book-detail?bookId=${book.bookId}`)}
                  >
                    <BookCover src={book.coverImg} title={book.titleCn} />
                    <div className={styles.itemInfo}>
                      <div className={styles.itemTitle}>{book.titleCn || book.title}</div>
                      <div className={styles.itemSub}>{book.title}</div>
                      <div className={styles.itemMeta}>{book.author}</div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {hasKeyword && results.articles.length > 0 && (
          <section className={styles.section}>
            <h2 className={styles.sectionTitle}>文章 · {results.articles.length}</h2>
            <ul className={styles.articleList}>
              {results.articles.map((article) => (
                <li key={article.articleId}>
                  <button
                    type="button"
                    className={styles.articleItem}
                    onClick={() =>
                      navigate(
                        `/reading-article?articleId=${article.articleId}&bookId=${article.bookId}`,
                      )
                    }
                  >
                    <div className={styles.itemInfo}>
                      <div className={styles.itemTitle}>{article.titleCn || article.title}</div>
                      <div className={styles.itemSub}>{article.title}</div>
                      <div className={styles.itemMeta}>
                        {article.author}
                        {article.wordsCount ? ` · ${article.wordsCount} 词` : ''}
                      </div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {hasKeyword && loading && <Skeleton rows={3} />}
      </div>
    </div>
  )
}
