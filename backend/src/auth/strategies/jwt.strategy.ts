import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { isUUID } from 'class-validator';
import { authSettings } from '../../common/settings';
import { RefreshSessionsService } from '../refresh-sessions.service';

export const jwtIssuer = 'hacore-auth';
export const jwtAudience = 'hacore-auth-web';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly sessions: RefreshSessionsService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: authSettings().secret,
      algorithms: ['HS256'],
      issuer: jwtIssuer,
      audience: jwtAudience,
    });
  }

  async validate(payload: { sub?: unknown; sid?: unknown; exp?: unknown }) {
    if (typeof payload.exp !== 'number' || typeof payload.sub !== 'string' || !isUUID(payload.sub) ||
        typeof payload.sid !== 'string' || !isUUID(payload.sid) || !(await this.sessions.isActive(payload.sid, payload.sub))) {
      throw new UnauthorizedException();
    }
    return { id: payload.sub };
  }
}
