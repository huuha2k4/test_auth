import {
  ArrowDown,
  ArrowUp,
  Bell,
  Calendar,
  Check,
  CheckSquare,
  Copy,
  Pause,
  Play,
  Plus,
  Repeat,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../api';
import {
  createRecurrence,
  createReminder,
  createSubtask,
  deleteRecurrence,
  deleteReminder,
  deleteSubtask,
  deleteTask,
  duplicateTask,
  getTaskDetail,
  moveTask,
  reorderSubtasks,
  updateRecurrence,
  updateSubtask,
  updateTask,
  type Frequency,
  type PlannerCategory,
  type PlannerTaskDetail,
  type TaskPriority,
  type TaskStatus,
} from './planner-api';
import { OverdueTag, PriorityBadge, StatusBadge } from './planner-primitives';
import {
  FREQUENCY_OPTIONS,
  PRIORITY_OPTIONS,
  STATUS_OPTIONS,
  WEEKDAY_OPTIONS,
  formatClock,
  formatDateTimeLabel,
  formatDateTimeLocalValue,
  reminderStatusLabel,
} from './planner-utils';

interface PlannerTaskDrawerProps {
  taskId: string | null;
  categories: PlannerCategory[];
  onClose: () => void;
  onChanged: (affectedDates: string[]) => void;
}

export function PlannerTaskDrawer({ taskId, categories, onClose, onChanged }: PlannerTaskDrawerProps) {
  const [detail, setDetail] = useState<PlannerTaskDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [plannedDate, setPlannedDate] = useState('');
  const [status, setStatus] = useState<TaskStatus>('TODO');
  const [priority, setPriority] = useState<TaskPriority>('MEDIUM');
  const [categoryId, setCategoryId] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [dueAtLocal, setDueAtLocal] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);

  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [addingSubtask, setAddingSubtask] = useState(false);

  const [showRecurrenceForm, setShowRecurrenceForm] = useState(false);
  const [recFreq, setRecFreq] = useState<Frequency>('WEEKLY');
  const [recInterval, setRecInterval] = useState(1);
  const [recDays, setRecDays] = useState<number[]>([]);
  const [recEndDate, setRecEndDate] = useState('');
  const [savingRecurrence, setSavingRecurrence] = useState(false);

  const [newReminderLocal, setNewReminderLocal] = useState('');
  const [savingReminder, setSavingReminder] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState(false);

  const syncForm = useCallback((task: PlannerTaskDetail) => {
    setTitle(task.title);
    setDescription(task.description ?? '');
    setPlannedDate(task.plannedDate);
    setStatus(task.status);
    setPriority(task.priority);
    setCategoryId(task.categoryId ?? '');
    setStartTime(formatClock(task.startTime));
    setEndTime(formatClock(task.endTime));
    setDueAtLocal(formatDateTimeLocalValue(task.dueAt));

    if (task.recurrence) {
      setRecFreq(task.recurrence.frequency);
      setRecInterval(task.recurrence.repeatInterval);
      setRecDays(task.recurrence.daysOfWeek ?? []);
      setRecEndDate(task.recurrence.endDate ?? '');
    } else {
      setRecFreq('WEEKLY');
      setRecInterval(1);
      setRecDays([]);
      setRecEndDate('');
    }
  }, []);

  const fetchDetail = useCallback(
    async (id: string, signal?: AbortSignal) => {
      setLoading(true);
      setError('');
      setActionError('');
      try {
        const loaded = await getTaskDetail(id, signal);
        if (signal?.aborted) return;
        setDetail(loaded);
        syncForm(loaded);
      } catch (err) {
        if (signal?.aborted) return;
        setError(errorMessage(err));
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [syncForm],
  );

  useEffect(() => {
    if (!taskId) {
      setDetail(null);
      setConfirmDelete(false);
      setShowRecurrenceForm(false);
      return;
    }
    const controller = new AbortController();
    void fetchDetail(taskId, controller.signal);
    return () => controller.abort();
  }, [taskId, fetchDetail]);

  if (!taskId) return null;

  async function handleSaveMeta(event: React.FormEvent) {
    event.preventDefault();
    if (!detail) return;
    if (!title.trim()) {
      setActionError('Tiêu đề công việc không được để trống.');
      return;
    }
    if (startTime && endTime && endTime < startTime) {
      setActionError('Giờ kết thúc phải lớn hơn hoặc bằng giờ bắt đầu.');
      return;
    }
    setSavingMeta(true);
    setActionError('');
    try {
      const oldDate = detail.plannedDate;
      await updateTask(detail.id, {
        title: title.trim(),
        description: description.trim() || null,
        plannedDate,
        status,
        priority,
        categoryId: categoryId || null,
        startTime: startTime || null,
        endTime: endTime || null,
        dueAt: dueAtLocal ? new Date(dueAtLocal).toISOString() : null,
      });
      await fetchDetail(detail.id);
      onChanged([oldDate, plannedDate]);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setSavingMeta(false);
    }
  }

  async function handleAddSubtask(event: React.FormEvent) {
    event.preventDefault();
    if (!detail || !newSubtaskTitle.trim() || addingSubtask) return;
    setAddingSubtask(true);
    setActionError('');
    try {
      await createSubtask(detail.id, newSubtaskTitle.trim());
      setNewSubtaskTitle('');
      await fetchDetail(detail.id);
      onChanged([detail.plannedDate]);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setAddingSubtask(false);
    }
  }

  async function handleToggleSubtask(subtaskId: string, nextCompleted: boolean) {
    if (!detail) return;
    setActionError('');
    try {
      await updateSubtask(subtaskId, { isCompleted: nextCompleted });
      await fetchDetail(detail.id);
      onChanged([detail.plannedDate]);
    } catch (err) {
      setActionError(errorMessage(err));
    }
  }

  async function handleDeleteSubtask(subtaskId: string) {
    if (!detail) return;
    setActionError('');
    try {
      await deleteSubtask(subtaskId);
      await fetchDetail(detail.id);
      onChanged([detail.plannedDate]);
    } catch (err) {
      setActionError(errorMessage(err));
    }
  }

  async function handleReorderSubtask(subtaskId: string, direction: -1 | 1) {
    if (!detail) return;
    const ids = detail.subtasks.map((s) => s.id);
    const idx = ids.indexOf(subtaskId);
    const target = idx + direction;
    if (idx < 0 || target < 0 || target >= ids.length) return;
    const next = [...ids];
    const [removed] = next.splice(idx, 1);
    next.splice(target, 0, removed);
    try {
      await reorderSubtasks(detail.id, next);
      await fetchDetail(detail.id);
    } catch (err) {
      setActionError(errorMessage(err));
    }
  }

  async function handleSaveRecurrence() {
    if (!detail) return;
    if (recEndDate && recEndDate < detail.plannedDate) {
      setActionError('Ngày kết thúc lặp lại phải từ ngày thực hiện trở đi.');
      return;
    }
    setSavingRecurrence(true);
    setActionError('');
    try {
      if (detail.recurrence) {
        await updateRecurrence(detail.recurrence.id, {
          frequency: recFreq,
          repeatInterval: Math.max(1, Math.min(365, recInterval)),
          daysOfWeek: recFreq === 'WEEKLY' && recDays.length > 0 ? recDays : null,
          endDate: recEndDate || null,
        });
      } else {
        await createRecurrence({
          taskId: detail.id,
          frequency: recFreq,
          repeatInterval: Math.max(1, Math.min(365, recInterval)),
          daysOfWeek: recFreq === 'WEEKLY' && recDays.length > 0 ? recDays : null,
          endDate: recEndDate || null,
        });
      }
      setShowRecurrenceForm(false);
      await fetchDetail(detail.id);
      onChanged([detail.plannedDate]);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setSavingRecurrence(false);
    }
  }

  async function handleToggleRecurrenceActive() {
    if (!detail?.recurrence) return;
    setActionError('');
    try {
      await updateRecurrence(detail.recurrence.id, { isActive: !detail.recurrence.isActive });
      await fetchDetail(detail.id);
    } catch (err) {
      setActionError(errorMessage(err));
    }
  }

  async function handleDeleteRecurrence() {
    if (!detail?.recurrence) return;
    setActionError('');
    try {
      await deleteRecurrence(detail.recurrence.id);
      setShowRecurrenceForm(false);
      await fetchDetail(detail.id);
      onChanged([detail.plannedDate]);
    } catch (err) {
      setActionError(errorMessage(err));
    }
  }

  async function handleAddReminder(isoString: string) {
    if (!detail) return;
    const timestamp = new Date(isoString).getTime();
    if (Number.isNaN(timestamp) || timestamp <= Date.now()) {
      setActionError('Thời gian nhắc nhở phải nằm trong tương lai.');
      return;
    }
    setSavingReminder(true);
    setActionError('');
    try {
      await createReminder({
        taskId: detail.id,
        remindAt: new Date(isoString).toISOString(),
        channel: 'IN_APP',
      });
      setNewReminderLocal('');
      await fetchDetail(detail.id);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setSavingReminder(false);
    }
  }

  async function handleDeleteReminder(reminderId: string) {
    if (!detail) return;
    setActionError('');
    try {
      await deleteReminder(reminderId);
      await fetchDetail(detail.id);
    } catch (err) {
      setActionError(errorMessage(err));
    }
  }

  async function handleQuickDuplicate() {
    if (!detail) return;
    try {
      await duplicateTask(detail.id);
      onChanged([detail.plannedDate]);
      onClose();
    } catch (err) {
      setActionError(errorMessage(err));
    }
  }

  async function handleQuickMoveTomorrow() {
    if (!detail) return;
    const d = new Date(`${detail.plannedDate}T12:00:00`);
    d.setDate(d.getDate() + 1);
    const tomorrow = d.toISOString().slice(0, 10);
    try {
      await moveTask(detail.id, tomorrow);
      onChanged([detail.plannedDate, tomorrow]);
      await fetchDetail(detail.id);
    } catch (err) {
      setActionError(errorMessage(err));
    }
  }

  async function handleDeleteTask() {
    if (!detail) return;
    try {
      await deleteTask(detail.id);
      onChanged([detail.plannedDate]);
      onClose();
    } catch (err) {
      setActionError(errorMessage(err));
    }
  }

  function presetFutureIso(minutesFromNow: number): string {
    return new Date(Date.now() + minutesFromNow * 60_000).toISOString();
  }

  function presetTomorrowMorningIso(): string {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(8, 0, 0, 0);
    return d.toISOString();
  }

  const checklistDone = detail?.subtasks.filter((s) => s.isCompleted).length ?? 0;
  const checklistTotal = detail?.subtasks.length ?? 0;
  const checklistRate = checklistTotal > 0 ? Math.round((checklistDone / checklistTotal) * 100) : 0;

  return (
    <div className="planner-drawer-backdrop" onClick={onClose}>
      <aside
        className="planner-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Chi tiết công việc"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="planner-drawer-header">
          <div className="planner-drawer-badges">
            {detail && <StatusBadge status={detail.status} />}
            {detail && <PriorityBadge priority={detail.priority} />}
            {detail?.overdue && <OverdueTag />}
          </div>
          <button type="button" className="planner-icon-btn" onClick={onClose} aria-label="Đóng chi tiết">
            <X size={18} />
          </button>
        </div>

        {loading && !detail ? (
          <div className="planner-drawer-state">Đang tải chi tiết công việc…</div>
        ) : error && !detail ? (
          <div className="planner-drawer-state is-error">
            <p>{error}</p>
            <button type="button" className="planner-btn planner-btn-secondary" onClick={() => void fetchDetail(taskId)}>
              Thử lại
            </button>
          </div>
        ) : detail ? (
          <div className="planner-drawer-body">
            {actionError && (
              <div className="planner-inline-alert is-error" role="alert">
                {actionError}
              </div>
            )}

            <form className="planner-drawer-section" onSubmit={handleSaveMeta}>
              <div className="planner-field">
                <label htmlFor="drawer-title">Tiêu đề</label>
                <input
                  id="drawer-title"
                  type="text"
                  maxLength={255}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>

              <div className="planner-form-grid-2">
                <div className="planner-field">
                  <label htmlFor="drawer-status">Trạng thái</label>
                  <select id="drawer-status" value={status} onChange={(e) => setStatus(e.target.value as TaskStatus)}>
                    {STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="planner-field">
                  <label htmlFor="drawer-priority">Ưu tiên</label>
                  <select
                    id="drawer-priority"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as TaskPriority)}
                  >
                    {PRIORITY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="planner-form-grid-2">
                <div className="planner-field">
                  <label htmlFor="drawer-date">Ngày thực hiện</label>
                  <input
                    id="drawer-date"
                    type="date"
                    value={plannedDate}
                    onChange={(e) => setPlannedDate(e.target.value)}
                  />
                </div>
                <div className="planner-field">
                  <label htmlFor="drawer-category">Danh mục</label>
                  <select id="drawer-category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                    <option value="">Không có danh mục</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="planner-form-grid-3">
                <div className="planner-field">
                  <label htmlFor="drawer-start">Bắt đầu</label>
                  <input id="drawer-start" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
                </div>
                <div className="planner-field">
                  <label htmlFor="drawer-end">Kết thúc</label>
                  <input id="drawer-end" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
                </div>
                <div className="planner-field">
                  <label htmlFor="drawer-due">Hạn chót</label>
                  <input
                    id="drawer-due"
                    type="datetime-local"
                    value={dueAtLocal}
                    onChange={(e) => setDueAtLocal(e.target.value)}
                  />
                </div>
              </div>

              <div className="planner-field">
                <label htmlFor="drawer-desc">Mô tả</label>
                <textarea
                  id="drawer-desc"
                  rows={3}
                  maxLength={4000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Thêm ghi chú chi tiết cho công việc…"
                />
              </div>

              <div className="planner-drawer-save-row">
                <button type="submit" className="planner-btn planner-btn-primary" disabled={savingMeta}>
                  {savingMeta ? 'Đang lưu…' : 'Lưu thông tin'}
                </button>
                <button type="button" className="planner-btn planner-btn-secondary" onClick={handleQuickMoveTomorrow}>
                  <Calendar size={14} />
                  <span>Dời sang mai</span>
                </button>
                <button type="button" className="planner-btn planner-btn-secondary" onClick={handleQuickDuplicate}>
                  <Copy size={14} />
                  <span>Nhân bản</span>
                </button>
              </div>
            </form>

            {/* Checklist Section */}
            <section className="planner-drawer-section">
              <div className="planner-section-head">
                <h4>
                  <CheckSquare size={15} aria-hidden="true" />
                  <span>Checklist ({checklistDone}/{checklistTotal})</span>
                </h4>
                {checklistTotal > 0 && <small>{checklistRate}%</small>}
              </div>

              {checklistTotal > 0 && (
                <div className="planner-progress-bar" aria-hidden="true">
                  <div className="planner-progress-bar-fill" style={{ width: `${checklistRate}%` }} />
                </div>
              )}

              <div className="planner-subtask-list">
                {detail.subtasks.map((sub) => (
                  <div key={sub.id} className={`planner-subtask-row${sub.isCompleted ? ' is-done' : ''}`}>
                    <button
                      type="button"
                      className={`planner-checkbox${sub.isCompleted ? ' is-done' : ''}`}
                      onClick={() => void handleToggleSubtask(sub.id, !sub.isCompleted)}
                      aria-label={`Đánh dấu bước ${sub.title}`}
                    >
                      {sub.isCompleted && <Check size={12} strokeWidth={3} />}
                    </button>
                    <span className="planner-subtask-title">{sub.title}</span>
                    <div className="planner-subtask-actions">
                      <button
                        type="button"
                        className="planner-icon-btn"
                        onClick={() => void handleReorderSubtask(sub.id, -1)}
                        aria-label="Đưa bước lên"
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        className="planner-icon-btn"
                        onClick={() => void handleReorderSubtask(sub.id, 1)}
                        aria-label="Đưa bước xuống"
                      >
                        <ArrowDown size={13} />
                      </button>
                      <button
                        type="button"
                        className="planner-icon-btn is-danger"
                        onClick={() => void handleDeleteSubtask(sub.id)}
                        aria-label="Xóa bước"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <form className="planner-inline-input-row" onSubmit={handleAddSubtask}>
                <input
                  type="text"
                  maxLength={255}
                  value={newSubtaskTitle}
                  onChange={(e) => setNewSubtaskTitle(e.target.value)}
                  placeholder="Thêm bước trong checklist…"
                  disabled={addingSubtask}
                />
                <button
                  type="submit"
                  className="planner-btn planner-btn-secondary"
                  disabled={addingSubtask || !newSubtaskTitle.trim()}
                >
                  <Plus size={14} />
                  <span>Thêm</span>
                </button>
              </form>
            </section>

            {/* Recurrence Section */}
            <section className="planner-drawer-section">
              <div className="planner-section-head">
                <h4>
                  <Repeat size={15} aria-hidden="true" />
                  <span>Lịch lặp lại</span>
                </h4>
                {!showRecurrenceForm && (
                  <button
                    type="button"
                    className="planner-text-btn"
                    onClick={() => setShowRecurrenceForm(true)}
                  >
                    {detail.recurrence ? 'Chỉnh sửa' : 'Thiết lập'}
                  </button>
                )}
              </div>

              {detail.recurrence && !showRecurrenceForm && (
                <div className="planner-recurrence-summary">
                  <div>
                    <strong>
                      {FREQUENCY_OPTIONS.find((f) => f.value === detail.recurrence?.frequency)?.label} (mỗi{' '}
                      {detail.recurrence.repeatInterval})
                    </strong>
                    <small>
                      Trạng thái: {detail.recurrence.isActive ? 'Đang hoạt động' : 'Đang tạm dừng'}
                      {detail.recurrence.endDate ? ` · Đến ${detail.recurrence.endDate}` : ''}
                    </small>
                  </div>
                  <div className="planner-recurrence-actions">
                    <button
                      type="button"
                      className="planner-btn planner-btn-secondary"
                      onClick={() => void handleToggleRecurrenceActive()}
                    >
                      {detail.recurrence.isActive ? <Pause size={13} /> : <Play size={13} />}
                      <span>{detail.recurrence.isActive ? 'Tạm dừng' : 'Tiếp tục'}</span>
                    </button>
                    <button
                      type="button"
                      className="planner-icon-btn is-danger"
                      onClick={() => void handleDeleteRecurrence()}
                      aria-label="Xóa lịch lặp"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              )}

              {showRecurrenceForm && (
                <div className="planner-recurrence-fields">
                  <div className="planner-form-grid-3">
                    <div className="planner-field">
                      <label htmlFor="drawer-rec-freq">Tần suất</label>
                      <select
                        id="drawer-rec-freq"
                        value={recFreq}
                        onChange={(e) => setRecFreq(e.target.value as Frequency)}
                      >
                        {FREQUENCY_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="planner-field">
                      <label htmlFor="drawer-rec-interval">Chu kỳ</label>
                      <input
                        id="drawer-rec-interval"
                        type="number"
                        min={1}
                        max={365}
                        value={recInterval}
                        onChange={(e) => setRecInterval(Number(e.target.value) || 1)}
                      />
                    </div>
                    <div className="planner-field">
                      <label htmlFor="drawer-rec-end">Kết thúc</label>
                      <input
                        id="drawer-rec-end"
                        type="date"
                        value={recEndDate}
                        onChange={(e) => setRecEndDate(e.target.value)}
                      />
                    </div>
                  </div>

                  {recFreq === 'WEEKLY' && (
                    <div className="planner-weekday-picker">
                      {WEEKDAY_OPTIONS.map((day) => (
                        <button
                          key={day.value}
                          type="button"
                          className={`planner-weekday-chip${recDays.includes(day.value) ? ' is-active' : ''}`}
                          onClick={() =>
                            setRecDays((prev) =>
                              prev.includes(day.value)
                                ? prev.filter((d) => d !== day.value)
                                : [...prev, day.value].sort((a, b) => a - b),
                            )
                          }
                        >
                          {day.short}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="planner-inline-btn-row">
                    <button
                      type="button"
                      className="planner-btn planner-btn-primary"
                      disabled={savingRecurrence}
                      onClick={() => void handleSaveRecurrence()}
                    >
                      {savingRecurrence ? 'Đang lưu…' : 'Lưu lịch lặp'}
                    </button>
                    <button
                      type="button"
                      className="planner-btn planner-btn-secondary"
                      onClick={() => setShowRecurrenceForm(false)}
                    >
                      Hủy
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* Reminders Section */}
            <section className="planner-drawer-section">
              <div className="planner-section-head">
                <h4>
                  <Bell size={15} aria-hidden="true" />
                  <span>Nhắc nhở IN_APP ({detail.reminders.length})</span>
                </h4>
              </div>

              <p className="planner-muted-note">
                Lịch nhắc được lưu trong hệ thống. Bộ lập lịch tự động hiện mặc định tắt trên máy chủ.
              </p>

              {detail.reminders.length > 0 && (
                <div className="planner-reminder-list">
                  {detail.reminders.map((rem) => (
                    <div key={rem.id} className="planner-reminder-row">
                      <div>
                        <strong>{formatDateTimeLabel(rem.remindAt)}</strong>
                        <small>
                          {reminderStatusLabel(rem.status)}
                          {rem.sentAt ? ` · Đã gửi lúc ${formatDateTimeLabel(rem.sentAt)}` : ''}
                        </small>
                      </div>
                      <button
                        type="button"
                        className="planner-icon-btn is-danger"
                        onClick={() => void handleDeleteReminder(rem.id)}
                        aria-label="Xóa nhắc nhở"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="planner-reminder-presets">
                <button
                  type="button"
                  className="planner-chip-btn"
                  disabled={savingReminder}
                  onClick={() => void handleAddReminder(presetFutureIso(15))}
                >
                  +15 phút
                </button>
                <button
                  type="button"
                  className="planner-chip-btn"
                  disabled={savingReminder}
                  onClick={() => void handleAddReminder(presetFutureIso(60))}
                >
                  +1 giờ
                </button>
                <button
                  type="button"
                  className="planner-chip-btn"
                  disabled={savingReminder}
                  onClick={() => void handleAddReminder(presetTomorrowMorningIso())}
                >
                  Sáng mai 08:00
                </button>
              </div>

              <div className="planner-inline-input-row">
                <input
                  type="datetime-local"
                  value={newReminderLocal}
                  onChange={(e) => setNewReminderLocal(e.target.value)}
                  aria-label="Chọn thời gian nhắc nhở"
                />
                <button
                  type="button"
                  className="planner-btn planner-btn-secondary"
                  disabled={savingReminder || !newReminderLocal}
                  onClick={() => void handleAddReminder(newReminderLocal)}
                >
                  Thêm nhắc
                </button>
              </div>
            </section>

            {/* Danger zone */}
            <section className="planner-drawer-section planner-drawer-danger">
              {!confirmDelete ? (
                <button
                  type="button"
                  className="planner-btn planner-btn-danger"
                  onClick={() => setConfirmDelete(true)}
                >
                  <Trash2 size={15} />
                  <span>Xóa công việc này</span>
                </button>
              ) : (
                <div className="planner-confirm-delete">
                  <span>Xác nhận xóa vĩnh viễn công việc này?</span>
                  <div className="planner-inline-btn-row">
                    <button type="button" className="planner-btn planner-btn-danger" onClick={() => void handleDeleteTask()}>
                      Xóa ngay
                    </button>
                    <button
                      type="button"
                      className="planner-btn planner-btn-secondary"
                      onClick={() => setConfirmDelete(false)}
                    >
                      Hủy
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>
        ) : null}
      </aside>
    </div>
  );
}
