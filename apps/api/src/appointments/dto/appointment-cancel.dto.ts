import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class AppointmentCancelDto {
  @IsIn(['patient', 'practice'], { message: 'Bitte angeben, wer absagt.' })
  cancelledBy!: 'patient' | 'practice';

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500, { message: 'Der Grund ist zu lang.' })
  cancelReason?: string;
}
