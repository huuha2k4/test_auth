import axios from 'axios';
import { Activity, CalendarDays, Clock3, Database, Fingerprint, LogOut, Mail, RefreshCw, Server, ShieldCheck, UserRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { checkHealth, errorMessage, profile } from './api';
import type { Health, User } from './api';
import { Brand, ThemeToggle } from './components';
import { useSession } from './session';

const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' });

function HealthCard({ name, icon: Icon, health }: { name: string; icon: typeof Server; health: Health | null }) {
  const labels = { up: 'Đang hoạt động', down: 'Gián đoạn', unreachable: 'Không nhận được phản hồi' };
  return <article className="health-card">
    <div className="health-title"><span className="health-icon"><Icon size={20} /></span><h3>{name}</h3></div>
    <div className="health-detail" aria-live="polite">
      <span className={`status-pill ${health?.state ?? 'pending'}`}>
        <span aria-hidden="true" />{health ? labels[health.state] : 'Đang kiểm tra'}
      </span>
      {health && health.state !== 'unreachable' &&
        <p className="metric">Phản hồi <strong>{health.roundTripMs} ms</strong>
          {health.queryMs !== undefined && <span> · Truy vấn {health.queryMs} ms</span>}
        </p>}
    </div>
  </article>;
}

export function Dashboard({ session }: { session: { accessToken: string; user: User } }) {
  const { end } = useSession();
  const [user, setUser] = useState(session.user);
  const [profileError, setProfileError] = useState('');
  const [apiHealth, setApiHealth] = useState<Health | null>(null);
  const [dbHealth, setDbHealth] = useState<Health | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void profile(session.accessToken, controller.signal).then(setUser).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (axios.isAxiosError(error) && error.response?.status === 401) {
        end();
        return;
      }
      setProfileError(errorMessage(error));
    });
    return () => controller.abort();
  }, [session.accessToken, end]);

  useEffect(() => {
    const controller = new AbortController();
    void checkHealth('/health', controller.signal).then((result) => {
      if (!controller.signal.aborted) setApiHealth(result);
    });
    void checkHealth('/health/db', controller.signal).then((result) => {
      if (!controller.signal.aborted) setDbHealth(result);
    });
    return () => controller.abort();
  }, [attempt]);

  const initials = user.fullName.split(/\s+/).filter(Boolean).map((word) => [...word][0]).slice(-2).join('').toLocaleUpperCase('vi');
  const checking = !apiHealth || !dbHealth;

  return <>
    <header className="dashboard-header">
      <div className="dashboard-nav"><Brand /><div className="nav-actions">
        <ThemeToggle />
        <button type="button" className="secondary-button" onClick={end}><LogOut size={17} /><span>Đăng xuất</span></button>
      </div></div>
    </header>
    <main className="dashboard">
      <section className="dashboard-hero">
        <div className="avatar">{initials}</div>
        <div><h1>Xin chào, {user.fullName}</h1><p>Bảng điều khiển tài khoản</p></div>
      </section>
      <div className="dashboard-grid">
        <section className="panel account-panel">
          <div className="panel-heading"><div className="panel-icon"><UserRound size={21} /></div><h2>Thông tin tài khoản</h2></div>
          {profileError && <p className="notice notice-error" role="alert">{profileError}</p>}
          <dl className="account-details">
            <div><dt><UserRound size={16} /> Họ và tên</dt><dd>{user.fullName}</dd></div>
            <div><dt><Mail size={16} /> Email</dt><dd>{user.email}</dd></div>
            <div><dt><Fingerprint size={16} /> ID tài khoản</dt><dd className="account-id">{user.id}</dd></div>
            <div><dt><CalendarDays size={16} /> Ngày tạo tài khoản</dt><dd>{dateFormat.format(new Date(user.createdAt))}</dd></div>
            <div><dt><Clock3 size={16} /> Lần đăng nhập gần nhất</dt><dd>{user.lastLoginAt ? dateFormat.format(new Date(user.lastLoginAt)) : 'Chưa ghi nhận'}</dd></div>
            <div><dt><ShieldCheck size={16} /> Trạng thái xác thực</dt><dd><span className="status-pill up"><span />Đã đăng nhập</span></dd></div>
          </dl>
        </section>
        <section className="panel">
          <div className="panel-heading"><div className="panel-icon"><Activity size={21} /></div><h2>Trạng thái hệ thống</h2></div>
          <div className="health-list">
            <HealthCard name="Backend API" icon={Server} health={apiHealth} />
            <HealthCard name="Neon Database" icon={Database} health={dbHealth} />
          </div>
          <button type="button" className="secondary-button recheck" disabled={checking} onClick={() => {
            setApiHealth(null);
            setDbHealth(null);
            setAttempt((value) => value + 1);
          }}><RefreshCw size={16} className={checking ? 'spin' : undefined} />
            {checking ? 'Đang kiểm tra…' : 'Kiểm tra lại kết nối'}
          </button>
        </section>
      </div>
    </main>
  </>;
}
