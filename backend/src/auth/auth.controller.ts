import { Body, Controller, Get, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { LoginDto, RegisterDto } from './dto/auth.dto';
import { JwtGuard } from './guards/jwt.guard';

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
  @ApiOperation({ summary: 'Đăng nhập và nhận JWT' })
  @ApiResponse({ status: 401, description: 'Email hoặc mật khẩu sai.' })
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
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
  @ApiBearerAuth()
  @UseGuards(JwtGuard)
  @ApiOperation({ summary: 'Xác nhận đăng xuất và để client hủy JWT' })
  logout() {
    return { message: 'Đã đăng xuất.' };
  }
}
