import { Transform } from 'class-transformer';
import { IsString } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class TherapyPlanWriteDto {
  @Transform(trim)
  @IsString({ message: 'Der Titel fehlt.' })
  title!: string;

  @Transform(trim)
  @IsString({ message: 'Das Datum fehlt.' })
  date!: string;

  @Transform(trim)
  @IsString({ message: 'Der Inhalt fehlt.' })
  content!: string;
}
