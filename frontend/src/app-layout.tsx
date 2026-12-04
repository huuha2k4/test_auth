import { Globe, House, LogOut, Menu, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { NavLink, Navigate, Outlet, useLocation, useOutletContext } from 'react-router-dom';
import { accountInitials, Brand, ThemeToggle } from './components';
import { useSession } from './session';
import type { Session } from './session';

const mobileViewport = window.matchMedia('(max-width: 760px)');

function subscribeMobile(callback: () => void) {
  mobileViewport.addEventListener('change', callback);
  return () => mobileViewport.removeEventListener('change', callback);
}

function SidebarContent({ session, onNavigate, onLogout }: {
  session: Session;
  onNavigate?: () => void;
  onLogout: () => void;
}) {
  return <>
    <nav className="workspace-nav" aria-label="Điều hướng chính">
      <NavLink to="/dashboard" title="Trang chủ" onClick={onNavigate}><House size={20} /><span>Trang chủ</span></NavLink>
      <NavLink to="/bookmarks" title="Web & API" onClick={onNavigate}><Globe size={20} /><span>Web & API</span></NavLink>
    </nav>
    <div className="workspace-sidebar-bottom">
      <div className="workspace-account" title={session.user.fullName}>
        <span className="workspace-avatar" aria-hidden="true">{accountInitials(session.user.fullName)}</span>
        <div><strong>{session.user.fullName}</strong><small>{session.user.email}</small></div>
      </div>
      <div className="workspace-actions">
        <ThemeToggle />
        <button className="secondary-button" type="button" onClick={onLogout} title="Đăng xuất" aria-label="Đăng xuất">
          <LogOut size={17} /><span>Đăng xuất</span>
        </button>
      </div>
    </div>
  </>;
}

export function AppLayout() {
  const { session, end } = useSession();
  const location = useLocation();
  const mobile = useSyncExternalStore(subscribeMobile, () => mobileViewport.matches);
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = drawer.current;
    if (drawerOpen && dialog && !dialog.open) dialog.showModal();
    if (!drawerOpen && dialog?.open) dialog.close();
  }, [drawerOpen, mobile, session]);

  if (!session) return <Navigate to="/login" replace state={{ returnTo: location.pathname }} />;

  function closeDrawer() {
    setDrawerOpen(false);
  }

  const content = <SidebarContent session={session} onNavigate={mobile ? closeDrawer : undefined} onLogout={() => {
    closeDrawer();
    end();
  }} />;

  return <div className={`workspace${collapsed ? ' sidebar-collapsed' : ''}`}>
    {mobile ? <>
      <header className="workspace-mobile-header">
        <button type="button" className="icon-button" aria-label="Mở điều hướng" onClick={() => setDrawerOpen(true)}>
          <Menu size={21} />
        </button>
        <Brand />
      </header>
      <dialog ref={drawer} className="workspace-sidebar workspace-drawer" aria-label="Điều hướng" onClose={closeDrawer}
        onClick={(event) => { if (event.target === event.currentTarget) closeDrawer(); }}>
        <div className="workspace-sidebar-head">
          <Brand />
          <button type="button" className="icon-button" aria-label="Đóng điều hướng" onClick={closeDrawer}><X size={18} /></button>
        </div>
        {content}
      </dialog>
    </> : <aside className="workspace-sidebar">
      <div className="workspace-sidebar-head">
        <Brand />
        <button type="button" className="icon-button" onClick={() => setCollapsed(!collapsed)}
          aria-label={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'} title={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}>
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>
      </div>
      {content}
    </aside>}
    <div className="workspace-content"><Outlet context={session} /></div>
  </div>;
}

export function useAppSession() {
  return useOutletContext<Session>();
}
