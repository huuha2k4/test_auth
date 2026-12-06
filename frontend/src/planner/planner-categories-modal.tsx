import { ArrowDown, ArrowUp, Edit3, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { errorMessage } from '../api';
import {
  createCategory,
  deleteCategory,
  reorderCategories,
  updateCategory,
  type PlannerCategory,
} from './planner-api';
import { CategoryIcon } from './planner-primitives';
import { CATEGORY_COLOR_PRESETS, CATEGORY_ICON_PRESETS } from './planner-utils';

interface PlannerCategoriesModalProps {
  open: boolean;
  categories: PlannerCategory[];
  onClose: () => void;
  onChanged: () => void;
}

export function PlannerCategoriesModal({
  open,
  categories,
  onClose,
  onChanged,
}: PlannerCategoriesModalProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState(CATEGORY_COLOR_PRESETS[0]);
  const [icon, setIcon] = useState<string>('briefcase');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  if (!open) return null;

  function startCreate() {
    setEditingId(null);
    setName('');
    setColor(CATEGORY_COLOR_PRESETS[0]);
    setIcon('briefcase');
    setError('');
  }

  function startEdit(cat: PlannerCategory) {
    setEditingId(cat.id);
    setName(cat.name);
    setColor(cat.color);
    setIcon(cat.icon || 'folder');
    setError('');
    setConfirmDeleteId(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Vui lòng nhập tên danh mục.');
      return;
    }
    if (!/^#[0-9A-Fa-f]{6}$/.test(color)) {
      setError('Mã màu phải có định dạng hex 6 ký tự (ví dụ #1d63ed).');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      if (editingId) {
        await updateCategory(editingId, { name: trimmed, color, icon: icon || null });
      } else {
        await createCategory({ name: trimmed, color, icon: icon || null });
      }
      startCreate();
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReorder(id: string, direction: -1 | 1) {
    const ids = categories.map((c) => c.id);
    const idx = ids.indexOf(id);
    const target = idx + direction;
    if (idx < 0 || target < 0 || target >= ids.length) return;
    const next = [...ids];
    const [removed] = next.splice(idx, 1);
    next.splice(target, 0, removed);
    setError('');
    try {
      await reorderCategories(next);
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function handleDelete(id: string) {
    setError('');
    try {
      await deleteCategory(id);
      if (editingId === id) startCreate();
      setConfirmDeleteId(null);
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <div className="planner-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="planner-cat-modal-title">
      <div className="planner-modal planner-modal-wide">
        <div className="planner-modal-header">
          <h2 id="planner-cat-modal-title">Quản lý danh mục</h2>
          <button type="button" className="planner-icon-btn" onClick={onClose} aria-label="Đóng">
            <X size={18} />
          </button>
        </div>

        <div className="planner-modal-body">
          {error && (
            <div className="planner-inline-alert is-error" role="alert">
              {error}
            </div>
          )}

          <form className="planner-cat-form" onSubmit={handleSubmit}>
            <div className="planner-cat-form-row">
              <div className="planner-field">
                <label htmlFor="cat-name">{editingId ? 'Sửa tên danh mục' : 'Tên danh mục mới'}</label>
                <input
                  id="cat-name"
                  type="text"
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ví dụ: Công việc, Học tập, Sức khỏe…"
                />
              </div>
              <div className="planner-field">
                <label htmlFor="cat-icon">Biểu tượng</label>
                <select id="cat-icon" value={icon} onChange={(e) => setIcon(e.target.value)}>
                  {CATEGORY_ICON_PRESETS.map((preset) => (
                    <option key={preset.value} value={preset.value}>
                      {preset.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="planner-color-row">
              <span className="planner-color-label">Màu sắc:</span>
              <div className="planner-color-swatches">
                {CATEGORY_COLOR_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={`planner-color-swatch${color.toLowerCase() === preset.toLowerCase() ? ' is-selected' : ''}`}
                    style={{ backgroundColor: preset }}
                    onClick={() => setColor(preset)}
                    aria-label={`Chọn màu ${preset}`}
                  />
                ))}
              </div>
              <input
                type="text"
                className="planner-hex-input"
                maxLength={7}
                value={color}
                onChange={(e) => setColor(e.target.value)}
                aria-label="Mã màu hex"
              />
            </div>

            <div className="planner-inline-btn-row">
              <button type="submit" className="planner-btn planner-btn-primary" disabled={submitting}>
                <Plus size={15} />
                <span>{submitting ? 'Đang lưu…' : editingId ? 'Cập nhật danh mục' : 'Thêm danh mục'}</span>
              </button>
              {editingId && (
                <button type="button" className="planner-btn planner-btn-secondary" onClick={startCreate}>
                  Hủy chỉnh sửa
                </button>
              )}
            </div>
          </form>

          <div className="planner-cat-list">
            {categories.length === 0 ? (
              <div className="planner-empty-inline">Chưa có danh mục nào. Tạo danh mục đầu tiên ở phía trên.</div>
            ) : (
              categories.map((cat, idx) => (
                <div key={cat.id} className="planner-cat-row">
                  <div className="planner-cat-info">
                    <span className="planner-cat-badge" style={{ backgroundColor: cat.color }}>
                      <CategoryIcon name={cat.icon} size={14} />
                    </span>
                    <strong>{cat.name}</strong>
                  </div>

                  {confirmDeleteId === cat.id ? (
                    <div className="planner-cat-delete-confirm">
                      <span>Công việc thuộc danh mục này sẽ thành &quot;Không danh mục&quot;. Xóa?</span>
                      <button
                        type="button"
                        className="planner-btn planner-btn-danger"
                        onClick={() => void handleDelete(cat.id)}
                      >
                        Xóa
                      </button>
                      <button
                        type="button"
                        className="planner-btn planner-btn-secondary"
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        Hủy
                      </button>
                    </div>
                  ) : (
                    <div className="planner-cat-actions">
                      <button
                        type="button"
                        className="planner-icon-btn"
                        disabled={idx === 0}
                        onClick={() => void handleReorder(cat.id, -1)}
                        aria-label="Đưa danh mục lên"
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        className="planner-icon-btn"
                        disabled={idx === categories.length - 1}
                        onClick={() => void handleReorder(cat.id, 1)}
                        aria-label="Đưa danh mục xuống"
                      >
                        <ArrowDown size={14} />
                      </button>
                      <button
                        type="button"
                        className="planner-icon-btn"
                        onClick={() => startEdit(cat)}
                        aria-label="Sửa danh mục"
                      >
                        <Edit3 size={14} />
                      </button>
                      <button
                        type="button"
                        className="planner-icon-btn is-danger"
                        onClick={() => setConfirmDeleteId(cat.id)}
                        aria-label="Xóa danh mục"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
