/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

interface Window {
  __MINT_NATIVE_API__?: boolean
  /** Android ReaderActivity 注入的后端地址 */
  __READER_API_BASE__?: string
  /** 旧外壳注入名，兼容保留 */
  __MINT_API_BASE__?: string
  /** Android ReaderActivity 注入的 App 版本名 */
  __MINT_APP_VERSION__?: string
}
