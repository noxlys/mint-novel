import { Link } from 'react-router-dom'
import Empty from '../../components/Empty/Empty'
import ErrorView from '../../components/ErrorView/ErrorView'
import NavBar from '../../components/NavBar/NavBar'
import Skeleton from '../../components/Skeleton/Skeleton'
import Toast from '../../components/Toast/Toast'
import styles from './MyNotesPage.module.css'
import { useMyNotesPage } from './useMyNotesPage'

export default function MyNotesPage() {
  const { notesQuery, deleteNote, toastMessage } = useMyNotesPage()
  const notes = notesQuery.data ?? []

  return (
    <div className={styles.page}>
      <NavBar title="我的笔记" />

      {notesQuery.isLoading && <Skeleton rows={4} />}
      {notesQuery.isError && <ErrorView onRetry={() => void notesQuery.refetch()} />}
      {notesQuery.isSuccess && notes.length === 0 && (
        <Empty
          description="还没有笔记，去阅读时记下喜欢的句子吧"
          action={
            <Link to="/free-read/recommend" className={styles.primaryButton}>
              去阅读
            </Link>
          }
        />
      )}
      {notesQuery.isSuccess && notes.length > 0 && (
        <ul className={styles.list}>
          {notes.map((note) => (
            <li key={note.id} className={styles.item}>
              <p className={styles.content}>{note.content}</p>
              <div className={styles.footer}>
                <span className={styles.time}>{note.createdAt}</span>
                <div className={styles.actions}>
                  {note.articleId > 0 && (
                    <Link
                      to={`/reading-article?articleId=${note.articleId}`}
                      className={styles.link}
                    >
                      查看原文
                    </Link>
                  )}
                  <button
                    type="button"
                    className={styles.deleteButton}
                    disabled={deleteNote.isPending}
                    onClick={() => deleteNote.mutate(note.id)}
                  >
                    删除
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Toast message={toastMessage} />
    </div>
  )
}
