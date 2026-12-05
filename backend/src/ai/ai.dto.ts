import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsInt, IsNotEmpty, IsObject, IsString, IsUUID,
  Matches, Max, MaxLength, Min, ValidateIf, ValidateNested,
} from 'class-validator';
import { rasterImageTypes, type RasterImageType } from '../common/image-content';
import { PageDto } from '../knowledge/dto/knowledge.dto';
import { hardImageBytes, hardImageCount } from './ai-image-settings';

const optional = ValidateIf((_object, value) => value !== undefined);
const trim = Transform(({ value }) => typeof value === 'string' ? value.trim() : value);
const validText = /^[^\u0000\uD800-\uDFFF]*$/u;
export const modelIdPattern = /^[a-z0-9][a-z0-9._-]{0,99}$/;

export class ConversationListDto extends PageDto {
  @optional @trim @IsString() @MaxLength(200) @Matches(validText)
  q?: string;
}

export class ConversationDto {
  @optional @trim @IsString() @IsNotEmpty() @MaxLength(255) @Matches(validText)
  title?: string;

  @optional @IsString() @Matches(modelIdPattern)
  model?: string;
}

export class PinConversationDto {
  @IsBoolean()
  isPinned!: boolean;
}

export class SendMessageDto {
  @optional @IsString() @MaxLength(12_000) @Matches(validText)
  content?: string;

  @optional @IsArray() @IsObject({ each: true }) @ArrayMaxSize(hardImageCount)
  @ArrayUnique((item: AttachmentReferenceDto | null) => typeof item?.uploadId === 'string' ? item.uploadId.toLowerCase() : item?.uploadId)
  @ValidateNested({ each: true }) @Type(() => AttachmentReferenceDto)
  attachments?: AttachmentReferenceDto[];
}

export class AttachmentReferenceDto {
  @IsUUID('4')
  uploadId!: string;
}

export class PrepareImageDto {
  @trim @IsString() @IsNotEmpty() @MaxLength(255) @Matches(validText) @Matches(/^[^/\\\x00-\x1f\x7f]+$/u)
  fileName!: string;

  @IsIn(rasterImageTypes)
  mimeType!: RasterImageType;

  @IsInt() @Min(1) @Max(hardImageBytes)
  fileSize!: number;
}
