import { Transform } from 'class-transformer';
import {
  ArrayMaxSize, ArrayNotEmpty, ArrayUnique, IsArray, IsBoolean, IsInt, IsNotEmpty, IsObject,
  IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateIf,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;
const lowercase = ({ value }: { value: unknown }) => typeof value === 'string' ? value.toLowerCase() : value;
const numeric = ({ value }: { value: unknown }) => typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
const optional = ValidateIf((_object, value) => value !== undefined);
const nullable = ValidateIf((_object, value) => value !== undefined && value !== null);
const validText = Matches(/^[^\u0000\uD800-\uDFFF]*$/u, { message: 'Nội dung chứa ký tự không được hỗ trợ.' });

export class PageDto {
  @optional @Transform(numeric) @IsInt() @Min(1) @Max(1_000_000)
  page = 1;

  @optional @Transform(numeric) @IsInt() @Min(1) @Max(100)
  limit = 25;
}

export class FolderListDto extends PageDto {
  @optional @Transform(lowercase) @Matches(/^(?:root|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/)
  parentId?: string;
}

export class DocumentListDto extends PageDto {
  @optional @Transform(lowercase) @Matches(/^(?:root|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/)
  folderId?: string;
}

export class SearchDto extends PageDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(200) @validText
  q!: string;
}

class FolderDetailsDto {
  @nullable @Transform(trim) @IsString() @MaxLength(10_000) @validText
  description?: string | null;

  @nullable @IsString() @Matches(/^#[0-9a-f]{6}$/i)
  color?: string | null;
}

export class UpdateFolderDto extends FolderDetailsDto {
  @optional @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(150) @validText
  name?: string;
}

export class CreateFolderDto extends FolderDetailsDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(150) @validText
  name!: string;

  @nullable @Transform(lowercase) @IsUUID()
  parentId?: string | null;
}

export class MoveFolderDto {
  @ValidateIf((_object, value) => value !== null) @Transform(lowercase) @IsUUID()
  parentId!: string | null;
}

export class MoveDocumentDto {
  @ValidateIf((_object, value) => value !== null) @Transform(lowercase) @IsUUID()
  folderId!: string | null;
}

export class ReorderDto {
  @Transform(({ value }) => Array.isArray(value) ? value.map((id) => lowercase({ value: id })) : value)
  @IsArray() @ArrayNotEmpty() @ArrayMaxSize(1000) @ArrayUnique() @IsUUID(undefined, { each: true })
  ids!: string[];
}

export class ReorderFoldersDto extends ReorderDto {
  @ValidateIf((_object, value) => value !== null) @Transform(lowercase) @IsUUID()
  parentId!: string | null;
}

export class ReorderDocumentsDto extends ReorderDto {
  @ValidateIf((_object, value) => value !== null) @Transform(lowercase) @IsUUID()
  folderId!: string | null;
}

export class CreateDocumentDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(255) @validText
  title!: string;

  @nullable @Transform(lowercase) @IsUUID()
  folderId?: string | null;

  @optional @Transform(({ obj }) => obj.content) @IsObject()
  content?: object;
}

export class UpdateDocumentDto {
  @optional @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(255) @validText
  title?: string;

  @optional @Transform(({ obj }) => obj.content) @IsObject()
  content?: object;

  @IsString() @Matches(/^[0-9a-f]{64}$/)
  version!: string;
}

export class FavoriteDocumentDto {
  @IsBoolean()
  isFavorite!: boolean;
}
