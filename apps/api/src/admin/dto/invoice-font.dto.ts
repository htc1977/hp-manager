import { Transform } from 'class-transformer';
import { IsInt, Min, ValidateIf } from 'class-validator';

export class InvoiceFontDto {
  @Transform(({ value }) => (value === '' || value === undefined ? null : value))
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(1)
  fontId!: number | null;
}
