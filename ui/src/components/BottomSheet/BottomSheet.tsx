import { useEffect, useRef, type ReactNode } from 'react'
import styles from './BottomSheet.module.css'

interface Props {
  open: boolean
  onClose: () => void
  title?: string
  children: ReactNode
}

interface HistoryState {
  __mintSheet?: boolean
}

/**
 * 底部弹层：打开时写入一条历史记录，系统返回键先关闭弹层。
 */
export default function BottomSheet({ open, onClose, title, children }: Props) {
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])
  const pushedRef = useRef(false)
  const openedHashRef = useRef('')

  useEffect(() => {
    if (!open) return
    openedHashRef.current = window.location.hash
    const state = { ...(window.history.state || {}), __mintSheet: true } as HistoryState
    window.history.pushState(state, '')
    pushedRef.current = true

    const handlePop = () => {
      if (!pushedRef.current) return
      pushedRef.current = false
      onCloseRef.current()
    }
    window.addEventListener('popstate', handlePop)
    return () => {
      window.removeEventListener('popstate', handlePop)
      if (pushedRef.current) {
        pushedRef.current = false
        // 只有仍在同一路由时才回退弹层的历史记录；页面已跳转则不回退
        if (window.location.hash === openedHashRef.current) {
          const current = (window.history.state || {}) as HistoryState
          if (current.__mintSheet) window.history.back()
        }
      }
    }
  }, [open])

  if (!open) return null

  function requestClose() {
    if (pushedRef.current) {
      window.history.back()
    } else {
      onCloseRef.current()
    }
  }

  return (
    <div className={styles.overlay} role="presentation" onClick={requestClose}>
      <div
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <div className={styles.handle} />
        {title && (
          <div className={styles.header}>
            <span className={styles.title}>{title}</span>
            <button type="button" className={styles.close} aria-label="关闭" onClick={requestClose}>
              ×
            </button>
          </div>
        )}
        <div className={styles.body}>{children}</div>
      </div>
    </div>
  )
}
