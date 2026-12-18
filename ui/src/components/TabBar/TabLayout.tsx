import { NavLink, Outlet, useLocation } from 'react-router-dom'
import styles from './TabLayout.module.css'

const TABS = [
  {
    to: '/free-read/recommend',
    label: '首页',
    match: (path: string) => path.startsWith('/free-read'),
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M4 10.5L12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1v-9.5z"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    to: '/my-reading',
    label: '书架',
    match: (path: string) => path.startsWith('/my-reading'),
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M5 4h5v16H5V4zm9 0h5v16h-5V4zM10 8h4M10 12h4"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    to: '/my',
    label: '我的',
    match: (path: string) => path === '/my' || path.startsWith('/my-'),
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="8" r="3.5" stroke="currentColor" strokeWidth="1.8" />
        <path
          d="M4.5 20c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
]

export default function TabLayout() {
  const location = useLocation()

  return (
    <div className={styles.layout}>
      <main className={styles.content}>
        <Outlet />
      </main>
      <nav className={styles.tabBar} aria-label="底部导航">
        {TABS.map((tab) => {
          const active = tab.match(location.pathname)
          return (
            <NavLink
              key={tab.to}
              to={tab.to}
              replace
              className={`${styles.item}${active ? ` ${styles.active}` : ''}`}
            >
              <span className={styles.icon}>{tab.icon}</span>
              <span className={styles.label}>{tab.label}</span>
            </NavLink>
          )
        })}
      </nav>
    </div>
  )
}
