import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import TabLayout from '../components/TabBar/TabLayout'
import Skeleton from '../components/Skeleton/Skeleton'

const HomePage = lazy(() => import('../pages/HomePage/HomePage'))
const HomeStoryPage = lazy(() => import('../pages/HomeStoryPage/HomeStoryPage'))
const BookshelfPage = lazy(() => import('../pages/BookshelfPage/BookshelfPage'))
const MinePage = lazy(() => import('../pages/MinePage/MinePage'))
const ReaderPage = lazy(() => import('../pages/ReaderPage/ReaderPage'))
const WordbookPage = lazy(() => import('../pages/WordbookPage/WordbookPage'))
const StoryCataloguePage = lazy(() => import('../pages/StoryCataloguePage/StoryCataloguePage'))
const StoryStagePage = lazy(() => import('../pages/StoryStagePage/StoryStagePage'))
const BookMallPage = lazy(() => import('../pages/BookMallPage/BookMallPage'))
const BookDetailPage = lazy(() => import('../pages/BookDetailPage/BookDetailPage'))
const BookGroupDetailPage = lazy(() => import('../pages/BookGroupDetailPage/BookGroupDetailPage'))
const DailyArticlePage = lazy(() => import('../pages/DailyArticlePage/DailyArticlePage'))
const MyFilePage = lazy(() => import('../pages/MyFilePage/MyFilePage'))
const MyNotesPage = lazy(() => import('../pages/MyNotesPage/MyNotesPage'))
const MyReadBooksPage = lazy(() => import('../pages/MyReadBooksPage/MyReadBooksPage'))
const SettingPage = lazy(() => import('../pages/SettingPage/SettingPage'))
const SearchPage = lazy(() => import('../pages/SearchPage/SearchPage'))

export default function App() {
  return (
    <Suspense fallback={<Skeleton />}>
      <Routes>
        <Route path="/" element={<Navigate to="/free-read/recommend" replace />} />

        <Route element={<TabLayout />}>
          <Route path="/free-read/recommend" element={<HomePage />} />
          <Route path="/free-read/interactive-fiction" element={<HomeStoryPage />} />
          <Route path="/my-reading" element={<BookshelfPage />} />
          <Route path="/my" element={<MinePage />} />
        </Route>

        <Route path="/reading-article" element={<ReaderPage />} />
        <Route path="/words-book" element={<WordbookPage />} />
        <Route path="/interactive-fiction/catalogue/:bookId" element={<StoryCataloguePage />} />
        <Route path="/interactive-fiction/stage/:articleId" element={<StoryStagePage />} />
        <Route path="/book-mall" element={<BookMallPage />} />
        <Route path="/book-detail" element={<BookDetailPage />} />
        <Route path="/book-group-detail" element={<BookGroupDetailPage />} />
        <Route path="/daily-article" element={<DailyArticlePage />} />
        <Route path="/my-file" element={<MyFilePage />} />
        <Route path="/my-notes" element={<MyNotesPage />} />
        <Route path="/my-read-books" element={<MyReadBooksPage />} />
        <Route path="/setting" element={<SettingPage />} />
        <Route path="/search" element={<SearchPage />} />

        <Route path="*" element={<Navigate to="/free-read/recommend" replace />} />
      </Routes>
    </Suspense>
  )
}
