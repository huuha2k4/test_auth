import {
  Bell,
  BookOpen,
  CalendarDays,
  ChevronDown,
  LayoutGrid,
  House,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { NavLink, Navigate, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import { FloatingAiChat } from './ai/floating-ai-chat';
import { Brand, ThemeToggle } from './components';
import { ensurePlannerCacheScope } from './planner/planner-cache';
import { AccountAvatar } from './profile/account-avatar';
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
        <NavLink to="/planner" title="Kế hoạch" onClick={onNavigate}>
          <CalendarDays size={19} />
          <span>Kế hoạch</span>
        </NavLink>
        <NavLink to="/bookmarks" title="Website hay dùng" onClick={onNavigate}>
          <LayoutGrid size={19} />
          <span>Website hay dùng</span>
        </NavLink>
        <NavLink to="/knowledge" title="Kho kiến thức" onClick={onNavigate}>
          <BookOpen size={19} />
          <span>Kho kiến thức</span>
        </NavLink>
        <NavLink to="/ai" title="Trợ lý AI" onClick={onNavigate}>
          <Sparkles size={19} />
          <span>Trợ lý AI</span>
        </NavLink>
      </nav>

      <div className="workspace-sidebar-bottom">
        <div className="workspace-account">
          <NavLink
            to="/profile"
            className="workspace-profile-link"
            title="Thông tin cá nhân"
            aria-label="Thông tin cá nhân"
            onClick={onNavigate}
          >
            <AccountAvatar user={session.user} className="workspace-avatar" />
            <div className="workspace-account-info">
              <strong>{session.user.fullName}</strong>
              <small>{session.user.email}</small>
            </div>
          </NavLink>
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

function getPageTitle(pathname: string) {
  if (pathname.startsWith('/planner')) return 'Kế hoạch cá nhân';
  if (pathname.startsWith('/bookmarks')) return 'Website hay dùng';
  if (pathname.startsWith('/knowledge')) return 'Kho kiến thức';
  if (pathname.startsWith('/ai')) return 'Trợ lý AI';
  if (pathname.startsWith('/profile')) return 'Thông tin cá nhân';
  return 'Trang chủ';
}

export function AppLayout() {
  const { session, end, signingOut, logoutError } = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const mobile = useSyncExternalStore(subscribeMobile, () => mobileViewport.matches);
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  ensurePlannerCacheScope(session?.user.id);

  useEffect(() => {
    const dialog = drawer.current;
    if (drawerOpen && dialog && !dialog.open) dialog.showModal();
    if (!drawerOpen && dialog?.open) dialog.close();
  }, [drawerOpen, mobile, session]);

  useEffect(() => {
    if (!userMenuOpen) return;
    function handleOutside(event: PointerEvent) {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setUserMenuOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setUserMenuOpen(false);
    }
    window.addEventListener('pointerdown', handleOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      window.removeEventListener('pointerdown', handleOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [userMenuOpen]);

  if (!session) {
    return (
      <Navigate
        to="/login"
        replace
        state={{
          returnTo: location.pathname + location.search + location.hash,
        }}
      />
    );
  }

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

  const pageTitle = getPageTitle(location.pathname);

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
          </div>
          {content}
        </aside>
      )}

      <div className="workspace-main">
        <header className="workspace-topbar">
          <div className="topbar-left">
            {mobile ? (
              <button
                type="button"
                className="icon-button"
                aria-label="Mở điều hướng"
                onClick={() => setDrawerOpen(true)}
              >
                <Menu size={20} />
              </button>
            ) : (
              <button
                type="button"
                className="icon-button sidebar-collapse-btn"
                onClick={() => setCollapsed(!collapsed)}
                aria-label={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
                title={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
              >
                {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
              </button>
            )}
            <span className="topbar-page-title">{pageTitle}</span>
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
            <div className="topbar-user-wrap" ref={userMenuRef}>
              <button
                type="button"
                className="topbar-user-trigger"
                aria-haspopup="menu"
                aria-expanded={userMenuOpen}
                aria-label="Menu tài khoản"
                onClick={() => setUserMenuOpen((prev) => !prev)}
              >
                <AccountAvatar user={session.user} className="topbar-avatar" />
                <span className="topbar-user-name">{session.user.fullName}</span>
                <ChevronDown size={15} className={userMenuOpen ? 'is-rotated' : undefined} aria-hidden="true" />
              </button>

              {userMenuOpen && (
                <div className="topbar-user-dropdown" role="menu">
                  <div className="topbar-user-meta">
                    <strong>{session.user.fullName}</strong>
                    <small>{session.user.email}</small>
                  </div>
                  <div className="topbar-user-divider" />
                  <NavLink
                    to="/profile"
                    role="menuitem"
                    onClick={() => setUserMenuOpen(false)}
                  >
                    <UserRound size={16} />
                    <span>Thông tin cá nhân</span>
                  </NavLink>
                  <button
                    type="button"
                    role="menuitem"
                    className="is-danger"
                    disabled={signingOut}
                    onClick={() => {
                      setUserMenuOpen(false);
                      void end();
                    }}
                  >
                    <LogOut size={16} />
                    <span>{signingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <div className="workspace-content">
          {logoutError && (
            <p className="notice notice-error session-logout-error" role="alert">
              Không thể đăng xuất. {logoutError}
            </p>
          )}
          <Outlet key={session.sessionId} context={session} />
        </div>
      </div>
      <FloatingAiChat
        key={session.sessionId}
        onAiPage={location.pathname === '/ai' || location.pathname.startsWith('/ai/')}
      />
    </div>
  );
}

export function useAppSession() {
  return useOutletContext<Session>();
}
