import { useEffect, useId, useRef, useState } from 'react';
import { LoaderCircle, X } from 'lucide-react';

const maximumInputBytes = 5 * 1024 * 1024;

export async function readAvatar(file: File) {
  if (!file.size || file.size > maximumInputBytes) throw new Error('Vui lòng chọn ảnh có kích thước tối đa 5 MB.');
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const jpeg = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, index) => header[index] === byte);
  const webp = String.fromCharCode(...header.slice(0, 4)) === 'RIFF' && String.fromCharCode(...header.slice(8)) === 'WEBP';
  const mime = jpeg ? 'image/jpeg' : png ? 'image/png' : webp ? 'image/webp' : undefined;
  if (!mime || (file.type && file.type !== mime)) throw new Error('Vui lòng chọn ảnh JPEG, PNG hoặc WebP hợp lệ.');

  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > 25_000_000) {
      throw new Error('Invalid dimensions');
    }
    return image;
  } catch {
    throw new Error('Không đọc được ảnh hoặc ảnh có độ phân giải quá lớn.');
  } finally {
    URL.revokeObjectURL(source);
  }
}

export function AvatarCrop({ image, busy, error, close, save }: {
  image: HTMLImageElement; busy: boolean; error: string; close: () => void; save: (image: Blob) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const headingId = useId();
  const [zoom, setZoom] = useState(1);
  const [horizontal, setHorizontal] = useState(50);
  const [vertical, setVertical] = useState(50);
  const [encoding, setEncoding] = useState(false);
  const [encodingError, setEncodingError] = useState('');
  const size = Math.min(image.naturalWidth, image.naturalHeight) / zoom;
  const resolution = Math.max(1, Math.min(512, Math.floor(size)));
  const locked = busy || encoding;

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!context) return;
    const sourceX = (image.naturalWidth - size) * horizontal / 100;
    const sourceY = (image.naturalHeight - size) * vertical / 100;
    context.clearRect(0, 0, resolution, resolution);
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, sourceX, sourceY, size, size, 0, 0, resolution, resolution);
  }, [image, size, horizontal, vertical, resolution]);

  function submitCrop() {
    if (!canvas.current || locked) return;
    setEncoding(true);
    setEncodingError('');
    canvas.current.toBlob((result) => {
      setEncoding(false);
      if (result) void save(result);
      else setEncodingError('Không thể tạo ảnh từ vùng đã chọn.');
    }, 'image/webp', 0.94);
  }

  return <dialog ref={dialog} className="avatar-crop-dialog" aria-labelledby={headingId} onCancel={(event) => {
    event.preventDefault();
    if (!locked) close();
  }}>
    <header>
      <h2 id={headingId}>Cắt ảnh đại diện</h2>
      <button type="button" className="icon-button" aria-label="Đóng" disabled={locked} onClick={close}><X size={19} /></button>
    </header>
    <canvas ref={canvas} width={resolution} height={resolution} role="img" aria-label="Xem trước ảnh đại diện tỷ lệ 1:1" />
    <div className="avatar-crop-controls">
      <label>Thu phóng<input type="range" min="1" max="3" step="0.05" value={zoom} disabled={locked} onChange={(event) => setZoom(event.target.valueAsNumber)} /></label>
      <label>Vị trí ngang<input type="range" min="0" max="100" value={horizontal} disabled={locked || image.naturalWidth <= size} onChange={(event) => setHorizontal(event.target.valueAsNumber)} /></label>
      <label>Vị trí dọc<input type="range" min="0" max="100" value={vertical} disabled={locked || image.naturalHeight <= size} onChange={(event) => setVertical(event.target.valueAsNumber)} /></label>
    </div>
    {(error || encodingError) && <p className="notice notice-error" role="alert">{encodingError || error}</p>}
    <footer>
      <button type="button" className="secondary-button" disabled={locked} onClick={close}>Hủy</button>
      <button type="button" className="primary-button" disabled={locked} onClick={submitCrop}>
        {locked && <LoaderCircle size={16} className="spin" />}{locked ? 'Đang tải ảnh…' : 'Lưu ảnh đại diện'}
      </button>
    </footer>
  </dialog>;
}
