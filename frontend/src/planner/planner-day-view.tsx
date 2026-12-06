import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckSquare,
  Clock,
  Copy,
  Edit3,
  MoreVertical,
  Plus,
  Target,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { DayResponse, PlannerTask } from './planner-api';
import {
  CategoryIcon,
  OverdueTag,
  PriorityBadge,
  ProgressRing,
  RecurrenceTag,
  TaskCheckbox,
} from './planner-primitives';
import {
  addDays,
  formatDayHeading,
  formatTimeRange,
  matchesPlannerFilters,
  todayIsoDate,
  type PlannerFilterState,
} from './planner-utils';

interface PlannerDayViewProps {
  date: string;
  data: DayResponse | null;
  loading: boolean;
  error: string;
  filters: PlannerFilterState;
  onRetry: () => void;
  onQuickCreate: (plannedDate: string, title: string) => Promise<void>;
  onToggleStatus: (task: PlannerTask) => void;
  onOpenTask: (taskId: string) => void;
  onEditTask: (task: PlannerTask) => void;
  onMoveTask: (task: PlannerTask, targetDate: string) => void;
  onDuplicateTask: (task: PlannerTask) => void;
  onDeleteTask: (task: PlannerTask) => void;
  onReorderTasks: (plannedDate: string, ids: string[]) => void;
  onSaveDailyPlan: (
    date: string,
    payload: { mainFocus?: string | null; dailyNote?: string | null; reflection?: string | null },
  ) => Promise<void>;
}

