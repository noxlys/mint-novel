import { assetUrl } from '../../api/client'
import styles from './BookCover.module.css'

interface Props {
  src?: string
  title?: string
  size?: 'sm' | 'md'
}

export default function BookCover({ src, title = '', size = 'md' }: Props) {
  const url = src ? assetUrl(src) : ''
  const className = `${styles.cover} ${size === 'sm' ? styles.sm : styles.md}`

  if (url) {
    return <img className={className} src={url} alt={title} loading="lazy" />
  }
  return (
    <div className={`${className} ${styles.placeholder}`} aria-label={title}>
      <span>{title.slice(0, 2) || '书'}</span>
    </div>
  )
}
