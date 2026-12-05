import { BadRequestException, Injectable, Logger, NotFoundException, PayloadTooLargeException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import { authSettings } from '../common/settings';
import { StorageService } from '../storage/storage.service';
import { maxAvatarBytes, normalizeAvatar, ownedAvatarKey } from './avatar-image';
import type { PrepareAvatarDto } from './profile.dto';
import { UsersRepository } from './users.repository';
import { UsersService } from './users.service';

const uploadSeconds = 300;
const uploadAudience = 'hahome-avatar-upload';
type UploadClaims = PrepareAvatarDto & { uploadId: string };

@Injectable()
export class AvatarService {
  private readonly logger = new Logger(AvatarService.name);

  constructor(
    private readonly storage: StorageService,
    private readonly repository: UsersRepository,
    private readonly users: UsersService,
    private readonly jwt: JwtService,
  ) {}

  async prepare(userId: string, input: PrepareAvatarDto) {
    const uploadId = randomUUID();
    const path = this.stagedKey(userId, uploadId);
    const [uploadUrl, ticket] = await Promise.all([
      this.storage.presignUpload(path, input.contentType, input.size, uploadSeconds),
      this.jwt.signAsync({ ...input, uploadId }, {
        secret: authSettings().secret, algorithm: 'HS256', audience: uploadAudience,
        subject: userId, expiresIn: uploadSeconds,
      }),
    ]);
    return { uploadUrl, ticket, expiresIn: uploadSeconds };
  }

  async confirm(userId: string, ticket: string) {
    const claims = await this.jwt.verifyAsync<UploadClaims>(ticket, {
      secret: authSettings().secret, algorithms: ['HS256'], audience: uploadAudience, subject: userId,
    }).catch(() => null);
    if (!claims) throw new BadRequestException('Phiên tải ảnh hết hạn hoặc không hợp lệ.');

    const staged = this.stagedKey(userId, claims.uploadId);
    const object = await this.storage.head(staged);
    if (!object) throw new NotFoundException('Không tìm thấy ảnh đã tải lên.');

    try {
      if (object.size !== undefined && object.size > maxAvatarBytes) throw new PayloadTooLargeException('Ảnh đại diện tối đa 5 MB.');
      if (object.size !== claims.size || object.contentType !== claims.contentType) {
        throw new BadRequestException('Kích thước hoặc định dạng ảnh không khớp phiên tải lên.');
      }
      const bytes = await this.storage.download(staged, claims.size, object.etag);
      if (!bytes) throw new NotFoundException('Không tìm thấy ảnh đã tải lên.');
      if (bytes.length !== claims.size) throw new BadRequestException('Kích thước ảnh đã tải lên không hợp lệ.');
      const avatar = await normalizeAvatar(bytes, claims.contentType);
      const key = `avatars/${userId}/${randomUUID()}.webp`;

      try {
        await this.storage.upload(key, avatar, 'image/webp', 'private, max-age=3600');
      } catch (error) {
        await this.cleanup(key);
        throw error;
      }

      let saved;
      try {
        saved = await this.repository.replaceAvatar(userId, key);
      } catch (error) {
        // A dropped connection can leave the transaction outcome unknown.
        const current = await this.repository.findProfile(userId).catch(() => undefined);
        if (current !== undefined && current?.avatarKey !== key) await this.cleanup(key);
        else if (current === undefined) this.logger.warn('Không xác minh được giao dịch ảnh đại diện để dọn tệp.');
        throw error;
      }
      if (!saved) {
        await this.cleanup(key);
        throw new NotFoundException('Không tìm thấy hồ sơ.');
      }
      if (ownedAvatarKey(userId, saved.previousKey)) await this.cleanup(saved.previousKey);
      return this.users.present(saved.user);
    } finally {
      await this.cleanup(staged);
    }
  }

  async remove(userId: string) {
    const saved = await this.repository.replaceAvatar(userId, null);
    if (!saved) throw new NotFoundException('Không tìm thấy hồ sơ.');
    if (ownedAvatarKey(userId, saved.previousKey)) await this.cleanup(saved.previousKey);
    return this.users.present(saved.user);
  }

  private stagedKey(userId: string, uploadId: string) {
    return `avatar-uploads/${userId}/${uploadId}`;
  }

  private async cleanup(key: string) {
    await this.storage.delete(key).catch(() => this.logger.warn('Không dọn được một tệp ảnh đại diện.'));
  }
}
