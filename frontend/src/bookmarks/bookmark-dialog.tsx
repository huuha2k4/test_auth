import { zodResolver } from '@hookform/resolvers/zod';
import { BookmarkPlus, LoaderCircle, Trash2, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Field } from '../components';
import { bookmarkCategory, categories, categoryLabels } from './bookmarks-api';
import type { Bookmark, BookmarkInput } from './bookmarks-api';
import { BookmarkIcon, websiteUrl } from './bookmark-icon';

const schema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập tên website.').max(150, 'Tên website tối đa 150 ký tự.'),
  url: z.string().trim().max(2048, 'Đường dẫn tối đa 2048 ký tự.')
    .refine((value) => !!websiteUrl(value, true), 'Nhập đường dẫn HTTP hoặc HTTPS hợp lệ.'),
  category: z.enum(categories),
  description: z.string().trim().max(1000, 'Ghi chú tối đa 1000 ký tự.'),
  icon_url: z.string().trim().max(2048, 'Đường dẫn ảnh tối đa 2048 ký tự.')
    .refine((value) => !value || !!websiteUrl(value), 'Nhập đường dẫn ảnh HTTP hoặc HTTPS hợp lệ.'),
});

const suggestions = [
  ['Vercel', 'https://vercel.com/dashboard', 'HOSTING'],
  ['Neon', 'https://console.neon.tech', 'DATABASE'],
  ['Cloudflare', 'https://dash.cloudflare.com', 'DOMAIN'],
  ['GitHub', 'https://github.com', 'DEV_TOOLS'],
  ['AWS', 'https://console.aws.amazon.com', 'CLOUD'],
  ['Oracle Cloud', 'https://cloud.oracle.com', 'CLOUD'],
  ['Google Cloud', 'https://console.cloud.google.com', 'CLOUD'],
  ['Alibaba Cloud', 'https://www.alibabacloud.com', 'CLOUD'],
  ['Render', 'https://dashboard.render.com', 'HOSTING'],
  ['Heroku', 'https://dashboard.heroku.com', 'HOSTING'],
  ['Northflank', 'https://app.northflank.com', 'HOSTING'],
  ['Supabase', 'https://supabase.com/dashboard', 'DATABASE'],
  ['Google AI Studio', 'https://aistudio.google.com', 'AI'],
  ['OpenAI Platform', 'https://platform.openai.com', 'AI'],
  ['Upstash', 'https://console.upstash.com', 'DATABASE'],
] as const;

