import { ArrowLeft, BookOpen, CircleAlert, Eye, Pencil, RefreshCw, Star } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { errorMessage } from '../api';
import { useAppSession } from '../app-layout';
import { getDocument, recordDocumentViewed, setDocumentFavorite } from './knowledge-api';
import type { KnowledgeDocumentDetail } from './knowledge-api';
import { KnowledgeReader } from './knowledge-reader';
import './knowledge.css';

const KnowledgeEditor = lazy(() => import('./knowledge-editor'));

const fullDateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' });

export default function KnowledgeDocumentPage() {
  useAppSession();
  const { documentId } = useParams<{ documentId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [doc, setDoc] = useState<KnowledgeDocumentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [dirty, setDirty] = useState(false);

  const isEditing = searchParams.get('mode') === 'edit';

  useEffect(() => {
    if (!documentId) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');

    void getDocument(documentId, controller.signal)
      .then((detail) => {
        if (controller.signal.aborted) return;
        setDoc(detail);
        setLoading(false);
        void recordDocumentViewed(documentId).catch(() => {});
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(errorMessage(err));
        setLoading(false);
      });

    return () => controller.abort();
  }, [documentId, reloadKey]);

  const backHref = doc?.folderId ? `/knowledge/folders/${doc.folderId}` : '/knowledge';

  function handleBack() {
    if (dirty && !window.confirm('Bạn có thay đổi chưa được lưu. Bạn vẫn muốn rời khỏi trang?')) {
      return;
    }
    navigate(backHref);
  }

  function toggleMode() {
    if (isEditing) {
      if (dirty && !window.confirm('Có thay đổi chưa lưu. Chuyển sang chế độ đọc ngay?')) {
        return;
      }
      setSearchParams({}, { replace: true });
    } else {
      setSearchParams({ mode: 'edit' }, { replace: true });
    }
  }

  async function toggleFavorite() {
    if (!doc) return;
    const next = !doc.isFavorite;
    setDoc({ ...doc, isFavorite: next });
    try {
      const updated = await setDocumentFavorite(doc.id, next);
      setDoc((prev) => (prev ? { ...prev, isFavorite: updated.isFavorite } : prev));
    } catch {
      setDoc((prev) => (prev ? { ...prev, isFavorite: !next } : prev));
    }
  }

  return (
    <main className="knowledge-doc-page">
      <header className="knowledge-doc-topbar">
        <div className="knowledge-doc-topbar-left">
          <button type="button" className="secondary-button" onClick={handleBack}>
            <ArrowLeft size={16} />
            <span>Quay lại</span>
          </button>
          {doc && (
            <span className="knowledge-doc-updated">
              Cập nhật {fullDateFormat.format(new Date(doc.updatedAt))}
            </span>
          )}
        </div>

        {doc && (
          <div className="knowledge-doc-topbar-actions">
            <button
              type="button"
              className={`icon-button${doc.isFavorite ? ' is-starred' : ''}`}
              aria-label={doc.isFavorite ? 'Bỏ yêu thích' : 'Đánh dấu yêu thích'}
              aria-pressed={doc.isFavorite}
              onClick={() => void toggleFavorite()}
            >
              <Star size={17} fill={doc.isFavorite ? 'currentColor' : 'none'} />
            </button>

            <button
              type="button"
              className={isEditing ? 'secondary-button' : 'primary-button knowledge-primary-btn'}
              onClick={toggleMode}
            >
              {isEditing ? <Eye size={16} /> : <Pencil size={16} />}
              <span>{isEditing ? 'Chế độ đọc' : 'Chỉnh sửa'}</span>
            </button>
          </div>
        )}
      </header>

      {loading ? (
        <div className="knowledge-empty" role="status">
          <BookOpen size={28} />
          <p>Đang tải nội dung tài liệu…</p>
        </div>
      ) : error || !doc ? (
        <div className="knowledge-empty" role="alert">
          <CircleAlert size={28} />
          <h3>Không mở được tài liệu</h3>
          <p>{error || 'Tài liệu không tồn tại hoặc đã bị xóa.'}</p>
          <div className="knowledge-empty-actions">
            <Link to="/knowledge" className="secondary-button">
              Về Kho kiến thức
            </Link>
            <button type="button" className="primary-button knowledge-primary-btn" onClick={() => setReloadKey((k) => k + 1)}>
              <RefreshCw size={15} /> Thử lại
            </button>
          </div>
        </div>
      ) : isEditing ? (
        <Suspense
          fallback={
            <div className="knowledge-empty" role="status">
              Đang tải trình soạn thảo…
            </div>
          }
        >
          <KnowledgeEditor
            document={doc}
            onDirtyChange={setDirty}
            onDocumentSynced={(updated) => setDoc(updated)}
          />
        </Suspense>
      ) : (
        <KnowledgeReader title={doc.title} doc={doc.content} />
      )}
    </main>
  );
}
