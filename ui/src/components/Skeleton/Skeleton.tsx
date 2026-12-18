import styles from './Skeleton.module.css'

interface Props {
  rows?: number
}

export default function Skeleton({ rows = 3 }: Props) {
  return (
    <div className={styles.wrap} aria-busy="true" aria-label="加载中">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className={styles.row} />
      ))}
    </div>
  )
}
