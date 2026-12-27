import ErrorView from '../../components/ErrorView/ErrorView'
import NavBar from '../../components/NavBar/NavBar'
import Skeleton from '../../components/Skeleton/Skeleton'
import styles from './MyFilePage.module.css'
import { useMyFilePage } from './useMyFilePage'

export default function MyFilePage() {
  const { statQuery, weekQuery, userQuery } = useMyFilePage()
  const stat = statQuery.data
  const week = weekQuery.data
  const user = userQuery.data

  const days = week?.readDaysInfos ?? []
  const maxMinutes = Math.max(1, ...days.map((d) => d.readMinutes))

  return (
    <div className={styles.page}>
      <NavBar title="我的档案" />

      {statQuery.isLoading && <Skeleton rows={4} />}
      {statQuery.isError && <ErrorView onRetry={() => void statQuery.refetch()} />}

      {statQuery.isSuccess && stat && (
        <div className={styles.body}>
          <section className={styles.hero}>
            <div className={styles.levelLabel}>当前阅读水平</div>
            <div className={styles.levelValue}>{user?.level || '—'}</div>
            <div className={styles.heroMeta}>
              <span>连续打卡 {stat.maxContinuousDays} 天</span>
              <span>信用分 {stat.userCredit}</span>
            </div>
          </section>

          <section className={styles.card}>
            <h2 className={styles.cardTitle}>本周阅读</h2>
            <div className={styles.statGrid}>
              <div className={styles.statItem}>
                <span className={styles.statValue}>{stat.weekReadMinutes}</span>
                <span className={styles.statLabel}>分钟</span>
              </div>
              <div className={styles.statItem}>
                <span className={styles.statValue}>{stat.weekReadWordCount}</span>
                <span className={styles.statLabel}>词数</span>
              </div>
              <div className={styles.statItem}>
                <span className={styles.statValue}>{stat.weekReadDays}</span>
                <span className={styles.statLabel}>阅读天数</span>
              </div>
            </div>

            {weekQuery.isLoading && <div className={styles.hint}>加载本周明细…</div>}
            {weekQuery.isError && (
              <div className={styles.hint}>
                本周明细加载失败
                <button
                  type="button"
                  className={styles.linkButton}
                  onClick={() => void weekQuery.refetch()}
                >
                  重试
                </button>
              </div>
            )}
            {days.length > 0 && (
              <div className={styles.barChart}>
                {days.map((day) => {
                  const height = day.readMinutes > 0
                    ? Math.max(6, Math.round((day.readMinutes / maxMinutes) * 80))
                    : 3
                  return (
                    <div key={day.date} className={styles.barColumn}>
                      <span className={styles.barValue}>
                        {day.readMinutes > 0 ? day.readMinutes : ''}
                      </span>
                      <div className={styles.barTrack}>
                        <div
                          className={`${styles.barFill}${day.isDaka ? ` ${styles.barFillDaka}` : ''}`}
                          style={{ height: `${height}px` }}
                        />
                      </div>
                      <span className={styles.barLabel}>{day.date.slice(5)}</span>
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          <section className={styles.card}>
            <h2 className={styles.cardTitle}>累计数据</h2>
            <div className={styles.list}>
              <div className={styles.row}>
                <span>今日阅读词数</span>
                <span className={styles.rowValue}>{stat.todayReadWordsCount}</span>
              </div>
              <div className={styles.row}>
                <span>累计阅读时长</span>
                <span className={styles.rowValue}>{stat.totalReadMinutes} 分钟</span>
              </div>
              <div className={styles.row}>
                <span>累计阅读词数</span>
                <span className={styles.rowValue}>{stat.totalReadWordCount}</span>
              </div>
              <div className={styles.row}>
                <span>累计阅读天数</span>
                <span className={styles.rowValue}>{stat.totalReadDays} 天</span>
              </div>
              <div className={styles.row}>
                <span>最长连续打卡</span>
                <span className={styles.rowValue}>{stat.maxContinuousDays} 天</span>
              </div>
            </div>
          </section>

          <section className={styles.card}>
            <h2 className={styles.cardTitle}>我的收藏</h2>
            <div className={styles.list}>
              <div className={styles.row}>
                <span>生词数</span>
                <span className={styles.rowValue}>{stat.starWordCount}</span>
              </div>
              <div className={styles.row}>
                <span>笔记数</span>
                <span className={styles.rowValue}>{stat.totalNoteCount}</span>
              </div>
              <div className={styles.row}>
                <span>已完成文章</span>
                <span className={styles.rowValue}>{stat.doneCount}</span>
              </div>
              <div className={styles.row}>
                <span>已读书籍</span>
                <span className={styles.rowValue}>{stat.doneBookCount}</span>
              </div>
              <div className={styles.row}>
                <span>收藏文章</span>
                <span className={styles.rowValue}>{stat.favorArticleCount}</span>
              </div>
              <div className={styles.row}>
                <span>收藏书单</span>
                <span className={styles.rowValue}>{stat.favorBookPackageCount}</span>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
