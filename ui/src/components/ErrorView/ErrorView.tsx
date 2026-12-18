import styles from './ErrorView.module.css'

interface Props {
  message?: string
  onRetry?: () => void
}

export default function ErrorView({ message = '加载失败，请稍后重试', onRetry }: Props) {
  return (
    <div className={styles.error} role="alert">
      <p className={styles.text}>{message}</p>
      {onRetry && (
        <button type="button" className={styles.retry} onClick={onRetry}>
          重新加载
        </button>
      )}
    </div>
  )
}
