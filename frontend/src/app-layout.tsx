import {
  Bell,
  BookOpen,
  LayoutGrid,
  House,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { NavLink, Navigate, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import { accountInitials, Brand, ThemeToggle } from './components';
import { useSession } from './session';
import type { Session } from './session';

const mobileViewport = window.matchMedia('(max-width: 820px)');

function subscribeMobile(callback: () => void) {
  mobileViewport.addEventListener('change', callback);
  return () => mobileViewport.removeEventListener('change', callback);
}

function SidebarContent({
  session,
  onNavigate,
  onLogout,
  signingOut,
}: {
  session: Session;
  onNavigate?: () => void;
  onLogout: () => void;
  signingOut: boolean;
}) {
  return (
    <>
      <nav className="workspace-nav" aria-label="Điều hướng chính">
        <NavLink to="/dashboard" title="Trang chủ" onClick={onNavigate}>
          <House size={19} />
          <span>Trang chủ</span>
        </NavLink>
        <NavLink to="/bookmarks" title="Website của tôi" onClick={onNavigate}>
          <LayoutGrid size={19} />
          <span>Website của tôi</span>
        </NavLink>
        <NavLink to="/knowledge" title="Kho kiến thức" onClick={onNavigate}>
          <BookOpen size={19} />
          <span>Kho kiến thức</span>
        </NavLink>
      </nav>

      <div className="workspace-sidebar-bottom">
        <div className="workspace-account" title={session.user.fullName}>
          <span className="workspace-avatar" aria-hidden="true">
            {accountInitials(session.user.fullName)}
          </span>
          <div className="workspace-account-info">
            <strong>{session.user.fullName}</strong>
            <small>{session.user.email}</small>
          </div>
          <button
            className="icon-button workspace-logout-icon"
            type="button"
            onClick={onLogout}
            disabled={signingOut}
            title="Đăng xuất"
            aria-label="Đăng xuất"
          >
            <LogOut size={16} />
          </button>
        </div>
      </div>
    </>
  );
}

export function AppLayout() {
  const { session, end, signingOut, logoutError } = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const mobile = useSyncExternalStore(subscribeMobile, () => mobileViewport.matches);
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const drawer = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = drawer.current;
    if (drawerOpen && dialog && !dialog.open) dialog.showModal();
    if (!drawerOpen && dialog?.open) dialog.close();
  }, [drawerOpen, mobile, session]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  if (!session) return <Navigate to="/login" replace state={{
    returnTo: location.pathname + location.search + location.hash,
  }} />;

  function closeDrawer() {
    setDrawerOpen(false);
  }

  const content = (
    <SidebarContent
      session={session}
      signingOut={signingOut}
      onNavigate={mobile ? closeDrawer : undefined}
      onLogout={() => {
        closeDrawer();
        void end();
      }}
    />
  );

  return (
    <div className={`workspace${collapsed ? ' sidebar-collapsed' : ''}`}>
      {mobile ? (
        <dialog
          ref={drawer}
          className="workspace-sidebar workspace-drawer"
          aria-label="Điều hướng"
          onClose={closeDrawer}
          onClick={(event) => {
            if (event.target === event.currentTarget) closeDrawer();
          }}
        >
          <div className="workspace-sidebar-head">
            <Brand subtitle="My Digital Home" />
            <button type="button" className="icon-button" aria-label="Đóng điều hướng" onClick={closeDrawer}>
              <X size={18} />
            </button>
          </div>
          {content}
        </dialog>
      ) : (
        <aside className="workspace-sidebar">
          <div className="workspace-sidebar-head">
            <Brand subtitle="My Digital Home" />
            <button
              type="button"
              className="icon-button sidebar-collapse-btn"
              onClick={() => setCollapsed(!collapsed)}
              aria-label={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
              title={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
            >
              {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            </button>
          </div>
          {content}
        </aside>
      )}

      <div className="workspace-main">
        <header className="workspace-topbar">
          <div className="topbar-left">
            {mobile && (
              <button
                type="button"
                className="icon-button"
                aria-label="Mở điều hướng"
                onClick={() => setDrawerOpen(true)}
              >
                <Menu size={20} />
              </button>
            )}
            <form
              className="topbar-search"
              onSubmit={(event) => {
                event.preventDefault();
                if (searchQuery.trim()) {
                  navigate('/bookmarks');
                }
              }}
            >
              <Search size={16} className="topbar-search-icon" aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="search"
                placeholder="Tìm kiếm website, ghi chú, tiện ích..."
                aria-label="Tìm kiếm website, ghi chú, tiện ích"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
              />
              <kbd className="topbar-kbd" aria-hidden="true">
                <span>Ctrl</span>
                <span>K</span>
              </kbd>
            </form>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="icon-button topbar-bell"
              aria-label="Thông báo"
              title="Thông báo"
              onClick={() => navigate('/dashboard')}
            >
              <Bell size={18} />
              <span className="bell-dot" aria-hidden="true" />
            </button>
            <ThemeToggle />
            <div className="topbar-avatar" title={session.user.fullName}>
              {accountInitials(session.user.fullName)}
            </div>
          </div>
        </header>

        <div className="workspace-content">
          {logoutError && <p className="notice notice-error session-logout-error" role="alert">
            Không thể đăng xuất. {logoutError}
          </p>}
          <Outlet key={session.sessionId} context={session} />
        </div>
      </div>
    </div>
  );
}

export function useAppSession() {
  return useOutletContext<Session>();
}
