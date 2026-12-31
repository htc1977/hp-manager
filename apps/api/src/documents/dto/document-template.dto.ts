import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString } from 'class-validator';
import { DOCUMENT_TEMPLATE_KIND_KEYS } from '@hp/shared';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class DocumentTemplateCreateDto {
  @IsIn(DOCUMENT_TEMPLATE_KIND_KEYS, { message: 'Die Art ist ungültig.' })
  kind!: string;

  @Transform(trim)
  @IsString({ message: 'Der Name fehlt.' })
  name!: string;

  @Transform(trim)
  @IsString({ message: 'Der Text fehlt.' })
  body!: string;
}

export class DocumentTemplateWriteDto {
  @Transform(trim)
  @IsString({ message: 'Der Name fehlt.' })
  name!: string;

  @Transform(trim)
  @IsString({ message: 'Der Text fehlt.' })
  body!: string;
}

export class DocumentTemplateActiveDto {
  @IsBoolean({ message: 'Der Aktiv-Status ist ungültig.' })
  active!: boolean;
}

export class DocumentFromTemplateDto {
  @IsInt({ message: 'Die Vorlage fehlt.' })
  templateId!: number;

  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'Der Titel ist ungültig.' })
  title?: string;

  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'Der Zusatztext ist ungültig.' })
  text?: string;

  @IsOptional()
  @IsBoolean({ message: 'Die Freigabe ist ungültig.' })
  released?: boolean;
}

export class PrescriptionCreateDto {
  @IsOptional()
  @IsInt({ message: 'Die Vorlage ist ungültig.' })
  templateId?: number | null;

  @Transform(trim)
  @IsString({ message: 'Der Titel fehlt.' })
  title!: string;

  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'Der Text ist ungültig.' })
  text?: string;

  @IsOptional()
  @IsBoolean({ message: 'Die Freigabe ist ungültig.' })
  released?: boolean;
}
