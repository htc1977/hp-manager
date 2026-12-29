import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { CALDAV_LOOKBACK_DAYS } from '@hp/shared';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

const emptyToNull = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length === 0 ? null : trimmed;
  }
  return value;
};

export class CaldavSettingsDto {
  @Transform(trim)
  @IsString({ message: 'Die Kalenderadresse fehlt.' })
  @MaxLength(500, { message: 'Die Kalenderadresse ist zu lang.' })
  calendarUrl!: string;

  @Transform(trim)
  @IsString({ message: 'Der Benutzer fehlt.' })
  @MaxLength(255, { message: 'Der Benutzer ist zu lang.' })
  username!: string;

  @Transform(emptyToNull)
  @IsOptional()
  @IsString({ message: 'Das Passwort ist ungültig.' })
  @MaxLength(200, { message: 'Das Passwort ist zu lang.' })
  password!: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsIn([...CALDAV_LOOKBACK_DAYS], { message: 'Der Rückblick-Zeitraum ist ungültig.' })
  lookbackDays?: number;
}

export class CaldavJobDto {
  @IsBoolean({ message: 'Der Schalter ist ungültig.' })
  enabled!: boolean;
}
