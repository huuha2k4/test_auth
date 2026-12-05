import { HttpException } from '@nestjs/common';

export class ApiCodedException extends HttpException {
  constructor(status: number, readonly code: string, message: string, readonly data?: Record<string, string>) {
    super(message, status);
  }
}
