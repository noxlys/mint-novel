import { Link } from 'react-router-dom'
import Empty from '../../components/Empty/Empty'
import ErrorView from '../../components/ErrorView/ErrorView'
import NavBar from '../../components/NavBar/NavBar'
import Skeleton from '../../components/Skeleton/Skeleton'
import Toast from '../../components/Toast/Toast'
import styles from './WordbookPage.module.css'
import { useWordbookPage } from './useWordbookPage'

export default function WordbookPage() {
  const {
    wordsQuery,
    selecting,
    selected,
    batchRemove,
    toggleSelecting,
    toggleWord,
    removeSelected,
    toastMessage,
    showToast,
  } = useWordbookPage()

  const data = wordsQuery.data
  const stats = data?.statisticOverall ?? { learned: 0, learning: 0, notLearned: 0 }
  const words = data?.starWordsList ?? []

  return (
    <div className={styles.page}>
      <NavBar title="单词本" />

      {wordsQuery.isLoading && <Skeleton rows={4} />}
      {wordsQuery.isError && <ErrorView onRetry={() => void wordsQuery.refetch()} />}

      {wordsQuery.isSuccess && data && (
        <>
          <section className={styles.hero}>
            <div className={styles.gauge}>
              <svg className={styles.arc} viewBox="0 0 200 112" aria-hidden="true">
                <path
                  d="M 14 102 A 86 86 0 0 1 186 102"
                  fill="none"
                  stroke="rgba(255,255,255,0.88)"
                  strokeWidth="9"
                  strokeLinecap="round"
                />
              </svg>
              <div className={styles.gaugeContent}>
                <div className={styles.gaugeLabel}>收藏单词数</div>
                <div className={styles.gaugeCount}>{data.starWordsCount}</div>
              </div>
            </div>
            <div className={styles.legend}>
              <div className={styles.legendItem}>
                <span className={`${styles.dot} ${styles.dotLearned}`} />
                <span className={styles.legendLabel}>已巩固</span>
                <span className={styles.legendCount}>{stats.learned}</span>
              </div>
              <div className={styles.legendItem}>
                <span className={`${styles.dot} ${styles.dotLearning}`} />
                <span className={styles.legendLabel}>巩固中</span>
                <span className={styles.legendCount}>{stats.learning}</span>
              </div>
              <div className={styles.legendItem}>
                <span className={`${styles.dot} ${styles.dotNew}`} />
                <span className={styles.legendLabel}>未巩固</span>
                <span className={styles.legendCount}>{stats.notLearned}</span>
              </div>
            </div>
          </section>

          <section className={styles.sheet}>
            <div className={styles.sheetHeader}>
              <span className={styles.sheetTab}>单词列表</span>
              {words.length > 0 && (
                <button type="button" className={styles.removeToggle} onClick={toggleSelecting}>
                  {selecting ? '取消' : '移除'}
                </button>
              )}
            </div>

            {words.length === 0 ? (
              <Empty
                description="还没有收藏的单词，去阅读中查词加入吧"
                action={
                  <Link to="/free-read/recommend" className={styles.primaryButton}>
                    去阅读
                  </Link>
                }
              />
            ) : (
              <>
                <ul className={styles.wordList}>
                  {words.map((item) => {
                    const checked = selected.has(item.word)
                    const translation = item.means
                      .map((m) => `${m.type}${m.means}`)
                      .filter(Boolean)
                      .join('；')
                    return (
                      <li key={item.word} className={styles.wordItem}>
                        <button
                          type="button"
                          className={styles.wordMain}
                          onClick={() => {
                            if (selecting) toggleWord(item.word)
                          }}
                          aria-pressed={selecting ? checked : undefined}
                        >
                          {selecting && (
                            <span
                              className={`${styles.checkbox}${checked ? ` ${styles.checkboxChecked}` : ''}`}
                              aria-hidden="true"
                            />
                          )}
                          <span className={styles.wordInfo}>
                            <span className={styles.wordHead}>
                              <span className={styles.word}>{item.word}</span>
                              {item.phonetic && (
                                <span className={styles.phonetic}>{item.phonetic}</span>
                              )}
                            </span>
                            {translation && (
                              <span className={styles.translation}>{translation}</span>
                            )}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
                <p className={styles.listHint}>
                  列表仅展示500词，更多单词请前往【单词巩固】科学复习吧
                </p>
              </>
            )}
          </section>

          {words.length > 0 && (
            <div className={styles.footer}>
              {selecting ? (
                <button
                  type="button"
                  className={styles.primaryButton}
                  disabled={selected.size === 0 || batchRemove.isPending}
                  onClick={removeSelected}
                >
                  {batchRemove.isPending ? '移除中…' : `移除选中 (${selected.size})`}
                </button>
              ) : (
                <button
                  type="button"
                  className={styles.primaryButton}
                  onClick={() => showToast('单词巩固暂未开放，继续阅读收集单词吧')}
                >
                  单词巩固
                </button>
              )}
            </div>
          )}
        </>
      )}

      <Toast message={toastMessage} />
    </div>
  )
}
