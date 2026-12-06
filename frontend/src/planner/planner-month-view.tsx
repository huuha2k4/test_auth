import { ChevronLeft, ChevronRight, Plus, Target } from 'lucide-react';
import type { CalendarTask, MonthDay, MonthResponse } from './planner-api';
import { ProgressRing } from './planner-primitives';
import {
  formatDayHeading,
  formatMonthHeading,
  formatTimeRange,
  matchesPlannerFilters,
  todayIsoDate,
  type PlannerFilterState,
} from './planner-utils';

interface PlannerMonthViewProps {
  selectedDate: string;
  data: MonthResponse | null;
  loading: boolean;
  error: string;
  filters: PlannerFilterState;
  onRetry: () => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onSelectDate: (date: string) => void;
  onOpenDayMode: (date: string) => void;
  onCreateForDate: (date: string) => void;
  onOpenTask: (taskId: string) => void;
}

const MONTH_WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export function PlannerMonthView({
  selectedDate,
  data,
  loading,
  error,
  filters,
  onRetry,
  onPrevMonth,
  onNextMonth,
  onSelectDate,
  onOpenDayMode,
  onCreateForDate,
  onOpenTask,
}: PlannerMonthViewProps) {
  if (loading && !data) {
    return (
      <div className="planner-state-card" role="status">
        Đang tải kế hoạch tháng…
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
  const monthProgress = data?.progress ?? {
    total: 0,
    done: 0,
    inProgress: 0,
    overdue: 0,
    cancelled: 0,
    completionRate: null,
  };

  const selectedDay: MonthDay | undefined =
    days.find((d) => d.date === selectedDate) ?? days.find((d) => d.inMonth) ?? days[0];
  const selectedDayTasks = (selectedDay?.tasks ?? []).filter((t) => matchesPlannerFilters(t, filters));

  function renderTaskPill(task: CalendarTask) {
    const isDone = task.status === 'DONE';
    const isCancelled = task.status === 'CANCELLED';
    return (
      <button
        key={task.id}
        type="button"
        className={`planner-month-pill${isDone ? ' is-done' : ''}${isCancelled ? ' is-cancelled' : ''}${task.overdue ? ' is-overdue' : ''}`}
        style={task.category ? ({ '--cat-color': task.category.color } as React.CSSProperties) : undefined}
        onClick={(e) => {
          e.stopPropagation();
          onOpenTask(task.id);
        }}
        title={task.title}
      >
        <span className="planner-month-pill-dot" />
        <span className="planner-month-pill-text">{task.title}</span>
      </button>
    );
  }

  return (
    <div className="planner-month-wrapper">
      <div className="planner-view-summary-bar">
        <div className="planner-view-summary-left">
          <button
            type="button"
            className="planner-icon-btn"
            onClick={onPrevMonth}
            title="Tháng trước"
            aria-label="Tháng trước"
          >
            <ChevronLeft size={16} />
          </button>
          {data && (
            <>
              <strong>{formatMonthHeading(data.year, data.month)}</strong>
              <span className="planner-summary-dot" aria-hidden="true">·</span>
            </>
          )}
          <span>
            Tiến độ tháng:{' '}
            <strong>
              {monthProgress.done}/{monthProgress.total}
            </strong>{' '}
            {monthProgress.completionRate !== null ? `(${monthProgress.completionRate}%)` : ''}
          </span>
          {monthProgress.overdue > 0 && <span className="planner-overdue-count">{monthProgress.overdue} quá hạn</span>}
        </div>
        <div className="planner-view-summary-right">
          <span className="planner-hint-text">Chọn một ngày để xem chi tiết bên dưới hoặc nhấp đúp để mở Ngày</span>
          <button
            type="button"
            className="planner-icon-btn"
            onClick={onNextMonth}
            title="Tháng sau"
            aria-label="Tháng sau"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      <div className="planner-month-layout">
        <div className="planner-month-grid-card">
          <div className="planner-month-weekdays" aria-hidden="true">
            {MONTH_WEEKDAYS.map((dayName) => (
              <div key={dayName} className="planner-month-weekday">
                {dayName}
              </div>
            ))}
          </div>

          <div className="planner-month-grid">
            {days.map((day) => {
              const filtered = day.tasks.filter((t) => matchesPlannerFilters(t, filters));
              const isToday = day.date === today;
              const isSelected = day.date === (selectedDay?.date ?? selectedDate);
              const dayNum = Number(day.date.slice(8, 10));
              const visiblePills = filtered.slice(0, 3);
              const extraCount = filtered.length - visiblePills.length;

              return (
                <div
                  key={day.date}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectDate(day.date)}
                  onDoubleClick={() => onOpenDayMode(day.date)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectDate(day.date);
                    }
                  }}
                  className={`planner-month-cell${!day.inMonth ? ' is-adjacent' : ''}${isToday ? ' is-today' : ''}${isSelected ? ' is-selected' : ''}`}
                >
                  <div className="planner-month-cell-head">
                    <span className="planner-month-day-num">{dayNum}</span>
                    <div className="planner-month-cell-badges">
                      {day.hasMainFocus && (
                        <span className="planner-focus-dot" title="Có trọng tâm ngày">
                          <Target size={11} aria-hidden="true" />
                        </span>
                      )}
                      {day.progress.total > 0 && (
                        <span className="planner-month-count">
                          {day.progress.done}/{day.progress.total}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="planner-month-pills">
                    {visiblePills.map(renderTaskPill)}
                    {extraCount > 0 && <span className="planner-month-more">+{extraCount} việc</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {selectedDay && (
          <aside className="planner-panel planner-month-inspector">
            <div className="planner-month-inspector-head">
              <div>
                <h3>{formatDayHeading(selectedDay.date)}</h3>
                <small>
                  {selectedDay.progress.done}/{selectedDay.progress.total} hoàn thành
                </small>
              </div>
              <ProgressRing progress={selectedDay.progress} size={34} strokeWidth={3} />
            </div>

            <div className="planner-month-inspector-actions">
              <button
                type="button"
                className="planner-btn planner-btn-primary"
                onClick={() => onCreateForDate(selectedDay.date)}
              >
                <Plus size={15} />
                <span>Thêm việc</span>
              </button>
              <button
                type="button"
                className="planner-btn planner-btn-secondary"
                onClick={() => onOpenDayMode(selectedDay.date)}
              >
                Mở chế độ Ngày
              </button>
            </div>

            {selectedDayTasks.length === 0 ? (
              <div className="planner-empty-inline">Không có công việc nào trong ngày này.</div>
            ) : (
              <div className="planner-month-inspector-list">
                {selectedDayTasks.map((task) => {
                  const timeText = formatTimeRange(task.startTime, task.endTime);
                  return (
                    <button
                      key={task.id}
                      type="button"
                      className={`planner-inspector-item${task.status === 'DONE' ? ' is-done' : ''}`}
                      onClick={() => onOpenTask(task.id)}
                    >
                      <span
                        className="planner-inspector-dot"
                        style={{ backgroundColor: task.category?.color ?? 'var(--brand)' }}
                      />
                      <div className="planner-inspector-text">
                        <strong>{task.title}</strong>
                        <small>
                          {timeText ? `${timeText} · ` : ''}
                          {task.category?.name ?? 'Không danh mục'}
                        </small>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
