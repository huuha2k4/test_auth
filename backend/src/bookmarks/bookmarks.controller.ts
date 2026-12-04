import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtGuard } from '../auth/guards/jwt.guard';
import { BookmarksService } from './bookmarks.service';
import { CreateBookmarkDto } from './dto/create-bookmark.dto';
import { QueryBookmarkDto } from './dto/query-bookmark.dto';
import { ReorderBookmarksDto } from './dto/reorder-bookmarks.dto';
import { FavoriteBookmarkDto, UpdateBookmarkDto } from './dto/update-bookmark.dto';

type AuthenticatedRequest = { user: { id: string } };

@ApiTags('Web & API')
@ApiBearerAuth()
@UseGuards(JwtGuard)
@Controller('bookmarks')
export class BookmarksController {
  constructor(private readonly bookmarks: BookmarksService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách website đã lưu' })
  list(@Req() req: AuthenticatedRequest, @Query() query: QueryBookmarkDto) {
    return this.bookmarks.list(req.user.id, query);
  }

  @Post()
  @ApiOperation({ summary: 'Thêm website' })
  create(@Req() req: AuthenticatedRequest, @Body() dto: CreateBookmarkDto) {
    return this.bookmarks.create(req.user.id, dto);
  }

  @Patch('reorder')
  @ApiOperation({ summary: 'Đổi thứ tự các website trong cùng danh mục' })
  reorder(@Req() req: AuthenticatedRequest, @Body() dto: ReorderBookmarksDto) {
    return this.bookmarks.reorder(req.user.id, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Xem website đã lưu' })
  find(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.bookmarks.find(req.user.id, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Chỉnh sửa website' })
  update(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateBookmarkDto) {
    return this.bookmarks.update(req.user.id, id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Xóa website' })
  remove(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.bookmarks.remove(req.user.id, id);
  }

  @Patch(':id/favorite')
  @ApiOperation({ summary: 'Cập nhật trạng thái yêu thích' })
  favorite(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: FavoriteBookmarkDto) {
    return this.bookmarks.favorite(req.user.id, id, dto.isFavorite);
  }
}
