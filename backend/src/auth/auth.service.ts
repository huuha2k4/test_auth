import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { compare, hash } from 'bcrypt';
import { randomUUID } from 'node:crypto';
import { accessTokenSeconds } from '../common/settings';
import { UsersService } from '../users/users.service';
import type { UserProfileRow } from '../users/users.repository';
import { LoginDto, RegisterDto } from './dto/auth.dto';
import { RefreshSessionsService } from './refresh-sessions.service';

const bcryptCost = 12;

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly sessions: RefreshSessionsService,
  ) {}

  async register(dto: RegisterDto) {
    if (await this.users.findIdByEmail(dto.email)) {
      throw new ConflictException('Email này đã được đăng ký.');
    }

    return this.users.create(dto.fullName, dto.email, await hash(dto.password, bcryptCost));
  }

  async login(dto: LoginDto, previousRefreshToken: string | undefined) {
    const credentials = await this.users.findCredentialsByEmail(dto.email);
    if (!credentials) {
      await hash(dto.password, bcryptCost);
    }

    if (!credentials || !(await compare(dto.password, credentials.passwordHash))) {
      throw new UnauthorizedException('Email hoặc mật khẩu không đúng.');
    }

    const user = await this.users.recordLogin(credentials.id);
    await this.sessions.revoke(previousRefreshToken);
    const session = await this.sessions.create(user.id);
    return { session, data: await this.access(session.id, user) };
  }

  async refresh(token: string | undefined) {
    const { user, ...session } = await this.sessions.rotate(token);
    return { session, data: await this.access(session.id, user) };
  }

  logout(token: string | undefined) {
    return this.sessions.revoke(token);
  }

  private async access(sessionId: string, row: UserProfileRow) {
    const [accessToken, user] = await Promise.all([
      this.jwt.signAsync({ sub: row.id, sid: sessionId }, { jwtid: randomUUID() }),
      this.users.present(row),
    ]);
    return { accessToken, expiresIn: accessTokenSeconds, sessionId, user };
  }

  profile(id: string) {
    return this.users.profile(id);
  }
}
