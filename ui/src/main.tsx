import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { Providers } from './app/providers'
import App from './app/App'
import { initializeReader } from './api/readerSession'
import './styles/global.css'

initializeReader()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Providers>
      <HashRouter>
        <App />
      </HashRouter>
    </Providers>
  </StrictMode>,
)