function Dialog({ title, busy, onDismiss, children }: {
  title: string;
  busy: boolean;
  onDismiss: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return <dialog ref={ref} className="bookmark-dialog" aria-labelledby={titleId}
    onCancel={(event) => {
      event.preventDefault();
      if (!busy) onDismiss();
    }} onClick={(event) => {
      if (event.currentTarget === event.target && !busy) onDismiss();
    }}>
    <div className="bookmark-dialog-inner">
      <header>
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="icon-button" aria-label="Đóng" onClick={onDismiss} disabled={busy}><X size={18} /></button>
      </header>
      {children}
    </div>
  </dialog>;
}

export function BookmarkDialog({ bookmark, busy, error, onDismiss, onSave }: {
  bookmark?: Bookmark;
  busy: boolean;
  error?: string;
  onDismiss: () => void;
  onSave: (values: BookmarkInput) => Promise<void>;
}) {
  const { register, handleSubmit, control, setValue, formState: { errors } } = useForm<BookmarkInput>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: bookmark?.name ?? '',
      url: bookmark?.url ?? '',
      category: bookmarkCategory(bookmark?.category ?? 'OTHER'),
      description: bookmark?.description ?? '',
      icon_url: bookmark?.iconUrl ?? '',
    },
  });
  const url = websiteUrl(useWatch({ control, name: 'url' }), true);
  const origin = url?.origin;
  const iconUrl = useWatch({ control, name: 'icon_url' });
  const [preview, setPreview] = useState({ origin, iconUrl });
  const notesId = useId();
  const disabled = busy;

  useEffect(() => {
    const timeout = window.setTimeout(() => setPreview({ origin, iconUrl }), 350);
    return () => window.clearTimeout(timeout);
  }, [origin, iconUrl]);

  return <Dialog title={bookmark ? 'Chỉnh sửa website' : 'Thêm website'} busy={busy} onDismiss={onDismiss}>
    <form className="bookmark-form" noValidate onSubmit={handleSubmit(onSave)}>
      {!bookmark && <label className="field">Thêm nhanh
        <select defaultValue="" disabled={disabled} onChange={(event) => {
          const selected = suggestions.find(([name]) => name === event.target.value);
          if (!selected) return;
          const [name, url, category] = selected;
          setValue('name', name, { shouldValidate: true });
          setValue('url', url, { shouldValidate: true });
          setValue('category', category);
          event.target.value = '';
        }}>
          <option value="" disabled>Chọn website gợi ý</option>
          {suggestions.map(([name]) => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>}
      <Field label="Tên website" placeholder="Ví dụ Vercel" disabled={disabled} error={errors.name?.message} {...register('name')} />
      <Field label="Đường dẫn URL" placeholder="vercel.com" inputMode="url" disabled={disabled} error={errors.url?.message} {...register('url')} />
      <Field label="Đường dẫn ảnh biểu tượng (tùy chọn)" placeholder="https://example.com/icon.png" inputMode="url"
        disabled={disabled} error={errors.icon_url?.message} {...register('icon_url')} />
      {url && <div className="bookmark-preview" aria-label="Xem trước biểu tượng website">
        <BookmarkIcon url={preview.origin === origin ? url : null}
          iconUrl={preview.iconUrl === iconUrl ? iconUrl : null} />
        <span>{url.host}</span>
      </div>}
      <label className="field">Danh mục
        <select {...register('category')} disabled={disabled} aria-invalid={!!errors.category}>
          {categories.map((category) => <option key={category} value={category}>{categoryLabels[category]}</option>)}
        </select>
      </label>
      <div className="field">
        <label htmlFor={notesId}>Ghi chú <span className="muted">(tùy chọn)</span></label>
        <textarea id={notesId} rows={3} placeholder="Ghi nhớ mục đích sử dụng" disabled={disabled}
          aria-invalid={!!errors.description} aria-describedby={errors.description ? `${notesId}-error` : undefined} {...register('description')} />
        {errors.description && <p className="field-error" id={`${notesId}-error`}>{errors.description.message}</p>}
      </div>
      {error && <p className="notice notice-error bookmark-dialog-error" role="alert">{error}</p>}
      <div className="bookmark-dialog-actions">
        <button type="button" className="secondary-button" onClick={onDismiss} disabled={disabled}>Hủy</button>
        <button className="primary-button bookmark-button" disabled={disabled}>
          {busy ? <LoaderCircle className="spin" size={17} /> : <BookmarkPlus size={17} />}
          {busy ? 'Đang lưu…' : 'Lưu website'}
        </button>
      </div>
    </form>
  </Dialog>;
}

export function DeleteBookmarkDialog({ bookmark, busy, error, onDismiss, onConfirm }: {
  bookmark: Bookmark;
  busy: boolean;
  error?: string;
  onDismiss: () => void;
  onConfirm: () => void;
}) {
  return <Dialog title="Xóa website?" busy={busy} onDismiss={onDismiss}>
    <p className="muted delete-description">Xóa <strong>{bookmark.name}</strong> khỏi danh sách website đã lưu.</p>
    {error && <p className="notice notice-error bookmark-dialog-error" role="alert">{error}</p>}
    <div className="bookmark-dialog-actions">
      <button type="button" className="secondary-button" onClick={onDismiss} disabled={busy}>Hủy</button>
      <button type="button" className="primary-button bookmark-button danger-button" onClick={onConfirm} disabled={busy}>
        {busy ? <LoaderCircle className="spin" size={17} /> : <Trash2 size={17} />}
        {busy ? 'Đang xóa…' : 'Xóa website'}
      </button>
    </div>
  </Dialog>;
}
