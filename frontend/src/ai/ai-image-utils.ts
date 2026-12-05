import { AI_IMAGE_LIMITS, AI_SUPPORTED_IMAGE_TYPES } from './ai-api';
import type { AiSupportedImageMime } from './ai-api';

export interface PreparedLocalImage {
  blob: Blob;
  fileName: string;
  mimeType: AiSupportedImageMime;
  fileSize: number;
  width: number;
  height: number;
  compressed: boolean;
}

function isSupportedMime(type: string): type is AiSupportedImageMime {
  return (AI_SUPPORTED_IMAGE_TYPES as readonly string[]).includes(type);
}

function sanitizeFileName(name: string, mime: AiSupportedImageMime): string {
  const cleaned = name.replace(/[/\\\x00-\x1f\x7f]/g, '_').trim();
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  if (!cleaned) return `image.${ext}`;
  return cleaned.slice(0, 255);
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: AiSupportedImageMime, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mime, quality);
  });
}

async function decodeImageWithOrientation(file: File): Promise<{
  source: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  release: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement if createImageBitmap options are unsupported
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Không thể đọc tệp hình ảnh.'));
      el.src = url;
    });
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      release: () => {},
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Browser-side image validation and conditional optimization:
 * - Validates JPEG / PNG / WebP
 * - Preserves small images untouched if already within byte, dimension, and pixel limits
 * - Never enlarges small images
 * - Keeps crispness for screenshots/code/diagrams
 */
export async function prepareImageForUpload(file: File): Promise<PreparedLocalImage> {
  if (!isSupportedMime(file.type)) {
    throw new Error(`Định dạng "${file.name}" không được hỗ trợ. Chỉ hỗ trợ JPEG, PNG và WebP.`);
  }

  const decoded = await decodeImageWithOrientation(file);
  try {
    const { width, height } = decoded;
    if (width <= 0 || height <= 0) {
      throw new Error(`Không thể xác định kích thước ảnh "${file.name}".`);
    }

    const withinSize = file.size <= AI_IMAGE_LIMITS.maxBytesPerImage;
    const withinDimension = width <= AI_IMAGE_LIMITS.maxDimension && height <= AI_IMAGE_LIMITS.maxDimension;
    const withinPixels = width * height <= AI_IMAGE_LIMITS.maxPixels;

    // Skip re-compressing small images that already meet all backend limits
    if (withinSize && withinDimension && withinPixels) {
      return {
        blob: file,
        fileName: sanitizeFileName(file.name, file.type),
        mimeType: file.type,
        fileSize: file.size,
        width,
        height,
        compressed: false,
      };
    }

    // Compute scale factor only to shrink oversized images; never upscale
    let scale = 1;
    const maxSide = Math.max(width, height);
    if (maxSide > AI_IMAGE_LIMITS.maxDimension) {
      scale = Math.min(scale, AI_IMAGE_LIMITS.maxDimension / maxSide);
    }
    if (width * height * scale * scale > AI_IMAGE_LIMITS.maxPixels) {
      scale = Math.min(scale, Math.sqrt(AI_IMAGE_LIMITS.maxPixels / (width * height)));
    }

    // Keep text/code/diagrams sharp: try high-res first, step down only if still > 2 MiB
    const targetMime: AiSupportedImageMime =
      file.type === 'image/png' ? 'image/webp' : file.type;
    const qualities = [0.92, 0.85, 0.78];

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Trình duyệt không hỗ trợ xử lý hình ảnh.');

    for (let pass = 0; pass < 3; pass++) {
      const passScale = pass === 0 ? scale : scale * Math.pow(0.8, pass);
      const targetW = Math.max(1, Math.round(width * passScale));
      const targetH = Math.max(1, Math.round(height * passScale));

      canvas.width = targetW;
      canvas.height = targetH;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.clearRect(0, 0, targetW, targetH);
      ctx.drawImage(decoded.source, 0, 0, targetW, targetH);

      for (const quality of qualities) {
        const blob = await canvasToBlob(canvas, targetMime, quality);
        if (blob && blob.size <= AI_IMAGE_LIMITS.maxBytesPerImage) {
          return {
            blob,
            fileName: sanitizeFileName(file.name, targetMime),
            mimeType: targetMime,
            fileSize: blob.size,
            width: targetW,
            height: targetH,
            compressed: true,
          };
        }
      }
    }

    throw new Error(`Ảnh "${file.name}" vượt quá giới hạn dung lượng (tối đa 2 MB mỗi ảnh).`);
  } finally {
    decoded.release();
  }
}
