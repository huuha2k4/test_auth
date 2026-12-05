import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsNotEmpty, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { avatarTypes, maxAvatarBytes } from './avatar-image';
import type { AvatarType } from './avatar-image';

export class UpdateProfileDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @IsNotEmpty({ message: 'Vui lòng nhập họ và tên.' }) @MaxLength(100)
  @Matches(/^[^\u0000\uD800-\uDFFF]*$/u)
  fullName!: string;
}

export class PrepareAvatarDto {
  @IsIn(avatarTypes, { message: 'Chỉ hỗ trợ JPEG, PNG và WebP.' })
  contentType!: AvatarType;

  @IsInt() @Min(1) @Max(maxAvatarBytes, { message: 'Ảnh đại diện tối đa 5 MB.' })
  size!: number;
}

export class ConfirmAvatarDto {
  @IsString() @IsNotEmpty() @MaxLength(1024)
  ticket!: string;
}
