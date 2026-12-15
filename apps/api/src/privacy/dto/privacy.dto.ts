import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class ConsentWriteDto {
  @Transform(trim)
  @IsString({ message: 'Der Betreff fehlt.' })
  subject!: string;

  @Transform(trim)
  @IsString({ message: 'Die Version fehlt.' })
  version!: string;

  @Transform(trim)
  @IsString({ message: 'Die Entscheidung fehlt.' })
  decision!: string;
}

export class PrivacySettingsDto {
  @IsInt({ message: 'Die Aufbewahrung ist ungültig.' })
  retentionDays!: number;

  @IsInt({ message: 'Die Wochenkapazität ist ungültig.' })
  weeklyCapacityMinutes!: number;
}

export class ProcessorWriteDto {
  @Transform(trim)
  @IsString({ message: 'Der Name fehlt.' })
  name!: string;

  @Transform(trim)
  @IsString({ message: 'Der Zweck fehlt.' })
  purpose!: string;

  @Transform(trim)
  @IsString({ message: 'Das Vertragsdatum fehlt.' })
  contractedOn!: string;

  @Transform(trim)
  @IsOptional()
  @IsString({ message: 'Die Notiz ist ungültig.' })
  notes?: string;
}
