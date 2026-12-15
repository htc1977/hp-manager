import { Transform } from 'class-transformer';
import { IsString, Matches } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class DownloadCodeDto {
  @Transform(trim)
  @IsString()
  @Matches(/^\d{6}$/, { message: 'Der Code besteht aus sechs Ziffern.' })
  code!: string;
}
