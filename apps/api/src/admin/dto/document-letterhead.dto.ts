import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsNumber, IsOptional } from 'class-validator';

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

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  contentTopFirstMm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  contentTopFollowMm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  bottomGapFirstMm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  bottomGapFollowMm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  marginLeftMm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  marginRightMm?: number;

  @IsOptional()
  @IsIn(['address', 'patient', 'none'])
  recipientBlock?: 'address' | 'patient' | 'none';

  @IsOptional()
  @IsBoolean()
  dateEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  kindEnabled?: boolean;

  @IsOptional()
  @IsIn(['off', 'multiple', 'always'])
  pageNumberMode?: 'off' | 'multiple' | 'always';

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  addressXMm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  addressYMm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  addressWidthMm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  addressHeightMm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  patientXMm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  patientYMm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  dateRightMm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  dateYMm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  pageNumberXMm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  pageNumberYMm?: number;
}
