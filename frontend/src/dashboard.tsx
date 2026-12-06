import {
  Activity,
  ArrowRight,
  Bell,
  CheckCircle2,
  CheckSquare,
  Database,
  FileText,
  Hash,
  KeyRound,
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
  Send,
  Server,
  Star,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { checkHealth, errorMessage, profile } from './api';
import type { Health } from './api';
import { BookmarkIcon, websiteUrl } from './bookmarks/bookmark-icon';
import { listBookmarks } from './bookmarks/bookmarks-api';
import type { Bookmark } from './bookmarks/bookmarks-api';
import { createTask, deleteTask } from './planner/planner-api';
import type { PlannerTask, TodayResponse } from './planner/planner-api';
import {
  ensurePlannerCacheScope,
  getPlannerVersion,
  invalidatePlannerForDates,
  loadTodayPlanCached,
  optimisticUpdateTaskStatus,
  subscribePlannerCache,
} from './planner/planner-cache';
import { todayIsoDate } from './planner/planner-utils';
import type { Session } from './session';

type LegacyTodoItem = {
  id: string;
  text: string;
  done: boolean;
};

const timeFormat = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false });
const dateFormat = new Intl.DateTimeFormat('vi-VN', {
  weekday: 'long',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});
const loginTimeFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

const DEFAULT_LEGACY_TEXTS = new Map<string, string>([
  ['1', 'Hoàn thiện giao diện HaHome'],
  ['2', 'Kiểm tra kết nối API'],
  ['3', 'Sắp xếp website hay dùng'],
]);

