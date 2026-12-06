import { CheckSquare, ChevronLeft, ChevronRight, Clock, Plus, Target } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { PlannerTask, WeekDay, WeekResponse } from './planner-api';
import { OverdueTag, ProgressRing, RecurrenceTag, TaskCheckbox } from './planner-primitives';
import {
  formatDayHeading,
  formatShortWeekday,
  formatTimeRange,
  matchesPlannerFilters,
  todayIsoDate,
  type PlannerFilterState,
} from './planner-utils';

interface PlannerWeekViewProps {
  selectedDate: string;
  data: WeekResponse | null;
  loading: boolean;
  error: string;
  filters: PlannerFilterState;
  onRetry: () => void;
  onPrevWeek: () => void;
  onNextWeek: () => void;
  onSelectDate: (date: string) => void;
  onOpenDayMode: (date: string) => void;
  onQuickCreate: (plannedDate: string, title: string) => Promise<void>;
  onToggleStatus: (task: PlannerTask) => void;
  onOpenTask: (taskId: string) => void;
  onMoveTask: (task: PlannerTask, targetDate: string) => void;
  onSaveMainFocus: (date: string, mainFocus: string | null) => Promise<void>;
}

export function PlannerWeekView({
  selectedDate,
  data,
  loading,
  error,
  filters,
  onRetry,
  onPrevWeek,
  onNextWeek,
  onSelectDate,
  onOpenDayMode,
  onQuickCreate,
  onToggleStatus,
  onOpenTask,
  onMoveTask,
  onSaveMainFocus,
}: PlannerWeekViewProps) {
  const [quickTitles, setQuickTitles] = useState<Record<string, string>>({});
  const [creatingDate, setCreatingDate] = useState<string | null>(null);
  const [focusDrafts, setFocusDrafts] = useState<Record<string, string>>({});
  const [draggingTask, setDraggingTask] = useState<PlannerTask | null>(null);
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    const next: Record<string, string> = {};
    for (const day of data.days) {
      next[day.date] = day.dailyPlan?.mainFocus ?? '';
    }
    setFocusDrafts(next);
  }, [data]);

  async function handleQuickAdd(date: string, event: React.FormEvent) {
    event.preventDefault();
    const title = (quickTitles[date] ?? '').trim();
    if (!title || creatingDate) return;
    setCreatingDate(date);
    try {
      await onQuickCreate(date, title);
      setQuickTitles((prev) => ({ ...prev, [date]: '' }));
    } finally {
      setCreatingDate(null);
    }
  }

  if (loading && !data) {
    return (
      <div className="planner-state-card" role="status">
        Đang tải kế hoạch tuần…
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

  const today = todayIsoDate();
  const days = data?.days ?? [];
  const weekProgress = data?.progress ?? {
    total: 0,
    done: 0,
    inProgress: 0,
    overdue: 0,
    cancelled: 0,
    completionRate: null,
  };

  function renderDayColumn(day: WeekDay, isMobileActivePanel = false) {
    const { weekday, dayNumber, fullDate } = formatShortWeekday(day.date);
    const isToday = day.date === today;
    const isSelected = day.date === selectedDate;
    const visibleTasks = day.tasks.filter((t) => matchesPlannerFilters(t, filters));
    const focusValue = focusDrafts[day.date] ?? '';

    return (
      <section
        key={day.date}
        className={`planner-week-col${isToday ? ' is-today' : ''}${isSelected ? ' is-selected' : ''}${dragOverDate === day.date ? ' is-drop-target' : ''}${isMobileActivePanel ? ' is-mobile-panel' : ''}`}
        onClick={() => {
          if (!isMobileActivePanel) onOpenDayMode(day.date);
        }}
        onDragOver={(e) => {
          if (!draggingTask) return;
          e.preventDefault();
          if (dragOverDate !== day.date) setDragOverDate(day.date);
        }}
        onDragLeave={() => {
          if (dragOverDate === day.date) setDragOverDate(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragOverDate(null);
          if (draggingTask && draggingTask.plannedDate !== day.date) {
            onMoveTask(draggingTask, day.date);
          }
          setDraggingTask(null);
        }}
      >
        <header className="planner-week-col-head">
          <button
            type="button"
            className="planner-week-day-btn"
            onClick={(e) => {
              e.stopPropagation();
              onOpenDayMode(day.date);
            }}
            title={`Mở chế độ Ngày (${fullDate})`}
          >
            <span className="planner-week-weekday">{weekday}</span>
            <span className="planner-week-date">{isMobileActivePanel ? formatDayHeading(day.date) : fullDate}</span>
          </button>
          <ProgressRing progress={day.progress} size={28} strokeWidth={2.8} />
        </header>

        <div className="planner-week-focus" onClick={(e) => e.stopPropagation()}>
          <Target size={13} aria-hidden="true" />
          <input
            type="text"
            maxLength={300}
            value={focusValue}
            placeholder="Trọng tâm ngày…"
            aria-label={`Trọng tâm ngày ${dayNumber}`}
            onChange={(e) => setFocusDrafts((prev) => ({ ...prev, [day.date]: e.target.value }))}
            onBlur={() => {
              const trimmed = focusValue.trim();
              if (trimmed !== (day.dailyPlan?.mainFocus ?? '')) {
                void onSaveMainFocus(day.date, trimmed || null);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
          />
        </div>

        <div className="planner-week-tasks">
          {visibleTasks.length === 0 ? (
            <div className="planner-week-empty">Trống</div>
          ) : (
            visibleTasks.map((task) => {
              const timeText = formatTimeRange(task.startTime, task.endTime);
              const isDone = task.status === 'DONE';
              const isCancelled = task.status === 'CANCELLED';
              return (
                <article
                  key={task.id}
                  draggable
                  onDragStart={() => setDraggingTask(task)}
                  onDragEnd={() => {
                    setDraggingTask(null);
                    setDragOverDate(null);
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenTask(task.id);
                  }}
                  className={`planner-week-card${isDone ? ' is-done' : ''}${isCancelled ? ' is-cancelled' : ''}${task.overdue ? ' is-overdue' : ''}`}
                  style={
                    task.category
                      ? ({ '--cat-accent': task.category.color } as React.CSSProperties)
                      : undefined
                  }
                >
                  <div className="planner-week-card-top">
                    <TaskCheckbox
                      status={task.status}
                      onToggle={() => onToggleStatus(task)}
                      label={`Cập nhật trạng thái ${task.title}`}
                    />
                    <span className="planner-week-card-title">{task.title}</span>
                  </div>

                  {(timeText || task.category || task.checklist.total > 0 || task.overdue || task.recurrenceId) && (
                    <div className="planner-week-card-meta">
                      {timeText && (
                        <span className="planner-meta-item">
                          <Clock size={11} aria-hidden="true" />
                          <span>{timeText}</span>
                        </span>
                      )}
                      {task.category && (
                        <span
                          className="planner-mini-cat"
                          style={{ '--cat-color': task.category.color } as React.CSSProperties}
                        >
                          {task.category.name}
                        </span>
                      )}
                      {task.checklist.total > 0 && (
                        <span className="planner-meta-item">
                          <CheckSquare size={11} aria-hidden="true" />
                          <span>
                            {task.checklist.done}/{task.checklist.total}
                          </span>
                        </span>
                      )}
                      {task.recurrenceId && <RecurrenceTag />}
                      {task.overdue && <OverdueTag />}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>

        <form
          className="planner-week-quick-add"
          onClick={(e) => e.stopPropagation()}
          onSubmit={(e) => void handleQuickAdd(day.date, e)}
        >
          <Plus size={14} aria-hidden="true" />
          <input
            type="text"
            maxLength={255}
            value={quickTitles[day.date] ?? ''}
            onChange={(e) => setQuickTitles((prev) => ({ ...prev, [day.date]: e.target.value }))}
            placeholder="Thêm việc…"
            disabled={creatingDate === day.date}
            aria-label={`Thêm công việc cho ${fullDate}`}
          />
        </form>
      </section>
    );
  }

  const activeMobileDay = days.find((d) => d.date === selectedDate) ?? days[0];

  const weekStart = data?.startDate || days[0]?.date;
  const weekEnd = data?.endDate || days[days.length - 1]?.date;
  const weekRangeText =
    weekStart && weekEnd
      ? `${weekStart.slice(8, 10)}/${weekStart.slice(5, 7)} – ${weekEnd.slice(8, 10)}/${weekEnd.slice(5, 7)}`
      : '';

  return (
    <div className="planner-week-wrapper">
      <div className="planner-view-summary-bar">
        <div className="planner-view-summary-left">
          <button
            type="button"
            className="planner-icon-btn"
            onClick={onPrevWeek}
            title="Tuần trước"
            aria-label="Tuần trước"
          >
            <ChevronLeft size={16} />
          </button>
          <span>
            Tuần{weekRangeText ? `: ` : ''}
            {weekRangeText && <strong>{weekRangeText}</strong>}
          </span>
          <span className="planner-summary-dot" aria-hidden="true">·</span>
          <span>
            Tiến độ:{' '}
            <strong>
              {weekProgress.done}/{weekProgress.total}
            </strong>{' '}
            {weekProgress.completionRate !== null ? `(${weekProgress.completionRate}%)` : ''}
          </span>
          {weekProgress.overdue > 0 && <span className="planner-overdue-count">{weekProgress.overdue} quá hạn</span>}
        </div>
        <div className="planner-view-summary-right">
          <span className="planner-hint-text">Kéo thả thẻ giữa các ngày để dời lịch</span>
          <button
            type="button"
            className="planner-icon-btn"
            onClick={onNextWeek}
            title="Tuần sau"
            aria-label="Tuần sau"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      {/* Mobile 7-day strip */}
      <div className="planner-week-mobile-strip" role="tablist" aria-label="Chọn ngày trong tuần">
        {days.map((day) => {
          const { weekday, dayNumber } = formatShortWeekday(day.date);
          const isToday = day.date === today;
          const isSelected = day.date === (activeMobileDay?.date ?? selectedDate);
          return (
            <button
              key={day.date}
              type="button"
              role="tab"
              aria-selected={isSelected}
              className={`planner-mobile-day-pill${isToday ? ' is-today' : ''}${isSelected ? ' is-selected' : ''}`}
              onClick={() => onSelectDate(day.date)}
            >
              <span>{weekday}</span>
              <strong>{dayNumber}</strong>
              <small>{day.progress.total > 0 ? `${day.progress.done}/${day.progress.total}` : '·'}</small>
            </button>
          );
        })}
      </div>

      {activeMobileDay && (
        <div className="planner-week-mobile-panel">{renderDayColumn(activeMobileDay, true)}</div>
      )}

      {/* Desktop 7-column grid */}
      <div className="planner-week-grid">{days.map((day) => renderDayColumn(day, false))}</div>
    </div>
  );
}
