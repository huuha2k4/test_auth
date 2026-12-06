import { BarChart3, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../api';
import {
  getCategoryStatistics,
  getPlannerStatistics,
  type CategoryStatistic,
  type PlannerCategory,
  type PlannerStatistics,
} from './planner-api';
import { CategoryIcon } from './planner-primitives';
import { addDays, todayIsoDate } from './planner-utils';

interface PlannerStatsModalProps {
  open: boolean;
  categories: PlannerCategory[];
  onClose: () => void;
}

type RangePreset = '7d' | '30d' | 'month' | 'custom';

function formatViDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

export function PlannerStatsModal({ open, categories, onClose }: PlannerStatsModalProps) {
  const today = todayIsoDate();
  const [preset, setPreset] = useState<RangePreset>('7d');
  const [from, setFrom] = useState(() => addDays(todayIsoDate(), -6));
  const [to, setTo] = useState(today);
  const [stats, setStats] = useState<PlannerStatistics | null>(null);
  const [catStats, setCatStats] = useState<CategoryStatistic[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const applyPreset = useCallback((nextPreset: RangePreset) => {
    const now = todayIsoDate();
    setPreset(nextPreset);
    if (nextPreset === '7d') {
      setFrom(addDays(now, -6));
      setTo(now);
    } else if (nextPreset === '30d') {
      setFrom(addDays(now, -29));
      setTo(now);
    } else if (nextPreset === 'month') {
      setFrom(`${now.slice(0, 7)}-01`);
      setTo(now);
    }
  }, []);

  const loadStats = useCallback(
    async (signal?: AbortSignal) => {
      if (!from || !to || from > to) return;
      setLoading(true);
      setError('');
      try {
        const [summary, allTimeCategories] = await Promise.all([
          getPlannerStatistics(from, to, signal),
          getCategoryStatistics(signal),
        ]);
        if (signal?.aborted) return;
        setStats(summary);
        setCatStats(Array.isArray(allTimeCategories) ? allTimeCategories : []);
      } catch (err) {
        if (signal?.aborted) return;
        setError(errorMessage(err));
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [from, to],
  );

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void loadStats(controller.signal);
    return () => controller.abort();
  }, [open, loadStats]);

  if (!open) return null;

  const categoryMap = new Map(categories.map((c) => [c.id, c]));

  function renderCategoryRows(items: CategoryStatistic[], emptyText: string) {
    if (items.length === 0) {
      return <div className="planner-empty-inline">{emptyText}</div>;
    }
    return (
      <div className="planner-stats-list">
        {items.map((item) => {
          const cat = item.categoryId ? categoryMap.get(item.categoryId) : null;
          const name = cat?.name ?? (item.categoryId ? 'Danh mục đã xóa' : 'Không có danh mục');
          const color = cat?.color ?? null;
          const icon = cat?.icon ?? null;
          const total = item.progress?.total ?? 0;
          const done = item.progress?.done ?? 0;
          const pct = item.progress?.completionRate ?? (total > 0 ? Math.round((done / total) * 100) : 0);

          return (
            <div key={item.categoryId ?? 'none'} className="planner-stats-bar-row">
              <div className="planner-stats-bar-label">
                <span className="planner-cat-stat-name">
                  <span
                    className="planner-category-dot"
                    style={{ backgroundColor: color ?? 'var(--muted)' }}
                  />
                  <CategoryIcon name={icon} size={13} />
                  <span>{name}</span>
                </span>
                <small>
                  {done}/{total} ({pct}%)
                </small>
              </div>
              <div className="planner-progress-bar">
                <div
                  className="planner-progress-bar-fill"
                  style={{ width: `${pct}%`, backgroundColor: color ?? 'var(--brand)' }}
                />
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  const progress = stats?.progress;

  return (
    <div className="planner-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="planner-stats-modal-title">
      <div className="planner-modal planner-modal-wide">
        <div className="planner-modal-header">
          <div className="planner-modal-title-row">
            <BarChart3 size={18} aria-hidden="true" />
            <h2 id="planner-stats-modal-title">Thống kê hiệu suất</h2>
          </div>
          <button type="button" className="planner-icon-btn" onClick={onClose} aria-label="Đóng">
            <X size={18} />
          </button>
        </div>

        <div className="planner-modal-body">
          <div className="planner-stats-toolbar">
            <div className="planner-stats-presets">
              <button
                type="button"
                className={`planner-chip-btn${preset === '7d' ? ' is-active' : ''}`}
                onClick={() => applyPreset('7d')}
              >
                7 ngày
              </button>
              <button
                type="button"
                className={`planner-chip-btn${preset === '30d' ? ' is-active' : ''}`}
                onClick={() => applyPreset('30d')}
              >
                30 ngày
              </button>
              <button
                type="button"
                className={`planner-chip-btn${preset === 'month' ? ' is-active' : ''}`}
                onClick={() => applyPreset('month')}
              >
                Tháng này
              </button>
            </div>

            <div className="planner-stats-dates">
              <input
                type="date"
                value={from}
                onChange={(e) => {
                  setPreset('custom');
                  setFrom(e.target.value);
                }}
                aria-label="Từ ngày"
              />
              <span>→</span>
              <input
                type="date"
                value={to}
                onChange={(e) => {
                  setPreset('custom');
                  setTo(e.target.value);
                }}
                aria-label="Đến ngày"
              />
            </div>
          </div>

          {error && (
            <div className="planner-inline-alert is-error" role="alert">
              {error}
            </div>
          )}

          {loading && !stats ? (
            <div className="planner-empty-inline">Đang tải dữ liệu thống kê…</div>
          ) : stats && progress ? (
            <>
              <div className="planner-stats-kpis">
                <div className="planner-kpi-box">
                  <span>Tổng công việc</span>
                  <strong>{progress.total}</strong>
                </div>
                <div className="planner-kpi-box">
                  <span>Đã hoàn thành</span>
                  <strong>{progress.done}</strong>
                </div>
                <div className="planner-kpi-box">
                  <span>Tỷ lệ hoàn thành</span>
                  <strong>{progress.completionRate !== null ? `${progress.completionRate}%` : '—'}</strong>
                </div>
                <div className="planner-kpi-box">
                  <span>Quá hạn</span>
                  <strong className={progress.overdue > 0 ? 'is-danger-text' : ''}>{progress.overdue}</strong>
                </div>
              </div>

              <div className="planner-stats-grid">
                <section className="planner-stats-card">
                  <div className="planner-stats-card-head">
                    <h3>Trong khoảng thời gian</h3>
                    <small>{formatViDate(stats.from)} → {formatViDate(stats.to)}</small>
                  </div>
                  {renderCategoryRows(
                    stats.byCategory ?? [],
                    'Không có công việc nào trong khoảng thời gian này.',
                  )}
                </section>

                <section className="planner-stats-card">
                  <h3>Theo danh mục (toàn thời gian)</h3>
                  {renderCategoryRows(catStats, 'Chưa có dữ liệu theo danh mục.')}
                </section>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