function readCustomLegacyTodos(todoKey: string, migratedKey: string): LegacyTodoItem[] {
  try {
    if (localStorage.getItem(migratedKey)) return [];
    const raw = localStorage.getItem(todoKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LegacyTodoItem[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => {
      if (!item || typeof item.text !== 'string' || !item.text.trim()) return false;
      const defaultText = DEFAULT_LEGACY_TEXTS.get(item.id);
      return !(defaultText && defaultText === item.text.trim());
    });
  } catch {
    return [];
  }
}

function getGreeting(hour: number) {
  if (hour < 12) return 'Chào buổi sáng';
  if (hour < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

function HealthRow({ name, icon: Icon, health }: { name: string; icon: typeof Server; health: Health | null }) {
  const labels = { up: 'Hoạt động', down: 'Gián đoạn', unreachable: 'Mất kết nối' };
  const state = health?.state ?? 'pending';

  return (
    <div className="hahome-health-item">
      <div className="hahome-health-left">
        <span className="hahome-health-icon" aria-hidden="true">
          <Icon size={18} />
        </span>
        <div>
          <h3>{name}</h3>
          <span className={`status-pill ${state}`}>
            <span aria-hidden="true" />
            {health ? labels[health.state] : 'Đang kiểm tra'}
          </span>
        </div>
      </div>
      <span className="hahome-health-ms">
        {health && health.state !== 'unreachable' ? `${health.roundTripMs} ms` : '—'}
      </span>
    </div>
  );
}

export function Dashboard({ session }: { session: Session }) {
  const [user, setUser] = useState(session.user);
  const [profileError, setProfileError] = useState('');
  const [apiHealth, setApiHealth] = useState<Health | null>(null);
  const [dbHealth, setDbHealth] = useState<Health | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [bookmarks, setBookmarks] = useState<Bookmark[] | null>(null);
  const [bookmarksError, setBookmarksError] = useState('');
  const [now, setNow] = useState(() => new Date());

  const noteKey = `hahome-note-${user.id}`;
  const todoKey = `hahome-todos-${user.id}`;
  const migratedKey = `hahome-todos-migrated-${user.id}`;

  ensurePlannerCacheScope(session.user.id);
  const plannerVersion = useSyncExternalStore(subscribePlannerCache, getPlannerVersion, getPlannerVersion);

  const [note, setNote] = useState(() => localStorage.getItem(noteKey) ?? '');
  const [noteSaved, setNoteSaved] = useState(false);

  const [todayPlan, setTodayPlan] = useState<TodayResponse | null>(null);
  const [todoLoading, setTodoLoading] = useState(false);
  const [todoError, setTodoError] = useState('');
  const [addingTodo, setAddingTodo] = useState(false);
  const [newTodoText, setNewTodoText] = useState('');
  const [creatingTodo, setCreatingTodo] = useState(false);
  const [legacyTodos, setLegacyTodos] = useState<LegacyTodoItem[]>(() =>
    readCustomLegacyTodos(todoKey, migratedKey),
  );
  const [importingLegacy, setImportingLegacy] = useState(false);

  const refreshTodayTodos = useCallback(async (force = false) => {
    setTodoLoading(true);
    setTodoError('');
    try {
      const data = await loadTodayPlanCached(force);
      setTodayPlan(data);
    } catch (error) {
      setTodoError(errorMessage(error));
    } finally {
      setTodoLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshTodayTodos(false);
  }, [refreshTodayTodos, plannerVersion]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void profile(controller.signal)
      .then(setUser)
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setProfileError(errorMessage(error));
      });
    return () => controller.abort();
  }, [session.sessionId]);

  useEffect(() => {
    const controller = new AbortController();
    void listBookmarks(controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) {
          setBookmarks(items);
          setBookmarksError('');
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setBookmarksError(errorMessage(error));
        setBookmarks([]);
      });
    return () => controller.abort();
  }, [session.sessionId]);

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

  function saveNote() {
    localStorage.setItem(noteKey, note);
    setNoteSaved(true);
    window.setTimeout(() => setNoteSaved(false), 1800);
  }

  async function addTodo() {
    const text = newTodoText.trim();
    if (!text || creatingTodo) return;
    setCreatingTodo(true);
    setTodoError('');
    const targetDate = todayPlan?.date ?? todayIsoDate();
    try {
      await createTask({ title: text, plannedDate: targetDate });
      setNewTodoText('');
      setAddingTodo(false);
      invalidatePlannerForDates([targetDate], true);
    } catch (error) {
      setTodoError(errorMessage(error));
    } finally {
      setCreatingTodo(false);
    }
  }

  async function toggleTodoTask(task: PlannerTask) {
    if (task.status === 'CANCELLED') return;
    setTodoError('');
    const nextStatus = task.status === 'DONE' ? 'TODO' : 'DONE';
    try {
      await optimisticUpdateTaskStatus(task.id, nextStatus, task.plannedDate);
    } catch (error) {
      setTodoError(errorMessage(error));
    }
  }

  async function removeTodoTask(task: PlannerTask) {
    setTodoError('');
    try {
      await deleteTask(task.id);
      invalidatePlannerForDates([task.plannedDate], true);
    } catch (error) {
      setTodoError(errorMessage(error));
    }
  }

  async function importLegacyTodos() {
    if (legacyTodos.length === 0 || importingLegacy) return;
    setImportingLegacy(true);
    setTodoError('');
    const targetDate = todayPlan?.date ?? todayIsoDate();
    try {
      for (const item of legacyTodos) {
        await createTask({
          title: item.text.trim(),
          plannedDate: targetDate,
          status: item.done ? 'DONE' : 'TODO',
        });
      }
      localStorage.removeItem(todoKey);
      localStorage.setItem(migratedKey, '1');
      setLegacyTodos([]);
      invalidatePlannerForDates([targetDate], true);
    } catch (error) {
      setTodoError(errorMessage(error));
    } finally {
      setImportingLegacy(false);
    }
  }

  function dismissLegacyTodos() {
    localStorage.setItem(migratedKey, 'dismissed');
    setLegacyTodos([]);
  }

  const checking = !apiHealth || !dbHealth;
  const formattedDate = dateFormat.format(now);
  const capitalizedDate = formattedDate.charAt(0).toUpperCase() + formattedDate.slice(1);

  return (
    <main className="hahome-dashboard">
      {profileError && (
        <p className="notice notice-error" role="alert">
          {profileError}
        </p>
      )}

      <div className="hahome-grid">
        <div className="hahome-main">
          <section className="hahome-hero" aria-label="Chào mừng">
            <svg
              className="hahome-hero-art"
              viewBox="0 0 900 220"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="sky-grad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#dbeafe" />
                  <stop offset="55%" stopColor="#bfdbfe" />
                  <stop offset="100%" stopColor="#93c5fd" />
                </linearGradient>
                <radialGradient id="sun-glow" cx="72%" cy="62%" r="22%">
                  <stop offset="0%" stopColor="#fef3c7" stopOpacity="0.95" />
                  <stop offset="100%" stopColor="#fef3c7" stopOpacity="0" />
                </radialGradient>
              </defs>
              <rect width="900" height="220" fill="url(#sky-grad)" />
              <rect width="900" height="220" fill="url(#sun-glow)" />
              <path
                d="M180 220 L420 135 L580 185 L710 110 L900 205 L900 220 Z"
                fill="#93b4f8"
                opacity="0.45"
              />
              <path
                d="M270 220 L515 105 L685 182 L820 130 L900 175 L900 220 Z"
                fill="#7ea3f3"
                opacity="0.62"
              />
              <path
                d="M440 220 L610 148 L765 200 L860 155 L900 190 L900 220 Z"
                fill="#608be8"
                opacity="0.55"
              />
            </svg>

            <div className="hahome-hero-content">
              <div className="hahome-hero-left">
                <p className="hahome-greeting">{getGreeting(now.getHours())}</p>
                <h1>{user.fullName}</h1>
                <p className="hahome-subtitle">Không gian số cá nhân của bạn.</p>
              </div>
              <div className="hahome-hero-clock">
                <time dateTime={now.toISOString()}>{timeFormat.format(now)}</time>
                <span>{capitalizedDate}</span>
              </div>
            </div>
          </section>

          <section className="hahome-section" aria-labelledby="quick-access-heading">
            <div className="hahome-section-head">
              <h2 id="quick-access-heading">
                <LayoutGrid size={18} />
                <span>Truy cập nhanh</span>
              </h2>
              <Link to="/bookmarks" className="hahome-pill-action">
                <Plus size={15} />
                <span>Thêm</span>
              </Link>
            </div>

            <div className="hahome-shortcuts">
              {bookmarks === null ? (
                <div className="hahome-shortcuts-empty" role="status">
                  Đang tải danh sách website…
                </div>
              ) : bookmarks.length === 0 ? (
                <div className="hahome-shortcuts-empty">
                  {bookmarksError || 'Chưa có website nào trong Website của tôi.'}
                </div>
              ) : (
                [...bookmarks]
                  .sort((a, b) => Number(b.isFavorite) - Number(a.isFavorite) || a.sortOrder - b.sortOrder)
                  .slice(0, 7)
                  .map((item) => {
                    const parsedUrl = websiteUrl(item.url);
                    return (
                      <a
                        key={item.id}
                        href={parsedUrl?.href ?? item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hahome-shortcut-card"
                        title={item.name}
                      >
                        {item.isFavorite && (
                          <span className="shortcut-fav" aria-label="Yêu thích">
                            <Star size={11} fill="currentColor" />
                          </span>
                        )}
                        <BookmarkIcon url={parsedUrl} iconUrl={item.iconUrl} />
                        <span className="shortcut-name">{item.name}</span>
                      </a>
                    );
                  })
              )}
              <Link to="/bookmarks" className="hahome-shortcut-card is-add">
                <span className="shortcut-badge is-neutral" aria-hidden="true">
                  <Plus size={22} />
                </span>
                <span>Thêm</span>
              </Link>
            </div>
          </section>

          <div className="hahome-widgets">
            <section className="panel hahome-note-card" aria-labelledby="quick-note-heading">
              <div className="hahome-card-head">
                <h2 id="quick-note-heading">
                  <FileText size={17} />
                  <span>Ghi chú nhanh</span>
                </h2>
                {noteSaved && <span className="note-saved-badge">Đã lưu</span>}
              </div>

              <textarea
                className="hahome-note-input"
                placeholder="Viết ghi chú..."
                value={note}
                onChange={(event) => setNote(event.target.value)}
                rows={4}
              />

              <div className="hahome-note-footer">
                <div className="note-tools">
                  <button
                    type="button"
                    className="icon-button note-tool-btn"
                    title="Thêm mục kiểm tra"
                    aria-label="Thêm mục kiểm tra"
                    onClick={() => setNote((prev) => `${prev}${prev ? '\n' : ''}- [ ] `)}
                  >
                    <CheckSquare size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-button note-tool-btn"
                    title="Thêm danh sách"
                    aria-label="Thêm danh sách"
                    onClick={() => setNote((prev) => `${prev}${prev ? '\n' : ''}- `)}
                  >
                    <List size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-button note-tool-btn"
                    title="Thêm thẻ"
                    aria-label="Thêm thẻ"
                    onClick={() => setNote((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}#`)}
                  >
                    <Hash size={15} />
                  </button>
                </div>

                <button type="button" className="hahome-save-btn" onClick={saveNote}>
                  <Send size={14} />
                  <span>Lưu</span>
                </button>
              </div>
            </section>

            <section className="panel hahome-todo-card" aria-labelledby="todo-heading">
              <div className="hahome-card-head">
                <h2 id="todo-heading">
                  <CheckSquare size={17} />
                  <span>Việc cần làm</span>
                </h2>
                <Link className="hahome-pill-action" to="/planner">
                  <span>Xem tất cả</span>
                  <ArrowRight size={14} />
                </Link>
              </div>

              {legacyTodos.length > 0 && (
                <div className="notice" style={{ marginBottom: 10, fontSize: '0.82rem' }}>
                  <span>Tìm thấy {legacyTodos.length} việc cũ trên trình duyệt. </span>
                  <button
                    type="button"
                    className="link-btn"
                    disabled={importingLegacy}
                    onClick={() => void importLegacyTodos()}
                  >
                    {importingLegacy ? 'Đang nhập…' : 'Nhập vào Kế hoạch'}
                  </button>
                  {' · '}
                  <button type="button" className="link-btn" onClick={dismissLegacyTodos}>
                    Bỏ qua
                  </button>
                </div>
              )}

              {todoError && (
                <p className="notice notice-error" role="alert" style={{ marginBottom: 10 }}>
                  {todoError}
                </p>
              )}

              {todoLoading && !todayPlan ? (
                <p className="muted" style={{ fontSize: '0.86rem' }}>
                  Đang tải việc hôm nay…
                </p>
              ) : (todayPlan?.tasks?.length ?? 0) === 0 && (todayPlan?.overdue?.length ?? 0) === 0 ? (
                <p className="muted" style={{ fontSize: '0.86rem' }}>
                  Chưa có việc nào cho hôm nay.
                </p>
              ) : (
                <ul className="hahome-todo-list">
                  {[...(todayPlan?.overdue ?? []), ...(todayPlan?.tasks ?? [])].slice(0, 8).map((task) => {
                    const isDone = task.status === 'DONE';
                    return (
                      <li key={task.id} className={isDone ? 'is-done' : undefined}>
                        <label>
                          <input
                            type="checkbox"
                            checked={isDone}
                            disabled={task.status === 'CANCELLED'}
                            onChange={() => void toggleTodoTask(task)}
                          />
                          <span>
                            {task.title}
                            {task.overdue ? ' (Quá hạn)' : ''}
                          </span>
                        </label>
                        <button
                          type="button"
                          className="todo-delete"
                          aria-label={`Xóa ${task.title}`}
                          onClick={() => void removeTodoTask(task)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {addingTodo ? (
                <form
                  className="todo-add-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void addTodo();
                  }}
                >
                  <input
                    type="text"
                    maxLength={255}
                    placeholder="Nhập việc cần làm..."
                    value={newTodoText}
                    onChange={(event) => setNewTodoText(event.target.value)}
                    disabled={creatingTodo}
                    autoFocus
                  />
                  <button type="submit" className="hahome-save-btn" disabled={creatingTodo || !newTodoText.trim()}>
                    {creatingTodo ? 'Đang thêm…' : 'Thêm'}
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  className="todo-add-trigger"
                  onClick={() => setAddingTodo(true)}
                >
                  <Plus size={15} />
                  <span>Thêm việc</span>
                </button>
              )}
            </section>
          </div>
        </div>

        <aside className="hahome-rail">
          <section className="panel" aria-labelledby="system-health-heading">
            <div className="hahome-card-head">
              <h2 id="system-health-heading">
                <Activity size={17} />
                <span>Trạng thái hệ thống</span>
              </h2>
              <button
                type="button"
                className="hahome-text-link"
                disabled={checking}
                onClick={() => {
                  setApiHealth(null);
                  setDbHealth(null);
                  setAttempt((value) => value + 1);
                }}
              >
                <span>{checking ? 'Đang kiểm tra' : 'Kiểm tra lại'}</span>
                <ArrowRight size={14} />
              </button>
            </div>

            <div className="hahome-health-list">
              <HealthRow name="Backend API" icon={Server} health={apiHealth} />
              <HealthRow name="Neon Database" icon={Database} health={dbHealth} />
            </div>
          </section>

          <section className="panel" aria-labelledby="notifications-heading">
            <div className="hahome-card-head">
              <h2 id="notifications-heading">
                <Bell size={17} />
                <span>Thông báo</span>
              </h2>
            </div>

            <ul className="hahome-notice-list">
              <li>
                <span className="notice-badge is-green" aria-hidden="true">
                  <CheckCircle2 size={16} />
                </span>
                <div>
                  <strong>Đăng nhập thành công</strong>
                  <span>
                    {user.lastLoginAt ? loginTimeFormat.format(new Date(user.lastLoginAt)) : 'Phiên hiện tại'}
                  </span>
                </div>
              </li>
              <li>
                <span className="notice-badge is-amber" aria-hidden="true">
                  <KeyRound size={16} />
                </span>
                <div>
                  <strong>Phiên JWT đang hoạt động</strong>
                  <span>Tài khoản {user.email}</span>
                </div>
              </li>
              <li>
                <span className="notice-badge is-blue" aria-hidden="true">
                  <RefreshCw size={16} />
                </span>
                <div>
                  <strong>Hệ thống hoạt động ổn định</strong>
                  <span>Sẵn sàng đồng bộ dữ liệu</span>
                </div>
              </li>
            </ul>
          </section>
        </aside>
      </div>
    </main>
  );
}
