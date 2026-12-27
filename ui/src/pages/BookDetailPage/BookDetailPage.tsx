import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { assetUrl } from '../../api/client'
import Empty from '../../components/Empty/Empty'
import ErrorView from '../../components/ErrorView/ErrorView'
import NavBar from '../../components/NavBar/NavBar'
import Skeleton from '../../components/Skeleton/Skeleton'
import Toast from '../../components/Toast/Toast'
import styles from './BookDetailPage.module.css'
import { useBookDetailPage } from './useBookDetailPage'

export default function BookDetailPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const bookId = Number(params.get('bookId') || 0)
  const { bookQuery, commentsQuery, addShelf, removeShelf, isInBookshelf, toastMessage } =
    useBookDetailPage(bookId)

  const book = bookQuery.data ?? null
  const chapters = (book?.chapters ?? []).filter((c) => c.isOnline)
  const isInteractive = book?.readingMode === 1

  function openChapter(chapterId: number) {
    if (isInteractive) navigate(`/interactive-fiction/catalogue/${bookId}`)
    else navigate(`/reading-article?articleId=${chapterId}&bookId=${bookId}`)
  }

  return (
    <div className={styles.page}>
      <NavBar title="书籍详情" />

      {bookQuery.isLoading && <Skeleton rows={4} />}
      {bookQuery.isError && <ErrorView onRetry={() => void bookQuery.refetch()} />}
      {bookQuery.isSuccess && !book && (
        <Empty
          description="书籍不存在或已下架"
          action={
            <Link to="/book-mall" className={styles.primaryButton}>
              去书城看看
            </Link>
          }
        />
      )}

      {book && (
        <>
          <section className={styles.header}>
            {book.coverImg ? (
              <img className={styles.cover} src={assetUrl(book.coverImg)} alt={book.titleCn} />
            ) : (
              <div className={`${styles.cover} ${styles.coverFallback}`}>
                {book.titleCn.slice(0, 2)}
              </div>
            )}
            <div className={styles.meta}>
              <h1 className={styles.title}>{book.titleCn || book.title}</h1>
              <p className={styles.subTitle}>{book.title}</p>
              <p className={styles.author}>
                {book.author}
                {book.nationality ? ` · ${book.nationality}` : ''}
              </p>
              <div className={styles.tags}>
                {book.gradeShowName && (
                  <span className={`${styles.tag} ${styles.tagPrimary}`}>{book.gradeShowName}</span>
                )}
                {book.tags.map((tag) => (
                  <span key={tag} className={styles.tag}>
                    {tag}
                  </span>
                ))}
              </div>
              <div className={styles.stats}>
                {book.recommendPercent ? <span>推荐值 {book.recommendPercent}%</span> : null}
                {book.doubanScore ? <span>评分 {book.doubanScore}</span> : null}
                <span>{book.chapterCount || chapters.length} 章</span>
              </div>
            </div>
          </section>

          <div className={styles.actions}>
            {chapters[0] && (
              <button
                type="button"
                className={styles.primaryButton}
                onClick={() => openChapter(chapters[0].chapterId)}
              >
                {isInteractive ? '进入互动故事' : '开始阅读'}
              </button>
            )}
            {isInBookshelf ? (
              <button
                type="button"
                className={styles.outlineButton}
                disabled={removeShelf.isPending}
                onClick={() => removeShelf.mutate()}
              >
                {removeShelf.isPending ? '处理中…' : '移出书架'}
              </button>
            ) : (
              <button
                type="button"
                className={styles.outlineButton}
                disabled={addShelf.isPending}
                onClick={() => addShelf.mutate()}
              >
                {addShelf.isPending ? '处理中…' : '加入书架'}
              </button>
            )}
          </div>

          {book.intro && (
            <section className={styles.section}>
              <h2 className={styles.sectionTitle}>简介</h2>
              <p className={styles.intro}>{book.intro}</p>
            </section>
          )}

          {chapters.length > 0 && (
            <section className={styles.section}>
              <h2 className={styles.sectionTitle}>目录</h2>
              <ul className={styles.chapterList}>
                {chapters.map((chapter) => (
                  <li key={chapter.chapterId}>
                    <button
                      type="button"
                      className={styles.chapterItem}
                      onClick={() => openChapter(chapter.chapterId)}
                    >
                      <span className={styles.chapterNum}>{chapter.chapterNum}</span>
                      <span className={styles.chapterInfo}>
                        <span className={styles.chapterTitle}>
                          {chapter.titleCn || chapter.title}
                        </span>
                        {chapter.titleCn && chapter.title && (
                          <span className={styles.chapterSub}>{chapter.title}</span>
                        )}
                      </span>
                      {chapter.wordsCount > 0 && (
                        <span className={styles.chapterWords}>{chapter.wordsCount} 词</span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className={styles.section}>
            <h2 className={styles.sectionTitle}>评论</h2>
            {commentsQuery.isLoading && <div className={styles.hint}>加载评论…</div>}
            {commentsQuery.isError && (
              <div className={styles.hint}>
                评论加载失败
                <button
                  type="button"
                  className={styles.linkButton}
                  onClick={() => void commentsQuery.refetch()}
                >
                  重试
                </button>
              </div>
            )}
            {commentsQuery.isSuccess && (commentsQuery.data ?? []).length === 0 && (
              <div className={styles.hint}>还没有评论</div>
            )}
            <ul className={styles.commentList}>
              {(commentsQuery.data ?? []).map((comment) => (
                <li key={comment.id} className={styles.commentItem}>
                  <div className={styles.commentHead}>
                    <span className={styles.commentUser}>{comment.userName}</span>
                    <span className={styles.commentTime}>{comment.createdAt}</span>
                  </div>
                  <div className={styles.commentContent}>{comment.content}</div>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      <Toast message={toastMessage} />
    </div>
  )
}
