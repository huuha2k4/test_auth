import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { LoginPage, RegisterPage } from './auth-pages';
import { Dashboard } from './dashboard';
import { AppLayout, useAppSession } from './app-layout';
import { SessionProvider } from './session';
import './styles.css';

const BookmarksPage = lazy(() => import('./bookmarks/bookmarks-page'));
const KnowledgePage = lazy(() => import('./knowledge/knowledge-page'));
const KnowledgeDocumentPage = lazy(() => import('./knowledge/knowledge-document-page'));
const ProfilePage = lazy(() => import('./profile/profile-page'));
const AiPage = lazy(() => import('./ai/ai-page'));
const PlannerPage = lazy(() => import('./planner/planner-page'));

function DashboardRoute() {
  return <Dashboard session={useAppSession()} />;
}

function App() {
  return <BrowserRouter><SessionProvider>
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route element={<AppLayout />}>
        <Route path="/dashboard" element={<DashboardRoute />} />
        <Route path="/profile" element={
          <Suspense fallback={<main className="profile-page" role="status">Đang tải thông tin cá nhân…</main>}>
            <ProfilePage />
          </Suspense>
        } />
        <Route path="/bookmarks" element={
          <Suspense fallback={<main className="bookmarks-page" role="status">Đang tải Website hay dùng…</main>}>
            <BookmarksPage />
          </Suspense>
        } />
        <Route path="/knowledge" element={
          <Suspense fallback={<main className="knowledge-page" role="status">Đang tải Kho kiến thức…</main>}>
            <KnowledgePage />
          </Suspense>
        } />
        <Route path="/knowledge/folders/:folderId" element={
          <Suspense fallback={<main className="knowledge-page" role="status">Đang tải thư mục…</main>}>
            <KnowledgePage />
          </Suspense>
        } />
        <Route path="/knowledge/documents/:documentId" element={
          <Suspense fallback={<main className="knowledge-page" role="status">Đang tải tài liệu…</main>}>
            <KnowledgeDocumentPage />
          </Suspense>
        } />
        <Route path="/ai" element={
          <Suspense fallback={<main className="ai-loading-shell" role="status">Đang tải Trợ lý AI…</main>}>
            <AiPage />
          </Suspense>
        } />
        <Route path="/planner" element={
          <Suspense fallback={<main className="planner-page" role="status">Đang tải Kế hoạch cá nhân…</main>}>
            <PlannerPage />
          </Suspense>
        } />
        <Route path="/ai/:conversationId" element={
          <Suspense fallback={<main className="ai-loading-shell" role="status">Đang tải hội thoại…</main>}>
            <AiPage />
          </Suspense>
        } />
      </Route>
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  </SessionProvider></BrowserRouter>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
