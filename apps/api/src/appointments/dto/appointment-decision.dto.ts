import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { APPOINTMENT_DECISIONS } from '@hp/shared';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class AppointmentDecisionDto {
  @IsIn(APPOINTMENT_DECISIONS, { message: 'Die Entscheidung ist ungültig.' })
  action!: (typeof APPOINTMENT_DECISIONS)[number];

  @Transform(trim)
  @IsOptional()
  @IsString({ message: 'Der Beginn ist ungültig.' })
  @MaxLength(40, { message: 'Der Beginn ist ungültig.' })
  startsAt?: string;

  @Transform(trim)
  @IsOptional()
  @IsString({ message: 'Das Ende ist ungültig.' })
  @MaxLength(40, { message: 'Das Ende ist ungültig.' })
  endsAt?: string;

  @Transform(trim)
  @IsOptional()
  @IsString({ message: 'Der Titel ist ungültig.' })
  @MaxLength(200, { message: 'Der Titel ist zu lang.' })
  title?: string;

  @Transform(trim)
  @IsOptional()
  @IsString({ message: 'Der Ort ist ungültig.' })
  @MaxLength(200, { message: 'Der Ort ist zu lang.' })
  location?: string;

  @Transform(trim)
  @IsOptional()
  @IsString({ message: 'Die Notiz ist ungültig.' })
  @MaxLength(4000, { message: 'Die Notiz ist zu lang.' })
  notes?: string;
}
