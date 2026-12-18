/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

interface Window {
  /** Android MainActivity 注入的后端地址 */
  __MINT_API_BASE__?: string
  /** Android MainActivity 注入的 App 版本名 */
  __MINT_APP_VERSION__?: string
}
