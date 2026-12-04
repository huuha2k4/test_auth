import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { BookmarksRepository } from './bookmarks.repository';
import { BookmarkCategory, CreateBookmarkDto } from './dto/create-bookmark.dto';
import { QueryBookmarkDto } from './dto/query-bookmark.dto';
import { ReorderBookmarksDto } from './dto/reorder-bookmarks.dto';
import { UpdateBookmarkDto } from './dto/update-bookmark.dto';

const missingBookmark = 'Không tìm thấy website đã lưu.';
const secretKeys = new Set([
  'apikey', 'key', 'token', 'accesstoken', 'authtoken', 'bearertoken', 'refreshtoken', 'idtoken', 'password',
  'passwd', 'pwd', 'clientsecret', 'secret', 'signature', 'xamzsignature', 'xamzcredential', 'xgoogsignature', 'sig',
]);

function normalizeUrl(value: string) {
  const invalid = () => new BadRequestException('Đường dẫn phải là URL HTTP hoặc HTTPS hợp lệ.');
  // A colon can be a port in a scheme-less hostname such as localhost:3000.
  const port = /^(?:localhost|[^/:?#]+\.[^/:?#]+|\[[\da-f:]+\]):\d+(?:[/?#]|$)/i.test(value);
  const explicitScheme = /^[a-z][\w+.-]*:/i.test(value) && !port;
  if (/^[/?#]|[\u0000-\u0020\u007f\\]/.test(value) || (explicitScheme && !/^https?:\/\/[^/]/i.test(value))) {
    throw invalid();
  }

  let url: URL;
  try {
    url = new URL(explicitScheme ? value : `https://${value}`);
  } catch {
    throw invalid();
  }
  if (!url.hostname || url.href.length > 2048) throw invalid();

  const hashQuery = url.hash.slice(1).split('?').at(-1);
  const hidesSecret = (params: URLSearchParams) =>
    [...params.keys()].some((key) => secretKeys.has(key.toLowerCase().replace(/[^a-z]/g, '')));
  if (url.username || url.password || hidesSecret(url.searchParams) || hidesSecret(new URLSearchParams(hashQuery))) {
    throw new BadRequestException('Hãy xóa thông tin đăng nhập, API key hoặc token khỏi đường dẫn.');
  }
  return url.href;
}

@Injectable()
export class BookmarksService {
  constructor(private readonly bookmarks: BookmarksRepository) {}

  list(userId: string, query: QueryBookmarkDto) {
    return this.bookmarks.list(userId, query);
  }

  async find(userId: string, id: string) {
    const bookmark = await this.bookmarks.find(userId, id);
    if (!bookmark) throw new NotFoundException(missingBookmark);
    return bookmark;
  }

  create(userId: string, dto: CreateBookmarkDto) {
    return this.bookmarks.create(userId, dto.category ?? BookmarkCategory.OTHER, {
      name: dto.name,
      url: normalizeUrl(dto.url),
      description: dto.description || null,
      iconUrl: dto.icon_url ? normalizeUrl(dto.icon_url) : null,
    });
  }

  update(userId: string, id: string, dto: UpdateBookmarkDto) {
    if (Object.values(dto).every((value) => value === undefined)) {
      throw new BadRequestException('Hãy gửi ít nhất một trường cần chỉnh sửa.');
    }
    return this.whenFound(this.bookmarks.update(userId, id, dto.category, {
      name: dto.name,
      url: dto.url === undefined ? undefined : normalizeUrl(dto.url),
      description: dto.description === undefined ? undefined : dto.description || null,
      iconUrl: dto.icon_url === undefined ? undefined : dto.icon_url ? normalizeUrl(dto.icon_url) : null,
    }));
  }

  remove(userId: string, id: string) {
    return this.whenFound(this.bookmarks.remove(userId, id));
  }

  favorite(userId: string, id: string, isFavorite: boolean) {
    return this.whenFound(this.bookmarks.favorite(userId, id, isFavorite));
  }

  async reorder(userId: string, dto: ReorderBookmarksDto) {
    const result = await this.bookmarks.reorder(userId, dto.category, dto.ids);
    if (!result) throw new NotFoundException(missingBookmark);
    return result;
  }

  private async whenFound<T>(operation: Promise<T>) {
    try {
      return await operation;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new NotFoundException(missingBookmark);
      }
      throw error;
    }
  }
}
