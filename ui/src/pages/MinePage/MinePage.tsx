import { Link } from 'react-router-dom'
import { assetUrl } from '../../api/client'
import ErrorView from '../../components/ErrorView/ErrorView'
import Skeleton from '../../components/Skeleton/Skeleton'
import styles from './MinePage.module.css'
import { useMinePage } from './useMinePage'

const ENTRIES = [
  { to: '/my-file', label: '我的档案', desc: '阅读水平与统计' },
  { to: '/my-notes', label: '我的笔记' },
  { to: '/my-read-books', label: '已读' },
  { to: '/words-book', label: '单词本' },
  { to: '/setting', label: '设置' },
]

export default function MinePage() {
  const { userQuery } = useMinePage()
  const user = userQuery.data

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>我的</h1>

      {userQuery.isLoading && <Skeleton rows={2} />}
      {userQuery.isError && <ErrorView onRetry={() => void userQuery.refetch()} />}
      {userQuery.isSuccess && user && (
        <section className={styles.profile}>
          {user.avatar ? (
            <img className={styles.avatar} src={assetUrl(user.avatar)} alt="" />
          ) : (
            <div className={styles.avatarFallback}>{user.nickname.slice(0, 1)}</div>
          )}
          <div>
            <div className={styles.nickname}>{user.nickname}</div>
            <div className={styles.userId}>ID: {user.id}</div>
          </div>
        </section>
      )}

      <nav className={styles.entries}>
        {ENTRIES.map((entry) => (
          <Link key={entry.to} to={entry.to} className={styles.entry}>
            <span className={styles.entryLabel}>{entry.label}</span>
            <span className={styles.entryRight}>
              {entry.desc && <span className={styles.entryDesc}>{entry.desc}</span>}
              <span className={styles.chevron} aria-hidden="true">
                ›
              </span>
            </span>
          </Link>
        ))}
      </nav>
    </div>
  )
}
