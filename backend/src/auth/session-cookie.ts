import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import { frontendOrigins } from '../common/settings';

export const refreshCookieName = '__Secure-hahome-refresh';
const cookieOptions: CookieOptions = { httpOnly: true, secure: true, sameSite: 'strict', path: '/api/auth' };

export function readRefreshCookie(request: Request) {
  const prefix = `${refreshCookieName}=`;
  const matches = request.headers.cookie?.split(';').map((part) => part.trim()).filter((part) => part.startsWith(prefix));
  return matches?.length === 1 ? matches[0].slice(prefix.length) : undefined;
}

export function writeRefreshCookie(response: Response, token: string, expiresAt: Date) {
  response.cookie(refreshCookieName, token, { ...cookieOptions, maxAge: Math.max(0, expiresAt.getTime() - Date.now()) });
}

export function clearRefreshCookie(response: Response) {
  response.clearCookie(refreshCookieName, cookieOptions);
}

@Injectable()
export class AuthCookieOriginGuard implements CanActivate {
  private readonly origins = new Set(frontendOrigins());

  canActivate(context: ExecutionContext) {
    const { origin } = context.switchToHttp().getRequest<Request>().headers;
    if (!origin || !this.origins.has(origin)) {
      throw new ForbiddenException('Nguồn yêu cầu xác thực không được phép.');
    }
    return true;
  }
}
