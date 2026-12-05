import { Body, Controller, Delete, HttpCode, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtGuard } from '../auth/guards/jwt.guard';
import { AvatarService } from './avatar.service';
import { ConfirmAvatarDto, PrepareAvatarDto, UpdateProfileDto } from './profile.dto';
import { UsersService } from './users.service';

type AuthenticatedRequest = { user: { id: string } };

@ApiTags('Thông tin cá nhân')
@ApiBearerAuth()
@UseGuards(JwtGuard)
@Controller('profile')
export class ProfileController {
  constructor(private readonly users: UsersService, private readonly avatars: AvatarService) {}

  @Patch()
  update(@Req() request: AuthenticatedRequest, @Body() dto: UpdateProfileDto) {
    return this.users.updateProfile(request.user.id, dto.fullName);
  }

  @Post('avatar/uploads')
  prepare(@Req() request: AuthenticatedRequest, @Body() dto: PrepareAvatarDto) {
    return this.avatars.prepare(request.user.id, dto);
  }

  @Post('avatar/confirm')
  @HttpCode(200)
  confirm(@Req() request: AuthenticatedRequest, @Body() dto: ConfirmAvatarDto) {
    return this.avatars.confirm(request.user.id, dto.ticket);
  }

  @Delete('avatar')
  remove(@Req() request: AuthenticatedRequest) {
    return this.avatars.remove(request.user.id);
  }
}
