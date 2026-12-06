import {
  BarChart3,
  FolderKanban,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { errorMessage } from '../api';
import { useAppSession } from '../app-layout';
import {
  createTask,
  deleteTask,
  duplicateTask,
  moveTask,
  reorderTasks,
  type DayResponse,
  type MonthResponse,
  type PlannerCategory,
  type PlannerTask,
  type TaskPriority,
  type TaskStatus,
  type WeekResponse,
} from './planner-api';
import {
  ensurePlannerCacheScope,
  getPlannerVersion,
  invalidateAllPlannerViews,
  invalidatePlannerForDates,
  loadCategoriesCached,
  loadDayPlanCached,
  loadMonthPlanCached,
  loadWeekPlanCached,
  optimisticUpdateTaskStatus,
  saveDailyPlanOptimistic,
  subscribePlannerCache,
} from './planner-cache';
import { PlannerCategoriesModal } from './planner-categories-modal';
import { PlannerDayView } from './planner-day-view';
import { PlannerMonthView } from './planner-month-view';
import { PlannerStatsModal } from './planner-stats-modal';
import { PlannerTaskDrawer } from './planner-task-drawer';
import { PlannerTaskModal } from './planner-task-modal';
import {
  DEFAULT_FILTERS,
  PRIORITY_OPTIONS,
  STATUS_OPTIONS,
  addDays,
  addMonths,
  hasActiveFilters,
  parseIsoDate,
  todayIsoDate,
  type PlannerFilterState,
  type PlannerViewMode,
} from './planner-utils';
import { PlannerWeekView } from './planner-week-view';
import './planner.css';

function getInitialViewMode(userId: string): PlannerViewMode {
  try {
    const saved = localStorage.getItem(`hahome-planner-view-${userId}`);
    if (saved === 'day' || saved === 'week' || saved === 'month') return saved;
  } catch {
    // ignore storage errors
  }
  return window.matchMedia('(max-width: 820px)').matches ? 'day' : 'week';
}

export default function PlannerPage() {
  const session = useAppSession();
  ensurePlannerCacheScope(session.user.id);

  const plannerVersion = useSyncExternalStore(subscribePlannerCache, getPlannerVersion, getPlannerVersion);

  const [viewMode, setViewMode] = useState<PlannerViewMode>(() => getInitialViewMode(session.user.id));
  const [selectedDate, setSelectedDate] = useState<string>(() => todayIsoDate());
  const [filters, setFilters] = useState<PlannerFilterState>(DEFAULT_FILTERS);

  const [categories, setCategories] = useState<PlannerCategory[]>([]);
  const [dayData, setDayData] = useState<DayResponse | null>(null);
  const [weekData, setWeekData] = useState<WeekResponse | null>(null);
  const [monthData, setMonthData] = useState<MonthResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [bannerError, setBannerError] = useState('');

  const [taskModalState, setTaskModalState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    date: string;
    task: PlannerTask | null;
  }>({ open: false, mode: 'create', date: todayIsoDate(), task: null });

  const [drawerTaskId, setDrawerTaskId] = useState<string | null>(null);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const changeViewMode = useCallback(
    (nextMode: PlannerViewMode) => {
      setViewMode(nextMode);
      try {
        localStorage.setItem(`hahome-planner-view-${session.user.id}`, nextMode);
      } catch {
        // ignore storage errors
      }
    },
    [session.user.id],
  );

  const loadCurrentView = useCallback(
    async (force = false) => {
      setLoading(true);
      setError('');
      try {
        const catsPromise = loadCategoriesCached(force);
        if (viewMode === 'day') {
          const [cats, day] = await Promise.all([catsPromise, loadDayPlanCached(selectedDate, force)]);
          setCategories(cats);
          setDayData(day);
        } else if (viewMode === 'week') {
          const [cats, week] = await Promise.all([catsPromise, loadWeekPlanCached(selectedDate, force)]);
          setCategories(cats);
          setWeekData(week);
        } else {
          const parsed = parseIsoDate(selectedDate);
          const year = parsed.getFullYear();
          const month = parsed.getMonth() + 1;
          const [cats, monthRes] = await Promise.all([catsPromise, loadMonthPlanCached(year, month, force)]);
          setCategories(cats);
          setMonthData(monthRes);
        }
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setLoading(false);
      }
    },
    [viewMode, selectedDate],
  );

  useEffect(() => {
    void loadCurrentView(false);
  }, [loadCurrentView, plannerVersion]);

  async function handleQuickCreate(plannedDate: string, title: string) {
    setBannerError('');
    try {
      await createTask({ title, plannedDate });
      invalidatePlannerForDates([plannedDate], true);
    } catch (err) {
      setBannerError(errorMessage(err));
      throw err;
    }
  }

  async function handleToggleStatus(task: PlannerTask) {
    if (task.status === 'CANCELLED') return;
    setBannerError('');
    const nextStatus: TaskStatus = task.status === 'DONE' ? 'TODO' : 'DONE';
    try {
      await optimisticUpdateTaskStatus(task.id, nextStatus, task.plannedDate);
    } catch (err) {
      setBannerError(errorMessage(err));
    }
  }

  async function handleMoveTask(task: PlannerTask, targetDate: string) {
    if (task.plannedDate === targetDate) return;
    setBannerError('');
    try {
      await moveTask(task.id, targetDate);
      invalidatePlannerForDates([task.plannedDate, targetDate], true);
    } catch (err) {
      setBannerError(errorMessage(err));
    }
  }

  async function handleDuplicateTask(task: PlannerTask) {
    setBannerError('');
    try {
      await duplicateTask(task.id);
      invalidatePlannerForDates([task.plannedDate], true);
    } catch (err) {
      setBannerError(errorMessage(err));
    }
  }

  async function handleDeleteTask(task: PlannerTask) {
    setBannerError('');
    try {
      await deleteTask(task.id);
      invalidatePlannerForDates([task.plannedDate], true);
    } catch (err) {
      setBannerError(errorMessage(err));
    }
  }

  async function handleReorderTasks(plannedDate: string, ids: string[]) {
    setBannerError('');
    try {
      await reorderTasks(plannedDate, ids);
      invalidatePlannerForDates([plannedDate], true);
    } catch (err) {
      setBannerError(errorMessage(err));
    }
  }

  async function handleSaveDailyPlan(
    date: string,
    payload: { mainFocus?: string | null; dailyNote?: string | null; reflection?: string | null },
  ) {
    setBannerError('');
    try {
      await saveDailyPlanOptimistic(date, payload);
    } catch (err) {
      setBannerError(errorMessage(err));
      throw err;
    }
  }

  return (
    <main className="planner-page">
      <section className="planner-toolbar" aria-label="Điều khiển kế hoạch">
        <div className="planner-toolbar-top">
          <div className="planner-view-switcher" role="tablist" aria-label="Chế độ xem">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'day'}
              className={viewMode === 'day' ? 'is-active' : ''}
              onClick={() => changeViewMode('day')}
            >
              Ngày
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'week'}
              className={viewMode === 'week' ? 'is-active' : ''}
              onClick={() => changeViewMode('week')}
            >
              Tuần
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'month'}
              className={viewMode === 'month' ? 'is-active' : ''}
              onClick={() => changeViewMode('month')}
            >
              Tháng
            </button>
          </div>

          <div className="planner-header-actions">
            <button
              type="button"
              className="planner-btn planner-btn-secondary"
              onClick={() => setCategoriesOpen(true)}
            >
              <FolderKanban size={16} />
              <span>Danh mục</span>
            </button>
            <button
              type="button"
              className="planner-btn planner-btn-secondary"
              onClick={() => setStatsOpen(true)}
            >
              <BarChart3 size={16} />
              <span>Thống kê</span>
            </button>
            <button
              type="button"
              className="planner-btn planner-btn-primary"
              onClick={() => setTaskModalState({ open: true, mode: 'create', date: selectedDate, task: null })}
            >
              <Plus size={16} />
              <span>Thêm công việc</span>
            </button>
          </div>
        </div>

        <div className="planner-filter-bar">
          <div className="planner-search-row">
            <div className="planner-search-box">
              <Search size={15} aria-hidden="true" />
              <input
                type="search"
                value={filters.q}
                onChange={(e) => setFilters((prev) => ({ ...prev, q: e.target.value }))}
                placeholder="Tìm công việc hoặc danh mục…"
                aria-label="Tìm công việc"
              />
            </div>

            <button
              type="button"
              className={`planner-btn planner-btn-secondary planner-mobile-filter-toggle${mobileFiltersOpen || filters.categoryId !== 'ALL' || filters.status !== 'ALL' || filters.priority !== 'ALL' ? ' is-active' : ''}`}
              onClick={() => setMobileFiltersOpen((v) => !v)}
              aria-expanded={mobileFiltersOpen}
            >
              <SlidersHorizontal size={15} />
              <span>Lọc</span>
            </button>
          </div>

          <div className={`planner-filter-selects${mobileFiltersOpen ? ' is-open' : ''}`}>
            <select
              value={filters.categoryId}
              onChange={(e) => setFilters((prev) => ({ ...prev, categoryId: e.target.value }))}
              aria-label="Lọc theo danh mục"
            >
              <option value="ALL">Tất cả danh mục</option>
              <option value="NONE">Không có danh mục</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>

            <select
              value={filters.status}
              onChange={(e) => setFilters((prev) => ({ ...prev, status: e.target.value as TaskStatus | 'ALL' }))}
              aria-label="Lọc theo trạng thái"
            >
              <option value="ALL">Tất cả trạng thái</option>
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              value={filters.priority}
              onChange={(e) => setFilters((prev) => ({ ...prev, priority: e.target.value as TaskPriority | 'ALL' }))}
              aria-label="Lọc theo mức ưu tiên"
            >
              <option value="ALL">Tất cả ưu tiên</option>
              {PRIORITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            {hasActiveFilters(filters) && (
              <button
                type="button"
                className="planner-btn planner-btn-secondary"
                onClick={() => setFilters(DEFAULT_FILTERS)}
              >
                <X size={14} />
                <span>Xóa lọc</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {bannerError && (
        <div className="planner-inline-alert is-error planner-page-alert" role="alert">
          <span>{bannerError}</span>
          <button type="button" className="planner-icon-btn" onClick={() => setBannerError('')} aria-label="Đóng thông báo">
            <X size={14} />
          </button>
        </div>
      )}

      <section className="planner-workspace">
        {viewMode === 'day' && (
          <PlannerDayView
            date={selectedDate}
            data={dayData}
            loading={loading}
            error={error}
            filters={filters}
            onRetry={() => void loadCurrentView(true)}
            onQuickCreate={handleQuickCreate}
            onToggleStatus={(task) => void handleToggleStatus(task)}
            onOpenTask={(id) => setDrawerTaskId(id)}
            onEditTask={(task) => setTaskModalState({ open: true, mode: 'edit', date: task.plannedDate, task })}
            onMoveTask={(task, targetDate) => void handleMoveTask(task, targetDate)}
            onDuplicateTask={(task) => void handleDuplicateTask(task)}
            onDeleteTask={(task) => void handleDeleteTask(task)}
            onReorderTasks={(date, ids) => void handleReorderTasks(date, ids)}
            onSaveDailyPlan={handleSaveDailyPlan}
          />
        )}

        {viewMode === 'week' && (
          <PlannerWeekView
            selectedDate={selectedDate}
            data={weekData}
            loading={loading}
            error={error}
            filters={filters}
            onRetry={() => void loadCurrentView(true)}
            onPrevWeek={() => setSelectedDate((d) => addDays(d, -7))}
            onNextWeek={() => setSelectedDate((d) => addDays(d, 7))}
            onSelectDate={setSelectedDate}
            onOpenDayMode={(date) => {
              setSelectedDate(date);
              changeViewMode('day');
            }}
            onQuickCreate={handleQuickCreate}
            onToggleStatus={(task) => void handleToggleStatus(task)}
            onOpenTask={(id) => setDrawerTaskId(id)}
            onMoveTask={(task, targetDate) => void handleMoveTask(task, targetDate)}
            onSaveMainFocus={async (date, mainFocus) => {
              await handleSaveDailyPlan(date, { mainFocus });
            }}
          />
        )}

        {viewMode === 'month' && (
          <PlannerMonthView
            selectedDate={selectedDate}
            data={monthData}
            loading={loading}
            error={error}
            filters={filters}
            onRetry={() => void loadCurrentView(true)}
            onPrevMonth={() => setSelectedDate((d) => addMonths(d, -1))}
            onNextMonth={() => setSelectedDate((d) => addMonths(d, 1))}
            onSelectDate={setSelectedDate}
            onOpenDayMode={(date) => {
              setSelectedDate(date);
              changeViewMode('day');
            }}
            onCreateForDate={(date) => setTaskModalState({ open: true, mode: 'create', date, task: null })}
            onOpenTask={(id) => setDrawerTaskId(id)}
          />
        )}
      </section>

      <PlannerTaskModal
        open={taskModalState.open}
        mode={taskModalState.mode}
        initialDate={taskModalState.date}
        task={taskModalState.task}
        categories={categories}
        onClose={() => setTaskModalState((prev) => ({ ...prev, open: false }))}
        onSaved={(affectedDates) => invalidatePlannerForDates(affectedDates, true)}
      />

      <PlannerTaskDrawer
        taskId={drawerTaskId}
        categories={categories}
        onClose={() => setDrawerTaskId(null)}
        onChanged={(affectedDates) => invalidatePlannerForDates(affectedDates, true)}
      />

      <PlannerCategoriesModal
        open={categoriesOpen}
        categories={categories}
        onClose={() => setCategoriesOpen(false)}
        onChanged={() => invalidateAllPlannerViews(true)}
      />

      <PlannerStatsModal open={statsOpen} categories={categories} onClose={() => setStatsOpen(false)} />
    </main>
  );
}
