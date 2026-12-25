import { Transform } from 'class-transformer';
import { IsOptional, IsBoolean, IsString, MaxLength } from 'class-validator';
import { DOCUMENT_TITLE_MAX } from '@hp/shared';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class DocumentPatchDto {
  @IsOptional()
  @IsBoolean({ message: 'Die Freigabe ist ungültig.' })
  released?: boolean;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(DOCUMENT_TITLE_MAX, { message: 'Der Titel ist zu lang.' })
  title?: string;
}
