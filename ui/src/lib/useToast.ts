import { useCallback, useEffect, useRef, useState } from 'react'

export function useToast(): { message: string; showToast: (text: string) => void } {
  const [message, setMessage] = useState('')
  const timerRef = useRef<number | null>(null)

  const showToast = useCallback((text: string) => {
    setMessage(text)
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => setMessage(''), 2200)
  }, [])

  useEffect(
    () => () => {
      if (timerRef.current) window.clearTimeout(timerRef.current)
    },
    [],
  )

  return { message, showToast }
}
