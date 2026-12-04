import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsEnum, IsUUID } from 'class-validator';
import { BookmarkCategory } from './create-bookmark.dto';

export class ReorderBookmarksDto {
  @ApiProperty({ enum: BookmarkCategory })
  @IsEnum(BookmarkCategory, { message: 'Danh mục không hợp lệ.' })
  category!: BookmarkCategory;

  @ApiProperty({ type: [String], minItems: 2, maxItems: 1000 })
  @Transform(({ value }) => Array.isArray(value)
    ? value.map((id: unknown) => typeof id === 'string' ? id.toLowerCase() : id)
    : value)
  @IsArray({ message: 'Danh sách ID không hợp lệ.' })
  @ArrayMinSize(2, { message: 'Cần ít nhất hai website để sắp xếp.' })
  @ArrayMaxSize(1000, { message: 'Mỗi lần chỉ được sắp xếp tối đa 1000 website.' })
  @ArrayUnique({ message: 'Danh sách sắp xếp chứa ID trùng.' })
  @IsUUID('all', { each: true, message: 'Danh sách sắp xếp chứa ID không hợp lệ.' })
  ids!: string[];
}
