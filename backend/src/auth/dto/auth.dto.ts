import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail, IsString, MaxLength, MinLength, Validate, ValidatorConstraint, ValidationArguments,
} from 'class-validator';

@ValidatorConstraint({ name: 'bcryptLength' })
class BcryptLength {
  validate(value: unknown) {
    return typeof value === 'string' && Buffer.byteLength(value, 'utf8') <= 72;
  }
}

@ValidatorConstraint({ name: 'matchesPassword' })
class MatchesPassword {
  validate(value: unknown, { object }: ValidationArguments) {
    return typeof value === 'string' && value === (object as RegisterDto).password;
  }
}

class EmailDto {
  @ApiProperty({ format: 'email', maxLength: 255 })
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value)
  @IsEmail({}, { message: 'Địa chỉ email không hợp lệ.' })
  @MaxLength(255, { message: 'Email chỉ được dài tối đa 255 ký tự.' })
  email!: string;
}

export class LoginDto extends EmailDto {
  @ApiProperty({ minLength: 1, format: 'password' })
  @IsString({ message: 'Mật khẩu không hợp lệ.' })
  @MinLength(1, { message: 'Vui lòng nhập mật khẩu.' })
  @Validate(BcryptLength, { message: 'Mật khẩu chỉ được dài tối đa 72 byte UTF-8.' })
  password!: string;
}

export class RegisterDto extends EmailDto {
  @ApiProperty({ minLength: 1, maxLength: 100 })
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString({ message: 'Họ và tên không hợp lệ.' })
  @MinLength(1, { message: 'Vui lòng nhập họ và tên.' })
  @MaxLength(100, { message: 'Họ và tên chỉ được dài tối đa 100 ký tự.' })
  fullName!: string;

  @ApiProperty({ minLength: 8, format: 'password' })
  @IsString({ message: 'Mật khẩu không hợp lệ.' })
  @MinLength(8, { message: 'Mật khẩu cần ít nhất 8 ký tự.' })
  @Validate(BcryptLength, { message: 'Mật khẩu chỉ được dài tối đa 72 byte UTF-8.' })
  password!: string;

  @ApiProperty({ format: 'password' })
  @Validate(MatchesPassword, { message: 'Mật khẩu xác nhận không khớp.' })
  confirmPassword!: string;
}
