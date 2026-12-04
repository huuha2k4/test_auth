import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../prisma/prisma.service';
import { DatabaseHealthException } from './http';

@ApiTags('Kiểm tra kết nối')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: 'Kiểm tra API' })
  api() {
    return { status: 'up' };
  }

  @Get('db')
  @ApiOperation({ summary: 'Kiểm tra PostgreSQL' })
  @ApiResponse({ status: 503, description: 'Không kết nối được PostgreSQL.' })
  async database() {
    const start = performance.now();
    try {
      await this.prisma.client.$queryRaw`SELECT 1`;
      return { status: 'up', responseTimeMs: Math.round(performance.now() - start) };
    } catch {
      throw new DatabaseHealthException(Math.round(performance.now() - start));
    }
  }
}
