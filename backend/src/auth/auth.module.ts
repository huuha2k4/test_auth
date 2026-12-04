import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { authSettings } from '../common/settings';
import { PrismaModule } from '../prisma/prisma.module';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { RefreshSessionsService } from './refresh-sessions.service';
import { AuthCookieOriginGuard } from './session-cookie';
import { JwtStrategy, jwtAudience, jwtIssuer } from './strategies/jwt.strategy';

@Module({
  imports: [
    UsersModule,
    PrismaModule,
    PassportModule,
    JwtModule.registerAsync({
      useFactory: () => {
        const { secret, expiresIn } = authSettings();
        return { secret, signOptions: { expiresIn, algorithm: 'HS256', issuer: jwtIssuer, audience: jwtAudience } };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, RefreshSessionsService, AuthCookieOriginGuard],
})
export class AuthModule {}
