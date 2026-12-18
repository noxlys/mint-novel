import type { ReactNode } from 'react'
import styles from './Empty.module.css'

interface Props {
  description?: ReactNode
  action?: ReactNode
}

export default function Empty({ description = '暂无内容', action }: Props) {
  return (
    <div className={styles.empty}>
      <div className={styles.icon} aria-hidden="true">
        <svg width="64" height="64" viewBox="0 0 64 64" fill="none">
          <rect x="10" y="18" width="44" height="32" rx="4" stroke="#cfe9e7" strokeWidth="2" />
          <path d="M10 26h44" stroke="#cfe9e7" strokeWidth="2" />
          <path d="M22 12v10M42 12v10" stroke="#7fd6cf" strokeWidth="2" strokeLinecap="round" />
          <circle cx="32" cy="40" r="6" fill="#e5f7f6" />
        </svg>
      </div>
      <p className={styles.text}>{description}</p>
      {action && <div className={styles.action}>{action}</div>}
    </div>
  )
}
