import {
  AlertCircle,
  BookOpen,
  Briefcase,
  Check,
  Code2,
  Folder,
  Heart,
  Home,
  Repeat,
  Sparkles,
  Wallet,
} from 'lucide-react';
import type { ProgressSummary, TaskPriority, TaskStatus } from './planner-api';
import { priorityLabel, statusLabel } from './planner-utils';

export function CategoryIcon({ name, size = 14 }: { name: string | null | undefined; size?: number }) {
  switch (name) {
    case 'briefcase':
      return <Briefcase size={size} aria-hidden="true" />;
    case 'book-open':
      return <BookOpen size={size} aria-hidden="true" />;
    case 'heart':
      return <Heart size={size} aria-hidden="true" />;
    case 'home':
      return <Home size={size} aria-hidden="true" />;
    case 'wallet':
      return <Wallet size={size} aria-hidden="true" />;
    case 'code':
      return <Code2 size={size} aria-hidden="true" />;
    case 'sparkles':
      return <Sparkles size={size} aria-hidden="true" />;
    default:
      return <Folder size={size} aria-hidden="true" />;
  }
}

export function ProgressRing({
  progress,
  size = 28,
  strokeWidth = 3,
}: {
  progress: ProgressSummary;
  size?: number;
  strokeWidth?: number;
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const rate = progress.completionRate ?? 0;
  const offset = circumference - (rate / 100) * circumference;
  const isComplete = progress.total > 0 && progress.done === progress.total;

  return (
    <span
      className={`planner-ring${isComplete ? ' is-complete' : ''}`}
      title={
        progress.total > 0
          ? `${progress.done}/${progress.total} hoàn thành (${rate}%)`
          : 'Chưa có công việc'
      }
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle
          className="planner-ring-track"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
          fill="none"
        />
        {progress.total > 0 && (
          <circle
            className="planner-ring-fill"
            cx={size / 2}
            cy={size / 2}
            r={radius}
            strokeWidth={strokeWidth}
            fill="none"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        )}
      </svg>
      <span className="planner-ring-text">
        {progress.total === 0 ? '0' : `${progress.done}/${progress.total}`}
      </span>
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: TaskPriority }) {
  return (
    <span className={`planner-priority-badge priority-${priority.toLowerCase()}`}>
      {priorityLabel(priority)}
    </span>
  );
}

export function StatusBadge({ status }: { status: TaskStatus }) {
  return (
    <span className={`planner-status-badge status-${status.toLowerCase()}`}>
      {statusLabel(status)}
    </span>
  );
}

export function TaskCheckbox({
  status,
  disabled,
  onToggle,
  label,
}: {
  status: TaskStatus;
  disabled?: boolean;
  onToggle: () => void;
  label: string;
}) {
  const isDone = status === 'DONE';
  const isCancelled = status === 'CANCELLED';
  return (
    <button
      type="button"
      className={`planner-checkbox${isDone ? ' is-done' : ''}${isCancelled ? ' is-cancelled' : ''}`}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
      disabled={disabled || isCancelled}
      aria-label={label}
      aria-pressed={isDone}
      title={isCancelled ? 'Công việc đã hủy' : isDone ? 'Đánh dấu chưa xong' : 'Đánh dấu hoàn thành'}
    >
      {isDone && <Check size={12} strokeWidth={3} aria-hidden="true" />}
    </button>
  );
}

export function OverdueTag() {
  return (
    <span className="planner-overdue-tag" title="Quá hạn">
      <AlertCircle size={12} aria-hidden="true" />
      <span>Quá hạn</span>
    </span>
  );
}

export function RecurrenceTag() {
  return (
    <span className="planner-recurrence-tag" title="Công việc lặp lại">
      <Repeat size={11} aria-hidden="true" />
    </span>
  );
}
