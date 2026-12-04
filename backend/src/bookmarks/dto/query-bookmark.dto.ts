import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { BookmarkCategory, trimText } from './create-bookmark.dto';

export class QueryBookmarkDto {
  @ApiPropertyOptional({ maxLength: 200 })
  @Transform(trimText)
  @IsOptional()
  @IsString({ message: 'Từ khóa tìm kiếm không hợp lệ.' })
  @MaxLength(200, { message: 'Từ khóa tìm kiếm tối đa 200 ký tự.' })
  q?: string;

  @ApiPropertyOptional({ enum: BookmarkCategory })
  @IsOptional()
  @IsEnum(BookmarkCategory, { message: 'Danh mục không hợp lệ.' })
  category?: BookmarkCategory;

  @ApiPropertyOptional({ type: Boolean })
  @Transform(({ value }) => {
    if (value === 'true') return true;
    if (value === 'false') return false;
    return value;
  })
  @IsOptional()
  @IsBoolean({ message: 'Bộ lọc yêu thích phải là true hoặc false.' })
  favorite?: boolean;
}
