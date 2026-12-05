import { useRef, useState } from 'react';
import { ImagePlus, LoaderCircle, Save, Trash2 } from 'lucide-react';
import { errorMessage } from '../api';
import type { User } from '../api';
import { useAppSession } from '../app-layout';
import { Field } from '../components';
import { updateSessionUser } from '../session-store';
import { AccountAvatar } from './account-avatar';
import { AvatarCrop, readAvatar } from './avatar-crop';
import { AvatarUploadError, removeAvatar, saveProfile, uploadAvatar } from './profile-api';
import './profile.css';

const dateFormat = new Intl.DateTimeFormat('vi-VN', { day: 'numeric', month: 'long', year: 'numeric' });
type Action = 'read' | 'name' | 'avatar' | 'remove';

export default function ProfilePage() {
  const { user, sessionId } = useAppSession();
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef(false);
  const [action, setAction] = useState<Action | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [crop, setCrop] = useState<HTMLImageElement | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean }>();
  const [cropError, setCropError] = useState('');
  const name = draft ?? user.fullName;

  async function run(kind: Action, work: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setAction(kind);
    setFeedback(undefined);
    setCropError('');
    try {
      await work();
    } catch (error) {
      const message = error instanceof AvatarUploadError || (kind === 'read' && error instanceof Error)
        ? error.message : errorMessage(error);
      if (kind === 'avatar') setCropError(message);
      else setFeedback({ text: message, error: true });
    } finally {
      setAction(null);
      pending.current = false;
    }
  }

  function saved(next: User, text: string) {
    updateSessionUser(sessionId, next);
    setFeedback({ text, error: false });
  }

  return <main className="profile-page">
    <h1>Thông tin cá nhân</h1>
    {feedback && <p className={`notice ${feedback.error ? 'notice-error' : 'notice-success'}`} role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
    <section className="profile-card panel" aria-labelledby="avatar-heading">
      <div className="profile-avatar-row">
        <AccountAvatar user={user} className="profile-avatar" />
        <div>
          <h2 id="avatar-heading">Ảnh đại diện</h2>
          <p className="muted">JPEG, PNG hoặc WebP, tối đa 5 MB.</p>
          <div className="profile-avatar-actions">
            <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void run('read', async () => setCrop(await readAvatar(file)));
            }} />
            <button type="button" className="secondary-button" disabled={!!action} onClick={() => input.current?.click()}>
              {action === 'read' ? <LoaderCircle size={16} className="spin" /> : <ImagePlus size={16} />} Thay đổi ảnh
            </button>
            {user.hasAvatar && <button type="button" className="secondary-button profile-remove" disabled={!!action || confirmRemove} onClick={() => setConfirmRemove(true)}>
              <Trash2 size={16} /> Xóa ảnh
            </button>}
          </div>
        </div>
      </div>
      {confirmRemove && <div className="profile-remove-confirm">
        <p>Dùng lại ảnh đại diện mặc định?</p>
        <div className="profile-avatar-actions">
          <button type="button" className="secondary-button" disabled={!!action} onClick={() => setConfirmRemove(false)}>Hủy</button>
          <button type="button" className="primary-button" disabled={!!action} onClick={() => void run('remove', async () => {
            saved(await removeAvatar(sessionId), 'Đã xóa ảnh đại diện.');
            setConfirmRemove(false);
          })}>{action === 'remove' ? 'Đang xóa…' : 'Xác nhận xóa ảnh'}</button>
        </div>
      </div>}
    </section>
    <section className="profile-card panel" aria-labelledby="account-heading">
      <h2 id="account-heading">Thông tin tài khoản</h2>
      <form className="profile-form" onSubmit={(event) => {
        event.preventDefault();
        if (!name.trim() || name.trim() === user.fullName) return;
        void run('name', async () => {
          saved(await saveProfile(sessionId, name.trim()), 'Đã lưu thông tin cá nhân.');
          setDraft(null);
        });
      }}>
        <Field label="Họ và tên" name="fullName" autoComplete="name" value={name} maxLength={100} required disabled={!!action} onChange={(event) => setDraft(event.target.value)} />
        <dl className="profile-details">
          <div><dt>Email tài khoản</dt><dd>{user.email}</dd></div>
          <div><dt>Ngày tham gia</dt><dd><time dateTime={user.createdAt}>{dateFormat.format(new Date(user.createdAt))}</time></dd></div>
        </dl>
        <div className="profile-form-actions">
          <button type="submit" className="primary-button" disabled={!!action || !name.trim() || name.trim() === user.fullName}>
            {action === 'name' ? <LoaderCircle size={16} className="spin" /> : <Save size={16} />}
            {action === 'name' ? 'Đang lưu…' : 'Lưu thay đổi'}
          </button>
        </div>
      </form>
    </section>
    {crop && <AvatarCrop image={crop} busy={action === 'avatar'} error={cropError} close={() => setCrop(null)} save={(image) => run('avatar', async () => {
      saved(await uploadAvatar(sessionId, image), 'Đã cập nhật ảnh đại diện.');
      setCrop(null);
      setConfirmRemove(false);
    })} />}
  </main>;
}
