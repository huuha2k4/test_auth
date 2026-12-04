import { Body, Controller, Get, HttpCode, Post, Req, Res, UnauthorizedException, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { LoginDto, RegisterDto } from './dto/auth.dto';
import { JwtGuard } from './guards/jwt.guard';
import { AuthCookieOriginGuard, clearRefreshCookie, readRefreshCookie, writeRefreshCookie } from './session-cookie';

@ApiTags('Xác thực')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  @ApiOperation({ summary: 'Tạo tài khoản' })
  @ApiResponse({ status: 201, description: 'Tài khoản đã được tạo.' })
  @ApiResponse({ status: 409, description: 'Email đã được đăng ký.' })
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Post('login')
  @HttpCode(200)
  @UseGuards(AuthCookieOriginGuard)
  @ApiOperation({ summary: 'Đăng nhập và nhận JWT' })
  @ApiResponse({ status: 401, description: 'Email hoặc mật khẩu sai.' })
  async login(@Body() dto: LoginDto, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const { session, data } = await this.auth.login(dto, readRefreshCookie(request));
    writeRefreshCookie(response, session.token, session.expiresAt);
    return data;
  }

  @Post('refresh')
  @HttpCode(200)
  @UseGuards(AuthCookieOriginGuard)
  @ApiOperation({ summary: 'Đổi refresh cookie và nhận Access Token mới' })
  async refresh(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    try {
      const { session, data } = await this.auth.refresh(readRefreshCookie(request));
      writeRefreshCookie(response, session.token, session.expiresAt);
      return data;
    } catch (error) {
      if (error instanceof UnauthorizedException) clearRefreshCookie(response);
      throw error;
    }
  }

  @Get('me')
  @ApiBearerAuth()
  @UseGuards(JwtGuard)
  @ApiOperation({ summary: 'Xem thông tin tài khoản hiện tại' })
  profile(@Req() request: { user: { id: string } }) {
    return this.auth.profile(request.user.id);
  }

  @Post('logout')
  @HttpCode(200)
  @UseGuards(AuthCookieOriginGuard)
  @ApiOperation({ summary: 'Thu hồi phiên và xóa refresh cookie' })
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.auth.logout(readRefreshCookie(request));
    clearRefreshCookie(response);
    return { message: 'Đã đăng xuất.' };
  }
}
