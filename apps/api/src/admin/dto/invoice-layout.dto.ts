import { Type } from 'class-transformer';
import { IsIn, IsNumber, IsOptional } from 'class-validator';

export class InvoiceLayoutDto {
  @IsIn(['a4', 'a5', 'letter'])
  pageSize!: 'a4' | 'a5' | 'letter';

  @Type(() => Number)
  @IsNumber()
  addressXMm!: number;

  @Type(() => Number)
  @IsNumber()
  addressYMm!: number;

  @Type(() => Number)
  @IsNumber()
  addressWidthMm!: number;

  @Type(() => Number)
  @IsNumber()
  addressHeightMm!: number;

  @Type(() => Number)
  @IsNumber()
  metaRightMm!: number;

  /** Früheres Feld. Wird angenommen und ignoriert. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  metaXMm?: number;

  @Type(() => Number)
  @IsNumber()
  metaYMm!: number;

  @Type(() => Number)
  @IsNumber()
  contentTopFirstMm!: number;

  @Type(() => Number)
  @IsNumber()
  contentTopFollowMm!: number;

  @Type(() => Number)
  @IsNumber()
  bottomGapFirstMm!: number;

  @Type(() => Number)
  @IsNumber()
  bottomGapFollowMm!: number;

  @Type(() => Number)
  @IsNumber()
  pageNumberXMm!: number;

  @Type(() => Number)
  @IsNumber()
  pageNumberYMm!: number;

  @Type(() => Number)
  @IsNumber()
  qrSizeMm!: number;

  @Type(() => Number)
  @IsNumber()
  contentRightMm!: number;

  @Type(() => Number)
  @IsNumber()
  rowPaddingMm!: number;
}
