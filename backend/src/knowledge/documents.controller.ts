import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtGuard } from '../auth/guards/jwt.guard';
import { DocumentsService } from './documents.service';
import { CreateDocumentDto, DocumentListDto, FavoriteDocumentDto, MoveDocumentDto, PageDto, ReorderDocumentsDto, UpdateDocumentDto } from './dto/knowledge.dto';
import type { AuthenticatedRequest } from './knowledge-db';

@ApiTags('Kho kiến thức · Tài liệu')
@ApiBearerAuth()
@UseGuards(JwtGuard)
@Controller('knowledge/documents')
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get()
  list(@Req() request: AuthenticatedRequest, @Query() query: DocumentListDto) {
    return this.documents.list(request.user.id, query);
  }

  @Get('favorites')
  favorites(@Req() request: AuthenticatedRequest, @Query() query: PageDto) {
    return this.documents.favorites(request.user.id, query);
  }

  @Get('recent')
  recent(@Req() request: AuthenticatedRequest, @Query() query: PageDto) {
    return this.documents.recent(request.user.id, query);
  }

  @Get(':id')
  find(@Req() request: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.documents.find(request.user.id, id);
  }

  @Post()
  create(@Req() request: AuthenticatedRequest, @Body() dto: CreateDocumentDto) {
    return this.documents.create(request.user.id, dto);
  }

  @Patch('reorder')
  reorder(@Req() request: AuthenticatedRequest, @Body() dto: ReorderDocumentsDto) {
    return this.documents.reorder(request.user.id, dto);
  }

  @Patch(':id')
  update(@Req() request: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateDocumentDto) {
    return this.documents.update(request.user.id, id, dto);
  }

  @Patch(':id/move')
  move(@Req() request: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MoveDocumentDto) {
    return this.documents.move(request.user.id, id, dto.folderId);
  }

  @Patch(':id/favorite')
  favorite(@Req() request: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: FavoriteDocumentDto) {
    return this.documents.favorite(request.user.id, id, dto.isFavorite);
  }

  @Patch(':id/viewed')
  viewed(@Req() request: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.documents.viewed(request.user.id, id);
  }

  @Post(':id/duplicate')
  duplicate(@Req() request: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.documents.duplicate(request.user.id, id);
  }

  @Delete(':id')
  remove(@Req() request: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.documents.remove(request.user.id, id);
  }
}
