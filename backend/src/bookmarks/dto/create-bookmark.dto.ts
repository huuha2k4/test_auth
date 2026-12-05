import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';

export enum BookmarkCategory {
  MY_WEBSITES = 'MY_WEBSITES',
  HOSTING = 'HOSTING',
  DATABASE = 'DATABASE',
  CLOUD = 'CLOUD',
  AI = 'AI',
  API = 'API',
  DOMAIN = 'DOMAIN',
  DEV_TOOLS = 'DEV_TOOLS',
  OTHER = 'OTHER',
}

export function trimText({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.trim() : value;
}

export class CreateBookmarkDto {
  @ApiProperty({ maxLength: 150 })
  @Transform(trimText)
  @IsString({ message: 'Tên website không hợp lệ.' })
  @IsNotEmpty({ message: 'Vui lòng nhập tên website.' })
  @MaxLength(150, { message: 'Tên website tối đa 150 ký tự.' })
  name!: string;

  @ApiProperty({ maxLength: 2048, example: 'vercel.com' })
  @Transform(trimText)
  @IsString({ message: 'Đường dẫn không hợp lệ.' })
  @IsNotEmpty({ message: 'Vui lòng nhập đường dẫn.' })
  @MaxLength(2048, { message: 'Đường dẫn tối đa 2048 ký tự.' })
  url!: string;

  @ApiPropertyOptional({ enum: BookmarkCategory, default: BookmarkCategory.OTHER })
  @ValidateIf((_object, value) => value !== undefined)
  @IsEnum(BookmarkCategory, { message: 'Danh mục không hợp lệ.' })
  category?: BookmarkCategory;

  @ApiPropertyOptional({ maxLength: 1000, nullable: true })
  @Transform(trimText)
  @IsOptional()
  @IsString({ message: 'Ghi chú không hợp lệ.' })
  @MaxLength(1000, { message: 'Ghi chú tối đa 1000 ký tự.' })
  description?: string | null;

  @ApiPropertyOptional({ maxLength: 2048, nullable: true })
  @Transform(trimText)
  @IsOptional()
  @IsString({ message: 'Đường dẫn logo không hợp lệ.' })
  @MaxLength(2048, { message: 'Đường dẫn logo tối đa 2048 ký tự.' })
  icon_url?: string | null;
}
