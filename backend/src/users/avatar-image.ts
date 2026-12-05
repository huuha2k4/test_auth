import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import sharp from 'sharp';
import { rasterImageType, rasterImageTypes, type RasterImageType } from '../common/image-content';

export const maxAvatarBytes = 5 * 1024 * 1024;
export const avatarTypes = rasterImageTypes;
export type AvatarType = RasterImageType;
const uuidFile = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.webp$/;

export function ownedAvatarKey(userId: string, key: string | null): key is string {
  const prefix = `avatars/${userId}/`;
  return !!key && key.startsWith(prefix) && uuidFile.test(key.slice(prefix.length));
}

export async function normalizeAvatar(bytes: Buffer, mime: AvatarType) {
  if (bytes.length > maxAvatarBytes) throw new PayloadTooLargeException('Ảnh đại diện tối đa 5 MB.');
  if (rasterImageType(bytes) !== mime) throw new BadRequestException('Nội dung ảnh không khớp định dạng JPEG, PNG hoặc WebP đã chọn.');
  try {
    const image = sharp(bytes, { limitInputPixels: 25_000_000, failOn: 'warning' }).autoOrient();
    const { width, height } = await image.metadata();
    if (!width || !height) throw new Error('Invalid dimensions');
    const side = Math.min(width, height, 512);
    return await image.resize(side, side, { fit: 'cover' }).webp({ quality: 86 }).toBuffer();
  } catch {
    throw new BadRequestException('Ảnh không đọc được hoặc có kích thước điểm ảnh quá lớn.');
  }
}
