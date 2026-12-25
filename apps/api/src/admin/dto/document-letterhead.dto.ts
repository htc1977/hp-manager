import { Type } from 'class-transformer';
import { IsIn, IsNumber, IsOptional } from 'class-validator';

export class DocumentLetterheadDto {
  @IsIn(['a4', 'a5', 'a6', 'letter', 'custom'])
  pageSize!: 'a4' | 'a5' | 'a6' | 'letter' | 'custom';

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  customWidthMm?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  customHeightMm?: number | null;
}
