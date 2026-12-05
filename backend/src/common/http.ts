import {
  ArgumentsHost, CallHandler, Catch, ExceptionFilter, HttpException, Injectable, NestInterceptor,
} from '@nestjs/common';
import type { Response } from 'express';
import { map } from 'rxjs';
import { Prisma } from '../generated/prisma/client';
import { ApiCodedException } from './api-coded.exception';

const statusMessages: Record<number, string> = {
  400: 'Dữ liệu gửi lên không hợp lệ.',
  401: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.',
  403: 'Bạn không có quyền truy cập.',
  404: 'Không tìm thấy đường dẫn.',
  413: 'Dữ liệu gửi lên quá lớn.',
  429: 'Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau.',
  503: 'Cơ sở dữ liệu tạm thời không khả dụng. Vui lòng thử lại.',
};

export class DatabaseHealthException extends HttpException {
  constructor(readonly responseTimeMs: number) {
    super(statusMessages[503], 503);
  }
}

export class StorageUnavailableException extends HttpException {
  constructor() {
    super('Kho lưu trữ tạm thời không khả dụng. Vui lòng thử lại.', 503);
  }
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    if (response.headersSent) {
      response.end();
      return;
    }
    if (error instanceof HttpException) {
      if (error instanceof ApiCodedException) {
        response.status(error.getStatus()).json({
          success: false,
          error: { code: error.code, message: error.message },
          ...(error.data ? { data: error.data } : {}),
        });
        return;
      }
      const status = error.getStatus();
      const payload = error.getResponse();
      const details = typeof payload === 'object' && 'message' in payload ? payload.message : undefined;
      const message = typeof payload === 'string' && (status < 500 || error instanceof StorageUnavailableException)
        ? payload
        : statusMessages[status] ?? 'Máy chủ chưa thể xử lý yêu cầu. Vui lòng thử lại.';
      response.status(status).json({
        success: false,
        error: { message, ...(Array.isArray(details) ? { details } : {}) },
        ...(error instanceof DatabaseHealthException
          ? { data: { status: 'down', responseTimeMs: error.responseTimeMs } }
          : {}),
      });
      return;
    }

    const prismaCode = error instanceof Prisma.PrismaClientKnownRequestError ? error.code : '';
    const isDatabaseUnavailable = error instanceof Prisma.PrismaClientInitializationError ||
      ['P1000', 'P1001', 'P1002', 'P1003', 'P1008', 'P1010', 'P1011', 'P1017', 'P2024', 'P2037'].includes(prismaCode);
    response.status(isDatabaseUnavailable ? 503 : 500).json({
      success: false,
      error: {
        message: isDatabaseUnavailable
          ? statusMessages[503]
          : 'Máy chủ chưa thể xử lý yêu cầu. Vui lòng thử lại.',
      },
    });
  }
}

@Injectable()
export class ApiResponseInterceptor implements NestInterceptor {
  intercept(_context: unknown, next: CallHandler) {
    return next.handle().pipe(map((data) => ({ success: true, data })));
  }
}
