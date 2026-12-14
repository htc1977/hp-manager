import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

const blankToNull = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length === 0 ? null : trimmed;
  }
  return value;
};

export class SessionWriteDto {
  @Transform(trim)
  @IsString({ message: 'Das Datum fehlt.' })
  date!: string;

  @Transform(blankToNull)
  @IsOptional()
  @IsInt({ message: 'Die Dauer ist ungültig.' })
  durationMinutes?: number | null;

  @Transform(blankToNull)
  @IsOptional()
  @IsString({ message: 'Die Uhrzeit ist ungültig.' })
  startsAt?: string | null;

  @Transform(blankToNull)
  @IsOptional()
  @IsString({ message: 'Die Uhrzeit ist ungültig.' })
  endsAt?: string | null;

  @Transform(trim)
  @IsString({ message: 'Der Inhalt fehlt.' })
  content!: string;

  @Transform(blankToNull)
  @IsOptional()
  @IsString({ message: 'Der Abrechnungsstatus ist ungültig.' })
  billingStatus?: string | null;
}
