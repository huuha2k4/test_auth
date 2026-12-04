import { ApiProperty, PartialType } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';
import { CreateBookmarkDto } from './create-bookmark.dto';

export class UpdateBookmarkDto extends PartialType(CreateBookmarkDto, { skipNullProperties: false }) {}

export class FavoriteBookmarkDto {
  @ApiProperty()
  @IsBoolean({ message: 'Trạng thái yêu thích phải là true hoặc false.' })
  isFavorite!: boolean;
}
