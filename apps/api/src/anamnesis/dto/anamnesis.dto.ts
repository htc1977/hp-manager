import { Transform } from 'class-transformer';
import { IsArray, IsBoolean, IsInt, IsObject, IsString } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class AnamnesisTemplateWriteDto {
  @Transform(trim)
  @IsString({ message: 'Der Name fehlt.' })
  name!: string;

  @IsArray({ message: 'Die Felder fehlen.' })
  fields!: unknown[];
}

export class AnamnesisTemplateActiveDto {
  @IsBoolean({ message: 'Der Aktiv-Status ist ungültig.' })
  active!: boolean;
}

export class AnamnesisAssignDto {
  @IsInt({ message: 'Die Vorlage fehlt.' })
  templateId!: number;
}

export class AnamnesisResendDto {
  @Transform(trim)
  @IsString({ message: 'Die bestätigte Empfängeradresse fehlt.' })
  recipient!: string;
}

export class AnamnesisCreateDto {
  @IsInt({ message: 'Die Vorlage fehlt.' })
  templateId!: number;

  @Transform(trim)
  @IsString({ message: 'Das Datum fehlt.' })
  date!: string;

  @IsObject({ message: 'Die Antworten sind ungültig.' })
  answers!: Record<string, unknown>;
}

export class AnamnesisUpdateDto {
  @Transform(trim)
  @IsString({ message: 'Das Datum fehlt.' })
  date!: string;

  @IsObject({ message: 'Die Antworten sind ungültig.' })
  answers!: Record<string, unknown>;
}
