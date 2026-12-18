import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import styles from './NavBar.module.css'

interface Props {
  title?: string
  right?: ReactNode
  onBack?: () => void
}

export default function NavBar({ title = '', right, onBack }: Props) {
  const navigate = useNavigate()

  function handleBack() {
    if (onBack) {
      onBack()
      return
    }
    if (window.history.length > 1) {
      navigate(-1)
    } else {
      navigate('/free-read/recommend', { replace: true })
    }
  }

  return (
    <header className={styles.bar}>
      <button type="button" className={styles.back} aria-label="返回" onClick={handleBack}>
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
      <h1 className={styles.title}>{title}</h1>
      <div className={styles.right}>{right}</div>
    </header>
  )
}
