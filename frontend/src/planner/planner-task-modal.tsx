import { ChevronDown, ChevronUp, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { errorMessage } from '../api';
import {
  createRecurrence,
  createReminder,
  createSubtask,
  createTask,
  updateTask,
  type Frequency,
  type PlannerCategory,
  type PlannerTask,
  type TaskPriority,
  type TaskStatus,
} from './planner-api';
import {
  FREQUENCY_OPTIONS,
  PRIORITY_OPTIONS,
  STATUS_OPTIONS,
  WEEKDAY_OPTIONS,
  formatClock,
  formatDateTimeLocalValue,
} from './planner-utils';

interface PlannerTaskModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialDate: string;
  task: PlannerTask | null;
  categories: PlannerCategory[];
  onClose: () => void;
  onSaved: (affectedDates: string[]) => void;
}

export function PlannerTaskModal({
  open,
  mode,
  initialDate,
  task,
  categories,
  onClose,
  onSaved,
}: PlannerTaskModalProps) {
  const [title, setTitle] = useState('');
  const [plannedDate, setPlannedDate] = useState(initialDate);
  const [categoryId, setCategoryId] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('MEDIUM');
  const [status, setStatus] = useState<TaskStatus>('TODO');

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [description, setDescription] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [dueAtLocal, setDueAtLocal] = useState('');

  // Create-only optional initial additions
  const [subtaskDrafts, setSubtaskDrafts] = useState<string[]>([]);
  const [newSubtask, setNewSubtask] = useState('');
  const [reminderLocal, setReminderLocal] = useState('');

  const [enableRecurrence, setEnableRecurrence] = useState(false);
  const [frequency, setFrequency] = useState<Frequency>('WEEKLY');
  const [repeatInterval, setRepeatInterval] = useState(1);
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([]);
  const [recurrenceEndDate, setRecurrenceEndDate] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (mode === 'edit' && task) {
      setTitle(task.title);
      setPlannedDate(task.plannedDate);
      setCategoryId(task.categoryId ?? '');
      setPriority(task.priority);
      setStatus(task.status);
      setDescription(task.description ?? '');
      setStartTime(formatClock(task.startTime));
      setEndTime(formatClock(task.endTime));
      setDueAtLocal(formatDateTimeLocalValue(task.dueAt));
      setShowAdvanced(
        Boolean(task.description || task.startTime || task.endTime || task.dueAt),
      );
    } else {
      setTitle('');
      setPlannedDate(initialDate);
      setCategoryId('');
      setPriority('MEDIUM');
      setStatus('TODO');
      setDescription('');
      setStartTime('');
      setEndTime('');
      setDueAtLocal('');
      setSubtaskDrafts([]);
      setNewSubtask('');
      setReminderLocal('');
      setEnableRecurrence(false);
      setFrequency('WEEKLY');
      setRepeatInterval(1);
      setDaysOfWeek([]);
      setRecurrenceEndDate('');
      setShowAdvanced(false);
    }
  }, [open, mode, task, initialDate]);

  if (!open) return null;

  function addDraftSubtask() {
    const trimmed = newSubtask.trim();
    if (!trimmed) return;
    setSubtaskDrafts((prev) => [...prev, trimmed]);
    setNewSubtask('');
  }

  function toggleWeekday(day: number) {
    setDaysOfWeek((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b)));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('Vui lòng nhập tiêu đề công việc.');
      return;
    }
    if (!plannedDate) {
      setError('Vui lòng chọn ngày thực hiện.');
      return;
    }
    if (startTime && endTime && endTime < startTime) {
      setError('Giờ kết thúc phải lớn hơn hoặc bằng giờ bắt đầu.');
      return;
    }
    if (reminderLocal) {
      const remindTime = new Date(reminderLocal).getTime();
      if (Number.isNaN(remindTime) || remindTime <= Date.now()) {
        setError('Thời gian nhắc nhở phải nằm trong tương lai.');
        return;
      }
    }
    if (enableRecurrence && recurrenceEndDate && recurrenceEndDate < plannedDate) {
      setError('Ngày kết thúc lặp lại phải từ ngày thực hiện trở đi.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const dueAtIso = dueAtLocal ? new Date(dueAtLocal).toISOString() : null;
      if (mode === 'edit' && task) {
        await updateTask(task.id, {
          title: trimmedTitle,
          plannedDate,
          categoryId: categoryId || null,
          priority,
          status,
          description: description.trim() || null,
          startTime: startTime || null,
          endTime: endTime || null,
          dueAt: dueAtIso,
        });
        onSaved([task.plannedDate, plannedDate]);
      } else {
        const created = await createTask({
          title: trimmedTitle,
          plannedDate,
          categoryId: categoryId || null,
          priority,
          status,
          description: description.trim() || null,
          startTime: startTime || null,
          endTime: endTime || null,
          dueAt: dueAtIso,
        });

        for (const subTitle of subtaskDrafts) {
          await createSubtask(created.id, subTitle);
        }

        if (reminderLocal) {
          await createReminder({
            taskId: created.id,
            remindAt: new Date(reminderLocal).toISOString(),
            channel: 'IN_APP',
          });
        }

        if (enableRecurrence) {
          await createRecurrence({
            taskId: created.id,
            frequency,
            repeatInterval: Math.max(1, Math.min(365, repeatInterval)),
            daysOfWeek: frequency === 'WEEKLY' && daysOfWeek.length > 0 ? daysOfWeek : null,
            endDate: recurrenceEndDate || null,
          });
        }

        onSaved([plannedDate]);
      }
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="planner-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="planner-task-modal-title">
      <div className="planner-modal">
        <div className="planner-modal-header">
          <h2 id="planner-task-modal-title">
            {mode === 'edit' ? 'Chỉnh sửa công việc' : 'Thêm công việc mới'}
          </h2>
          <button type="button" className="planner-icon-btn" onClick={onClose} aria-label="Đóng">
            <X size={18} />
          </button>
        </div>

        <form className="planner-modal-body" onSubmit={handleSubmit}>
          {error && (
            <div className="planner-inline-alert is-error" role="alert">
              {error}
            </div>
          )}

          <div className="planner-field">
            <label htmlFor="task-modal-title">Tiêu đề công việc *</label>
            <input
              id="task-modal-title"
              type="text"
              maxLength={255}
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Hoàn thiện báo cáo tuần..."
            />
          </div>

          <div className="planner-form-grid-2">
            <div className="planner-field">
              <label htmlFor="task-modal-date">Ngày thực hiện *</label>
              <input
                id="task-modal-date"
                type="date"
                required
                value={plannedDate}
                onChange={(e) => setPlannedDate(e.target.value)}
              />
            </div>

            <div className="planner-field">
              <label htmlFor="task-modal-priority">Mức ưu tiên</label>
              <select
                id="task-modal-priority"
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

          <div className={mode === 'edit' ? 'planner-form-grid-2' : undefined}>
            <div className="planner-field">
              <label htmlFor="task-modal-category">Danh mục</label>
              <select
                id="task-modal-category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                <option value="">Không có danh mục</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            {mode === 'edit' && (
              <div className="planner-field">
                <label htmlFor="task-modal-status">Trạng thái</label>
                <select
                  id="task-modal-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as TaskStatus)}
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <button
            type="button"
            className="planner-advanced-toggle"
            onClick={() => setShowAdvanced((v) => !v)}
            aria-expanded={showAdvanced}
          >
            <span>Tùy chọn nâng cao (thời gian, mô tả{mode === 'create' ? ', checklist, lặp lại, nhắc nhở' : ''})</span>
            {showAdvanced ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>

          {showAdvanced && (
            <div className="planner-advanced-section">
              <div className="planner-field">
                <label htmlFor="task-modal-desc">Mô tả chi tiết</label>
                <textarea
                  id="task-modal-desc"
                  rows={3}
                  maxLength={4000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ghi chú, đường dẫn tài liệu hoặc tiêu chí hoàn thành…"
                />
              </div>

              <div className="planner-form-grid-3">
                <div className="planner-field">
                  <label htmlFor="task-modal-start">Bắt đầu</label>
                  <input
                    id="task-modal-start"
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                  />
                </div>
                <div className="planner-field">
                  <label htmlFor="task-modal-end">Kết thúc</label>
                  <input
                    id="task-modal-end"
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                  />
                </div>
                <div className="planner-field">
                  <label htmlFor="task-modal-due">Hạn chót (Deadline)</label>
                  <input
                    id="task-modal-due"
                    type="datetime-local"
                    value={dueAtLocal}
                    onChange={(e) => setDueAtLocal(e.target.value)}
                  />
                </div>
              </div>

              {mode === 'create' && (
                <>
                  <div className="planner-field">
                    <label htmlFor="task-modal-subtask">Checklist ban đầu</label>
                    <div className="planner-inline-input-row">
                      <input
                        id="task-modal-subtask"
                        type="text"
                        maxLength={255}
                        value={newSubtask}
                        onChange={(e) => setNewSubtask(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addDraftSubtask();
                          }
                        }}
                        placeholder="Thêm bước nhỏ…"
                      />
                      <button type="button" className="planner-btn planner-btn-secondary" onClick={addDraftSubtask}>
                        <Plus size={14} />
                      </button>
                    </div>
                    {subtaskDrafts.length > 0 && (
                      <ul className="planner-draft-subtasks">
                        {subtaskDrafts.map((item, idx) => (
                          <li key={`${item}-${idx}`}>
                            <span>{item}</span>
                            <button
                              type="button"
                              className="planner-icon-btn"
                              onClick={() => setSubtaskDrafts((prev) => prev.filter((_, i) => i !== idx))}
                              aria-label="Xóa bước"
                            >
                              <Trash2 size={13} />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="planner-field">
                    <label htmlFor="task-modal-reminder">Nhắc nhở IN_APP</label>
                    <input
                      id="task-modal-reminder"
                      type="datetime-local"
                      value={reminderLocal}
                      onChange={(e) => setReminderLocal(e.target.value)}
                    />
                  </div>

                  <div className="planner-recurrence-box">
                    <label className="planner-checkbox-label">
                      <input
                        type="checkbox"
                        checked={enableRecurrence}
                        onChange={(e) => setEnableRecurrence(e.target.checked)}
                      />
                      <span>Lặp lại định kỳ</span>
                    </label>

                    {enableRecurrence && (
                      <div className="planner-recurrence-fields">
                        <div className="planner-form-grid-3">
                          <div className="planner-field">
                            <label htmlFor="task-modal-freq">Tần suất</label>
                            <select
                              id="task-modal-freq"
                              value={frequency}
                              onChange={(e) => setFrequency(e.target.value as Frequency)}
                            >
                              {FREQUENCY_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="planner-field">
                            <label htmlFor="task-modal-interval">Chu kỳ</label>
                            <input
                              id="task-modal-interval"
                              type="number"
                              min={1}
                              max={365}
                              value={repeatInterval}
                              onChange={(e) => setRepeatInterval(Number(e.target.value) || 1)}
                            />
                          </div>
                          <div className="planner-field">
                            <label htmlFor="task-modal-rec-end">Kết thúc lặp</label>
                            <input
                              id="task-modal-rec-end"
                              type="date"
                              value={recurrenceEndDate}
                              onChange={(e) => setRecurrenceEndDate(e.target.value)}
                            />
                          </div>
                        </div>

                        {frequency === 'WEEKLY' && (
                          <div className="planner-weekday-picker">
                            {WEEKDAY_OPTIONS.map((day) => (
                              <button
                                key={day.value}
                                type="button"
                                className={`planner-weekday-chip${daysOfWeek.includes(day.value) ? ' is-active' : ''}`}
                                onClick={() => toggleWeekday(day.value)}
                              >
                                {day.short}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          <div className="planner-modal-footer">
            <button type="button" className="planner-btn planner-btn-secondary" onClick={onClose} disabled={submitting}>
              Hủy
            </button>
            <button type="submit" className="planner-btn planner-btn-primary" disabled={submitting}>
              {submitting ? 'Đang lưu…' : mode === 'edit' ? 'Lưu thay đổi' : 'Tạo công việc'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
