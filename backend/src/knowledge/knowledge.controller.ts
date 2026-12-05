import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtGuard } from '../auth/guards/jwt.guard';
import { SearchDto } from './dto/knowledge.dto';
import type { AuthenticatedRequest } from './knowledge-db';
import { KnowledgeService } from './knowledge.service';

@ApiTags('Kho kiến thức')
@ApiBearerAuth()
@UseGuards(JwtGuard)
@Controller('knowledge')
export class KnowledgeController {
  constructor(private readonly knowledge: KnowledgeService) {}

  @Get('search')
  search(@Req() request: AuthenticatedRequest, @Query() query: SearchDto) {
    return this.knowledge.search(request.user.id, query);
  }

  @Get('overview')
  overview(@Req() request: AuthenticatedRequest) {
    return this.knowledge.overview(request.user.id);
  }
}
