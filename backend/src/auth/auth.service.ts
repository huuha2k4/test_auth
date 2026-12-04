import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { compare, hash } from 'bcrypt';
import { UsersService } from '../users/users.service';
import { LoginDto, RegisterDto } from './dto/auth.dto';

const bcryptCost = 12;

@Injectable()
export class AuthService {
  constructor(private readonly users: UsersService, private readonly jwt: JwtService) {}

  async register(dto: RegisterDto) {
    if (await this.users.findIdByEmail(dto.email)) {
      throw new ConflictException('Email này đã được đăng ký.');
    }

    return this.users.create(dto.fullName, dto.email, await hash(dto.password, bcryptCost));
  }

  async login(dto: LoginDto) {
    const credentials = await this.users.findCredentialsByEmail(dto.email);
    if (!credentials) {
      await hash(dto.password, bcryptCost);
    }

    if (!credentials || !(await compare(dto.password, credentials.passwordHash))) {
      throw new UnauthorizedException('Email hoặc mật khẩu không đúng.');
    }

    const accessToken = await this.jwt.signAsync({ sub: credentials.id });
    const user = await this.users.recordLogin(credentials.id);
    return { accessToken, user };
  }

  profile(id: string) {
    return this.users.profile(id);
  }
}
