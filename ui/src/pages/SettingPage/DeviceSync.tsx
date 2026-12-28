import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { request } from '../../api/client'
import styles from './SettingPage.module.css'

type Panel = 'enter' | 'code' | 'revoke'
type Operation = 'pair' | 'accept' | 'revoke_others'
interface Result {
  code?: string
  expiresIn?: number
  readerId?: number
}

export default function DeviceSync() {
  const cache = useQueryClient()
  const [panel, setPanel] = useState<Panel | null>(null)
  const [input, setInput] = useState('')
  const [issued, setIssued] = useState<{ code: string; expiresIn: number } | null>(null)
  const { data, isError, refetch } = useQuery({
    queryKey: ['reader', 'devices'],
    queryFn: () => request<{ devices: number }>('reader/status'),
    refetchOnWindowFocus: 'always',
    retry: false,
  })
  const sync = useMutation({
    mutationFn: (action: Operation) => request<Result>(`reader/${action}`, {
      method: 'POST', body: action === 'accept' ? { code: input } : {},
    }),
    onSuccess: (result, action) => {
      if (action === 'pair' && result?.code) {
        setIssued({ code: result.code, expiresIn: result.expiresIn || 300 })
        setPanel('code')
      } else if (action === 'accept' && result?.readerId) {
        cache.clear()
        window.location.reload()
      } else {
        setPanel(null)
        void refetch()
      }
    },
    gcTime: 0,
  })
  useEffect(() => {
    if (!issued) return
    const timer = window.setTimeout(() => {
      setIssued(null)
      setPanel(null)
      void refetch()
    }, issued.expiresIn * 1000)
    return () => window.clearTimeout(timer)
  }, [issued, refetch])

  if (!data?.devices && !isError) return null
  const close = () => {
    setIssued(null)
    setPanel(null)
    setInput('')
    sync.reset()
    void refetch()
  }
  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>设备同步</h2>
      <div className={styles.card}>
        <div className={styles.sync}>
          {isError ? (
            <button type="button" onClick={() => void refetch()}>重新获取设备信息</button>
          ) : (
            <>
              <div className={styles.label}>{data?.devices === 1 ? '仅此设备' : `已连接 ${data?.devices} 台设备`}</div>
              {!panel && (
                <>
                  <div className={styles.desc}>旧设备生成配对码，在空白设备输入，书架、笔记和进度将同步。</div>
                  <div className={styles.actions}>
                    <button type="button" disabled={sync.isPending} onClick={() => sync.mutate('pair')}>生成配对码</button>
                    <button type="button" disabled={sync.isPending} onClick={() => setPanel('enter')}>输入配对码</button>
                  </div>
                  {(data?.devices ?? 0) > 1 && (
                    <button type="button" disabled={sync.isPending} onClick={() => setPanel('revoke')}>解除其他设备同步</button>
                  )}
                </>
              )}
              {panel === 'code' && issued && (
                <>
                  <output className={styles.pairCode}>{issued.code.match(/.{4}/g)?.join(' ')}</output>
                  <div className={styles.desc}>5 分钟内有效，只能使用一次。请勿向他人透露，持码人可以读写你的阅读数据。</div>
                </>
              )}
              {panel === 'enter' && (
                <>
                  <div className={styles.desc}>从旧设备的设置页获取配对码。已有数据的设备不能接收配对。</div>
                  <input aria-label="16 位配对码" placeholder="16 位配对码" autoCapitalize="characters"
                    autoComplete="off" spellCheck={false} value={input} disabled={sync.isPending}
                    onChange={(event) => setInput(event.target.value.toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 16))} />
                </>
              )}
              {panel === 'revoke' && (
                <div className={styles.desc}>本机保留全部记录。其他设备不能再访问这些记录，未使用的配对码也会失效。</div>
              )}
              {panel && (
                <div className={styles.actions}>
                  <button type="button" disabled={sync.isPending} onClick={close}>{panel === 'code' ? '完成' : '取消'}</button>
                  {panel === 'enter' && (
                    <button type="button" disabled={sync.isPending || input.length !== 16} onClick={() => sync.mutate('accept')}>连接</button>
                  )}
                  {panel === 'revoke' && (
                    <button type="button" disabled={sync.isPending} onClick={() => sync.mutate('revoke_others')}>确认解除</button>
                  )}
                </div>
              )}
              {sync.isError && <div role="alert" className={styles.desc}>{sync.error.message}</div>}
            </>
          )}
        </div>
      </div>
    </section>
  )
}
