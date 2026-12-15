import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

const blank = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null) return '';
  return typeof value === 'string' ? value.trim() : value;
};

export class AppointmentWriteDto {
  @IsInt({ message: 'Der Patient fehlt.' })
  @Min(1, { message: 'Der Patient fehlt.' })
  patientId!: number;

  @Transform(trim)
  @IsString({ message: 'Der Titel fehlt.' })
  @MaxLength(200, { message: 'Der Titel ist zu lang.' })
  title!: string;

  @Transform(trim)
  @IsString({ message: 'Der Beginn fehlt.' })
  @MaxLength(40, { message: 'Der Beginn ist ungültig.' })
  startsAt!: string;

  @Transform(trim)
  @IsString({ message: 'Das Ende fehlt.' })
  @MaxLength(40, { message: 'Das Ende ist ungültig.' })
  endsAt!: string;

  @Transform(blank)
  @IsOptional()
  @IsString({ message: 'Der Ort ist ungültig.' })
  @MaxLength(200, { message: 'Der Ort ist zu lang.' })
  location!: string;

  @Transform(blank)
  @IsOptional()
  @IsString({ message: 'Die Notiz ist ungültig.' })
  @MaxLength(4000, { message: 'Die Notiz ist zu lang.' })
  notes!: string;
}
