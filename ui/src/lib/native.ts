/** 与 Android 外壳交互的唯一入口 */

export const native = {
  /** 后端地址：Android 注入的 __READER_API_BASE__（兼容旧名 __MINT_API_BASE__）→ VITE_API_BASE → 当前域名 */
  apiBase(): string {
    return (
      window.__READER_API_BASE__ ||
      window.__MINT_API_BASE__ ||
      import.meta.env.VITE_API_BASE ||
      ''
    )
  },
  appVersion(): string {
    return window.__MINT_APP_VERSION__ ?? ''
  },
}