export function PlannerDayView({
  date,
  data,
  loading,
  error,
  filters,
  onRetry,
  onQuickCreate,
  onToggleStatus,
  onOpenTask,
  onEditTask,
  onMoveTask,
  onDuplicateTask,
  onDeleteTask,
  onReorderTasks,
  onSaveDailyPlan,
}: PlannerDayViewProps) {
  const [quickTitle, setQuickTitle] = useState('');
  const [creating, setCreating] = useState(false);

  const [mainFocus, setMainFocus] = useState('');
  const [dailyNote, setDailyNote] = useState('');
  const [reflection, setReflection] = useState('');
  const [savingPlan, setSavingPlan] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [showCompleted, setShowCompleted] = useState(true);
  const [showCancelled, setShowCancelled] = useState(false);
  const [openMenuTaskId, setOpenMenuTaskId] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenuTaskId) return;
    function handleOutside(event: PointerEvent) {
      if (menuContainerRef.current && !menuContainerRef.current.contains(event.target as Node)) {
        setOpenMenuTaskId(null);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpenMenuTaskId(null);
    }
    window.addEventListener('pointerdown', handleOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      window.removeEventListener('pointerdown', handleOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [openMenuTaskId]);

  useEffect(() => {
    setMainFocus(data?.dailyPlan?.mainFocus ?? '');
    setDailyNote(data?.dailyPlan?.dailyNote ?? '');
    setReflection(data?.dailyPlan?.reflection ?? '');
    setSavingPlan('idle');
  }, [date, data?.dailyPlan?.mainFocus, data?.dailyPlan?.dailyNote, data?.dailyPlan?.reflection]);

  async function handleQuickAdd(event: React.FormEvent) {
    event.preventDefault();
    const title = quickTitle.trim();
    if (!title || creating) return;
    setCreating(true);
    try {
      await onQuickCreate(date, title);
      setQuickTitle('');
    } finally {
      setCreating(false);
    }
  }

  async function handleSaveField(patch: { mainFocus?: string | null; dailyNote?: string | null; reflection?: string | null }) {
    setSavingPlan('saving');
    try {
      await onSaveDailyPlan(date, patch);
      setSavingPlan('saved');
    } catch {
      setSavingPlan('error');
    }
  }

  if (loading && !data) {
    return (
      <div className="planner-state-card" role="status">
        Đang tải kế hoạch ngày…
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="planner-state-card is-error" role="alert">
        <p>{error}</p>
        <button type="button" className="planner-btn planner-btn-secondary" onClick={onRetry}>
          Thử lại
        </button>
      </div>
    );
  }

  const tasks = (data?.tasks ?? []).filter((t) => matchesPlannerFilters(t, filters));
  const activeTasks = tasks.filter((t) => t.status === 'TODO' || t.status === 'IN_PROGRESS');
  const doneTasks = tasks.filter((t) => t.status === 'DONE');
  const cancelledTasks = tasks.filter((t) => t.status === 'CANCELLED');
  const progress = data?.progress ?? { total: 0, done: 0, inProgress: 0, overdue: 0, cancelled: 0, completionRate: null };
  const isToday = date === todayIsoDate();

  function moveWithinDay(taskId: string, direction: -1 | 1) {
    const allIds = (data?.tasks ?? []).map((t) => t.id);
    const index = allIds.indexOf(taskId);
    const targetIndex = index + direction;
    if (index < 0 || targetIndex < 0 || targetIndex >= allIds.length) return;
    const nextIds = [...allIds];
    const [removed] = nextIds.splice(index, 1);
    nextIds.splice(targetIndex, 0, removed);
    onReorderTasks(date, nextIds);
  }

  function renderTaskRow(task: PlannerTask, allowReorder: boolean) {
    const timeText = formatTimeRange(task.startTime, task.endTime);
    const isDone = task.status === 'DONE';
    const isCancelled = task.status === 'CANCELLED';

    return (
      <div
        key={task.id}
        className={`planner-task-row${isDone ? ' is-done' : ''}${isCancelled ? ' is-cancelled' : ''}${task.overdue ? ' is-overdue' : ''}`}
        onClick={() => onOpenTask(task.id)}
      >
        <TaskCheckbox
          status={task.status}
          onToggle={() => onToggleStatus(task)}
          label={`Cập nhật trạng thái ${task.title}`}
        />

        <div className="planner-task-main">
          <div className="planner-task-title-line">
            <span className="planner-task-title">{task.title}</span>
            {task.recurrenceId && <RecurrenceTag />}
            {task.overdue && <OverdueTag />}
          </div>

          <div className="planner-task-meta">
            <PriorityBadge priority={task.priority} />
            {task.category && (
              <span
                className="planner-category-chip"
                style={{ '--cat-color': task.category.color } as React.CSSProperties}
              >
                <span className="planner-category-dot" />
                <CategoryIcon name={task.category.icon} size={12} />
                <span>{task.category.name}</span>
              </span>
            )}
            {timeText && (
              <span className="planner-meta-item">
                <Clock size={12} aria-hidden="true" />
                <span>{timeText}</span>
              </span>
            )}
            {task.checklist.total > 0 && (
              <span className="planner-meta-item">
                <CheckSquare size={12} aria-hidden="true" />
                <span>
                  {task.checklist.done}/{task.checklist.total}
                </span>
              </span>
            )}
          </div>
        </div>

        <div
          className="planner-task-menu-wrap"
          ref={openMenuTaskId === task.id ? menuContainerRef : undefined}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="planner-icon-btn"
            aria-label={`Tùy chọn cho ${task.title}`}
            aria-expanded={openMenuTaskId === task.id}
            onClick={() => setOpenMenuTaskId((prev) => (prev === task.id ? null : task.id))}
          >
            <MoreVertical size={16} />
          </button>

          {openMenuTaskId === task.id && (
            <div className="planner-task-dropdown" role="menu">
              {allowReorder && (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenuTaskId(null);
                      moveWithinDay(task.id, -1);
                    }}
                  >
                    <ArrowUp size={14} />
                    <span>Đưa lên</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenuTaskId(null);
                      moveWithinDay(task.id, 1);
                    }}
                  >
                    <ArrowDown size={14} />
                    <span>Đưa xuống</span>
                  </button>
                </>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenuTaskId(null);
                  onMoveTask(task, addDays(date, 1));
                }}
              >
                <ArrowRight size={14} />
                <span>Chuyển sang ngày mai</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenuTaskId(null);
                  onDuplicateTask(task);
                }}
              >
                <Copy size={14} />
                <span>Nhân bản</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenuTaskId(null);
                  onEditTask(task);
                }}
              >
                <Edit3 size={14} />
                <span>Chỉnh sửa</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="is-danger"
                onClick={() => {
                  setOpenMenuTaskId(null);
                  onDeleteTask(task);
                }}
              >
                <Trash2 size={14} />
                <span>Xóa công việc</span>
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="planner-day-layout">
      <div className="planner-day-primary">
        <section className="planner-panel planner-day-summary">
          <div className="planner-day-summary-head">
            <div>
              <div className="planner-day-eyebrow">
                {isToday ? <span className="planner-today-pill">Hôm nay</span> : <span>Kế hoạch ngày</span>}
                {progress.overdue > 0 && <span className="planner-overdue-count">{progress.overdue} quá hạn</span>}
              </div>
              <h2>{formatDayHeading(date)}</h2>
            </div>
            <div className="planner-day-progress-box">
              <ProgressRing progress={progress} size={42} strokeWidth={3.5} />
              <div>
                <strong>{progress.completionRate !== null ? `${progress.completionRate}%` : '—'}</strong>
                <small>
                  {progress.done}/{progress.total} việc xong
                </small>
              </div>
            </div>
          </div>

          <div className="planner-focus-box">
            <label htmlFor="planner-day-focus" className="planner-focus-label">
              <Target size={15} aria-hidden="true" />
              <span>Trọng tâm ngày</span>
            </label>
            <div className="planner-focus-input-row">
              <input
                id="planner-day-focus"
                type="text"
                maxLength={300}
                value={mainFocus}
                placeholder="Điều quan trọng nhất cần hoàn thành hôm nay..."
                onChange={(e) => setMainFocus(e.target.value)}
                onBlur={() => {
                  const trimmed = mainFocus.trim();
                  if (trimmed !== (data?.dailyPlan?.mainFocus ?? '')) {
                    void handleSaveField({ mainFocus: trimmed || null });
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur();
                  }
                }}
              />
            </div>
          </div>

          <form className="planner-quick-add" onSubmit={handleQuickAdd}>
            <Plus size={16} className="planner-quick-add-icon" aria-hidden="true" />
            <input
              type="text"
              maxLength={255}
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder="Thêm nhanh công việc cho ngày này rồi nhấn Enter…"
              disabled={creating}
            />
            <button type="submit" className="planner-btn planner-btn-primary" disabled={creating || !quickTitle.trim()}>
              {creating ? 'Đang thêm…' : 'Thêm'}
            </button>
          </form>
        </section>

        <section className="planner-panel planner-task-groups">
          <div className="planner-group-section">
            <div className="planner-group-header">
              <h3>Cần thực hiện ({activeTasks.length})</h3>
            </div>
            {activeTasks.length === 0 ? (
              <div className="planner-empty-inline">
                {tasks.length === 0
                  ? 'Chưa có công việc nào trong ngày này. Thêm một việc ở phía trên để bắt đầu.'
                  : 'Không có công việc đang mở khớp với bộ lọc hiện tại.'}
              </div>
            ) : (
              <div className="planner-task-list">{activeTasks.map((task) => renderTaskRow(task, true))}</div>
            )}
          </div>

          {doneTasks.length > 0 && (
            <div className="planner-group-section">
              <button
                type="button"
                className="planner-group-toggle"
                onClick={() => setShowCompleted((v) => !v)}
                aria-expanded={showCompleted}
              >
                <span>Đã hoàn thành ({doneTasks.length})</span>
                <small>{showCompleted ? 'Thu gọn' : 'Mở rộng'}</small>
              </button>
              {showCompleted && (
                <div className="planner-task-list">{doneTasks.map((task) => renderTaskRow(task, false))}</div>
              )}
            </div>
          )}

          {cancelledTasks.length > 0 && (
            <div className="planner-group-section">
              <button
                type="button"
                className="planner-group-toggle"
                onClick={() => setShowCancelled((v) => !v)}
                aria-expanded={showCancelled}
              >
                <span>Đã hủy ({cancelledTasks.length})</span>
                <small>{showCancelled ? 'Thu gọn' : 'Mở rộng'}</small>
              </button>
              {showCancelled && (
                <div className="planner-task-list">{cancelledTasks.map((task) => renderTaskRow(task, false))}</div>
              )}
            </div>
          )}
        </section>
      </div>

      <aside className="planner-day-aside">
        <section className="planner-panel planner-journal-card">
          <div className="planner-journal-head">
            <h3>Ghi chú & Tổng kết</h3>
            <span className="planner-save-indicator">
              {savingPlan === 'saving'
                ? 'Đang lưu…'
                : savingPlan === 'saved'
                  ? 'Đã lưu'
                  : savingPlan === 'error'
                    ? 'Lỗi khi lưu'
                    : ''}
            </span>
          </div>

          <div className="planner-field">
            <label htmlFor="planner-daily-note">Ghi chú ngày</label>
            <textarea
              id="planner-daily-note"
              rows={5}
              maxLength={5000}
              value={dailyNote}
              placeholder="Ghi chú nhanh, ý tưởng hoặc bối cảnh cho ngày này…"
              onChange={(e) => setDailyNote(e.target.value)}
              onBlur={() => {
                const trimmed = dailyNote.trim();
                if (trimmed !== (data?.dailyPlan?.dailyNote ?? '')) {
                  void handleSaveField({ dailyNote: trimmed || null });
                }
              }}
            />
          </div>

          <div className="planner-field">
            <label htmlFor="planner-daily-reflection">Tổng kết cuối ngày</label>
            <textarea
              id="planner-daily-reflection"
              rows={5}
              maxLength={5000}
              value={reflection}
              placeholder="Hôm nay bạn đã làm tốt điều gì? Cần điều chỉnh gì cho ngày mai?"
              onChange={(e) => setReflection(e.target.value)}
              onBlur={() => {
                const trimmed = reflection.trim();
                if (trimmed !== (data?.dailyPlan?.reflection ?? '')) {
                  void handleSaveField({ reflection: trimmed || null });
                }
              }}
            />
          </div>

          <button
            type="button"
            className="planner-btn planner-btn-secondary planner-journal-save-btn"
            onClick={() =>
              void handleSaveField({
                mainFocus: mainFocus.trim() || null,
                dailyNote: dailyNote.trim() || null,
                reflection: reflection.trim() || null,
              })
            }
          >
            Lưu ghi chú ngày
          </button>
        </section>
      </aside>
    </div>
  );
}
