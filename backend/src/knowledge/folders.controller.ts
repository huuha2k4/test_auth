import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtGuard } from '../auth/guards/jwt.guard';
import { CreateFolderDto, FolderListDto, MoveFolderDto, PageDto, ReorderFoldersDto, UpdateFolderDto } from './dto/knowledge.dto';
import { FoldersService } from './folders.service';
import type { AuthenticatedRequest } from './knowledge-db';

@ApiTags('Kho kiến thức · Thư mục')
@ApiBearerAuth()
@UseGuards(JwtGuard)
@Controller('knowledge/folders')
export class FoldersController {
  constructor(private readonly folders: FoldersService) {}

  @Get()
  list(@Req() request: AuthenticatedRequest, @Query() query: FolderListDto) {
    return this.folders.list(request.user.id, query);
  }

  @Get('tree')
  tree(@Req() request: AuthenticatedRequest) {
    return this.folders.tree(request.user.id);
  }

  @Get(':id')
  find(@Req() request: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.folders.find(request.user.id, id);
  }

  @Get(':id/contents')
  contents(@Req() request: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Query() query: PageDto) {
    return this.folders.contents(request.user.id, id, query);
  }

  @Post()
  create(@Req() request: AuthenticatedRequest, @Body() dto: CreateFolderDto) {
    return this.folders.create(request.user.id, dto);
  }

  @Patch('reorder')
  reorder(@Req() request: AuthenticatedRequest, @Body() dto: ReorderFoldersDto) {
    return this.folders.reorder(request.user.id, dto);
  }

  @Patch(':id')
  update(@Req() request: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateFolderDto) {
    return this.folders.update(request.user.id, id, dto);
  }

  @Patch(':id/move')
  move(@Req() request: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MoveFolderDto) {
    return this.folders.move(request.user.id, id, dto.parentId);
  }

  @Delete(':id')
  remove(@Req() request: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.folders.remove(request.user.id, id);
  }
}
