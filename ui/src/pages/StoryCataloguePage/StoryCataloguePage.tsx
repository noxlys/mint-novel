import { useNavigate, useParams } from 'react-router-dom'
import { assetUrl } from '../../api/client'
import BottomSheet from '../../components/BottomSheet/BottomSheet'
import Empty from '../../components/Empty/Empty'
import ErrorView from '../../components/ErrorView/ErrorView'
import Skeleton from '../../components/Skeleton/Skeleton'
import Toast from '../../components/Toast/Toast'
import styles from './StoryCataloguePage.module.css'
import { useStoryCataloguePage } from './useStoryCataloguePage'

export default function StoryCataloguePage() {
  const { bookId: bookIdParam = '' } = useParams()
  const id = Number(bookIdParam)
  const bookId = /^\d+$/.test(bookIdParam) && Number.isSafeInteger(id) ? id : 0
  const navigate = useNavigate()

  const {
    bookQuery,
    versionsQuery,
    pathQuery,
    runStateQuery,
    endingsQuery,
    chapters,
    chapterIndex,
    chapter,
    completed,
    resumePageId,
    serverResumePageId,
    showVersions,
    setShowVersions,
    showEndings,
    setShowEndings,
    switchVersion,
    selectChapter,
    toastMessage,
  } = useStoryCataloguePage(bookId)

  const book = bookQuery.data
  const versions = versionsQuery.data?.versions ?? []
  const activeVersion =
    versions.find((v) => v.versionId === versionsQuery.data?.activeVersionId) ?? versions[0]
  const endings = endingsQuery.data?.endings ?? []

  function handleBack() {
    if (window.history.length > 1) navigate(-1)
    else navigate('/free-read/interactive-fiction', { replace: true })
  }

  function handleEnter() {
    if (!chapter) return
    const query = serverResumePageId ? `?pageId=${serverResumePageId}` : ''
    navigate(`/interactive-fiction/stage/${chapter.chapterId}${query}`)
  }

  const loading = bookQuery.isLoading || versionsQuery.isLoading
  const missing = bookId === 0 || (bookQuery.isSuccess && !book)

  return (
    <div className={styles.page}>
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
        <div className={styles.topActions}>
          <button
            type="button"
            className={styles.versionButton}
            onClick={() => setShowVersions(true)}
          >
            {activeVersion?.name ?? '默认版本'}
          </button>
          <button
            type="button"
            className={styles.iconButton}
            aria-label="结局"
            onClick={() => setShowEndings(true)}
          >
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path
                d="M4 5.5A2.5 2.5 0 0 1 6.5 3h7A2.5 2.5 0 0 1 16 5.5v11l-6-3-6 3v-11z"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      </header>

      {loading && <Skeleton rows={3} />}
      {(bookQuery.isError || versionsQuery.isError) && (
        <ErrorView
          message="加载失败"
          onRetry={() => {
            void bookQuery.refetch()
            void versionsQuery.refetch()
          }}
        />
      )}
      {missing && <Empty description="互动小说不存在" />}

      {book && chapter && (
        <div className={styles.body}>
          <div className={styles.cardWrap}>
            <article className={styles.card} key={chapter.chapterId}>
              <div className={styles.cover}>
                {book.coverImg ? (
                  <img src={assetUrl(book.coverImg)} alt={book.nameCn} />
                ) : (
                  <span className={styles.coverFallback}>{book.nameCn}</span>
                )}
              </div>
              <div className={styles.chapterInfo}>
                <div className={styles.chapterEn}>Chapter {chapter.chapterNum}</div>
                <div className={styles.chapterCn}>{chapter.chapterTitleCn || chapter.chapterTitle}</div>
                {completed && <div className={styles.completedStamp}>已完成</div>}
              </div>
              <button type="button" className={styles.enterButton} onClick={handleEnter}>
                {resumePageId ? '继续故事' : '进入故事'}
              </button>
            </article>
          </div>

          <div className={styles.bookMeta}>
            <h1 className={styles.bookTitle}>{book.nameCn || book.name}</h1>
            <p className={styles.bookSubTitle}>{book.name}</p>
            {book.intro && <p className={styles.bookIntro}>{book.intro}</p>}
          </div>

          {chapters.length > 1 && (
            <div className={styles.pager}>
              <button
                type="button"
                className={styles.pagerButton}
                disabled={chapterIndex <= 0}
                aria-label="上一章"
                onClick={() => selectChapter(chapterIndex - 1)}
              >
                ‹
              </button>
              <div className={styles.pagerBar}>
                {chapters.map((c, i) => (
                  <button
                    key={c.chapterId}
                    type="button"
                    className={`${styles.pagerDot}${i === chapterIndex ? ` ${styles.pagerDotActive}` : ''}`}
                    aria-label={`第 ${i + 1} 章`}
                    onClick={() => selectChapter(i)}
                  />
                ))}
              </div>
              <button
                type="button"
                className={styles.pagerButton}
                disabled={chapterIndex >= chapters.length - 1}
                aria-label="下一章"
                onClick={() => selectChapter(chapterIndex + 1)}
              >
                ›
              </button>
            </div>
          )}
          <div className={styles.progressText}>
            {chapterIndex + 1} / {chapters.length}
          </div>

          {pathQuery.isError && (
            <p className={styles.inlineHint}>进度加载失败，仍可从开头进入故事</p>
          )}
          {runStateQuery.isError && null}
        </div>
      )}

      <BottomSheet open={showVersions} onClose={() => setShowVersions(false)} title="选择版本">
        {versions.length === 0 && <div className={styles.sheetHint}>暂无版本信息</div>}
        <ul className={styles.versionList}>
          {versions.map((version) => {
            const active = version.versionId === versionsQuery.data?.activeVersionId
            return (
              <li key={version.versionId}>
                <button
                  type="button"
                  className={`${styles.versionItem}${active ? ` ${styles.versionItemActive}` : ''}`}
                  disabled={switchVersion.isPending}
                  onClick={() => {
                    if (active) {
                      setShowVersions(false)
                      return
                    }
                    switchVersion.mutate(version.versionId)
                  }}
                >
                  <span>{version.name}</span>
                  {active && <span className={styles.versionCheck}>当前</span>}
                </button>
              </li>
            )
          })}
        </ul>
      </BottomSheet>

      <BottomSheet open={showEndings} onClose={() => setShowEndings(false)} title="结局收集">
        {endings.length === 0 ? (
          <div className={styles.sheetHint}>
            {endingsQuery.isLoading ? '加载中…' : '还没有解锁的结局'}
          </div>
        ) : (
          <ul className={styles.endingList}>
            {endings.map((ending) => (
              <li key={ending.storyEndKey} className={styles.endingItem}>
                <div className={styles.endingTitle}>{ending.titleCn || '未命名结局'}</div>
                {ending.contentCn && <div className={styles.endingContent}>{ending.contentCn}</div>}
              </li>
            ))}
          </ul>
        )}
        {endingsQuery.data && endingsQuery.data.outcomesTotalNumber > 0 && (
          <div className={styles.sheetHint}>
            已解锁 {endings.length} / {endingsQuery.data.outcomesTotalNumber}
          </div>
        )}
      </BottomSheet>

      <Toast message={toastMessage} />
    </div>
  )
}
