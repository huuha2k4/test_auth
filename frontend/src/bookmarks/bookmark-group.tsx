import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Cloud,
  Database,
  EllipsisVertical,
  Folder,
  Globe,
  GripVertical,
  Home,
  Layers,
  Pencil,
  Server,
  Sparkles,
  Star,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useRef } from 'react';
import { BookmarkIcon, websiteUrl } from './bookmark-icon';
import { categoryLabels } from './bookmarks-api';
import type { Bookmark, Category } from './bookmarks-api';

type CardActions = {
  busy: boolean;
  onEdit: (bookmark: Bookmark) => void;
  onDelete: (bookmark: Bookmark) => void;
  onFavorite: (bookmark: Bookmark) => void;
};

export function CategoryIcon({ category, size = 18 }: { category: Category; size?: number }) {
  switch (category) {
    case 'MY_WEBSITES':
      return <Home size={size} />;
    case 'HOSTING':
      return <Layers size={size} />;
    case 'DATABASE':
      return <Database size={size} />;
    case 'CLOUD':
      return <Cloud size={size} />;
    case 'AI':
      return <Sparkles size={size} />;
    case 'API':
      return <Server size={size} />;
    case 'DOMAIN':
      return <Globe size={size} />;
    case 'DEV_TOOLS':
      return <Wrench size={size} />;
    default:
      return <Folder size={size} />;
  }
}

function BookmarkCard({
  bookmark,
  busy,
  sortable,
  onEdit,
  onDelete,
  onFavorite,
}: CardActions & {
  bookmark: Bookmark;
  sortable: boolean;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: bookmark.id,
    disabled: busy || !sortable,
  });
  const menu = useRef<HTMLDetailsElement>(null);
  const url = websiteUrl(bookmark.url);

  const openContent = (
    <>
      <BookmarkIcon url={url} iconUrl={bookmark.iconUrl} />
      <span className="bookmark-link-text">
        <strong>{bookmark.name}</strong>
        <small>{url?.host ?? 'Đường dẫn không hợp lệ'}</small>
        {bookmark.description && <span className="bookmark-desc-inline">{bookmark.description}</span>}
      </span>
    </>
  );

  return (
    <article
      ref={setNodeRef}
      className={`bookmark-card${isDragging ? ' bookmark-dragging' : ''}`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      {url ? (
        <a
          className="bookmark-card-link"
          href={url.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Mở ${bookmark.name} trong tab mới`}
        >
          {openContent}
        </a>
      ) : (
        <div className="bookmark-card-link">{openContent}</div>
      )}

      <div className="bookmark-card-actions">
        {sortable && (
          <button
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            type="button"
            className="bookmark-tool drag-handle"
            disabled={busy}
            aria-label={`Sắp xếp ${bookmark.name}`}
            title="Kéo để sắp xếp"
          >
            <GripVertical size={15} />
          </button>
        )}

        <button
          type="button"
          className={`bookmark-tool${bookmark.isFavorite ? ' bookmark-starred' : ''}`}
          disabled={busy}
          aria-label={`${bookmark.isFavorite ? 'Bỏ yêu thích' : 'Yêu thích'} ${bookmark.name}`}
          aria-pressed={bookmark.isFavorite}
          onClick={() => onFavorite(bookmark)}
        >
          <Star size={16} fill={bookmark.isFavorite ? 'currentColor' : 'none'} />
        </button>

        <details
          ref={menu}
          className="bookmark-menu"
          onKeyDown={(event) => {
            if (event.key === 'Escape' && menu.current?.open) {
              menu.current.open = false;
              menu.current.querySelector('summary')?.focus();
            }
          }}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
          }}
        >
          <summary className="bookmark-tool" aria-label={`Thao tác với ${bookmark.name}`} title="Thao tác">
            <EllipsisVertical size={16} />
          </summary>
          <div className="bookmark-popover">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (menu.current) menu.current.open = false;
                onEdit(bookmark);
              }}
            >
              <Pencil size={15} /> Sửa
            </button>
            <button
              type="button"
              className="bookmark-menu-delete"
              disabled={busy}
              onClick={() => {
                if (menu.current) menu.current.open = false;
                onDelete(bookmark);
              }}
            >
              <Trash2 size={15} /> Xóa
            </button>
          </div>
        </details>
      </div>
    </article>
  );
}

export function BookmarkGroup({
  category,
  bookmarks,
  viewMode,
  onReorder,
  ...actions
}: CardActions & {
  category: Category;
  bookmarks: Bookmark[];
  viewMode: 'grid' | 'list';
  onReorder: (category: Category, ids: string[]) => void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const sortable = bookmarks.length > 1 && bookmarks.every((bookmark) => bookmark.category === category);
  const ids = bookmarks.map(({ id }) => id);
  const heading = `bookmark-category-${category}`;
  const name = (id: string | number) => bookmarks.find((bookmark) => bookmark.id === id)?.name ?? 'website';

  return (
    <section aria-labelledby={heading} className="bookmark-group">
      <div className="bookmark-group-title">
        <CategoryIcon category={category} size={18} />
        <h2 id={heading}>{categoryLabels[category]}</h2>
        <span>{bookmarks.length}</span>
      </div>

      <DndContext
        id={heading}
        sensors={sensors}
        collisionDetection={closestCenter}
        accessibility={{
          screenReaderInstructions: {
            draggable:
              'Nhấn phím cách để bắt đầu. Dùng phím mũi tên để di chuyển, phím cách để thả hoặc Escape để hủy.',
          },
          announcements: {
            onDragStart: ({ active }) => `Đang sắp xếp ${name(active.id)}.`,
            onDragOver: ({ over }) => (over ? `Đã di chuyển đến vị trí của ${name(over.id)}.` : undefined),
            onDragEnd: ({ active }) => `Đã thả ${name(active.id)}.`,
            onDragCancel: () => 'Đã hủy sắp xếp.',
          },
        }}
        onDragEnd={({ active, over }) => {
          if (!over || active.id === over.id || actions.busy) return;
          const from = ids.indexOf(String(active.id));
          const to = ids.indexOf(String(over.id));
          if (from < 0 || to < 0) return;
          const reordered = arrayMove(ids, from, to);
          onReorder(category, reordered.slice(Math.min(from, to), Math.max(from, to) + 1));
        }}
      >
        <SortableContext items={ids} strategy={rectSortingStrategy}>
          <div className={`bookmark-grid${viewMode === 'list' ? ' is-list' : ''}`}>
            {bookmarks.map((bookmark) => (
              <BookmarkCard key={bookmark.id} bookmark={bookmark} sortable={sortable} {...actions} />
            ))}
          </div>
        </SortableContext>
      </DndContext>
    </section>
  );
}
