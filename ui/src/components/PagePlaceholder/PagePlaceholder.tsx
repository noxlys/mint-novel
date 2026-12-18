import NavBar from '../NavBar/NavBar'
import styles from './PagePlaceholder.module.css'

interface Props {
  title: string
  description: string
}

export default function PagePlaceholder({ title, description }: Props) {
  return (
    <div className={styles.page}>
      <NavBar title={title} />
      <div className={styles.body}>
        <p className={styles.text}>{description}</p>
      </div>
    </div>
  )
}
