import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  ValidateIf,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { INVOICE_CANCELLATION_REASON_MAX } from '@hp/shared';
import { LINE_COUNT_MAX } from '../invoice-rules';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

const blankToNull = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length === 0 ? null : trimmed;
  }
  return value;
};

export class InvoicePracticeDto {
  @Transform(trim)
  @IsString()
  name!: string;

  @Transform(trim)
  @IsString()
  street!: string;

  @Transform(trim)
  @IsString()
  postalCode!: string;

  @Transform(trim)
  @IsString()
  city!: string;

  @Transform(trim)
  @IsString()
  email!: string;

  @Transform(trim)
  @IsString()
  phone!: string;
}

export class InvoiceLineDto {
  @Transform(trim)
  @IsString()
  text!: string;

  @Transform(trim)
  @IsString()
  quantity!: string;

  @Transform(trim)
  @IsString()
  unit!: string;

  @Transform(trim)
  @IsString()
  unitPrice!: string;

  @IsBoolean()
  vat!: boolean;

  @Transform(blankToNull)
  @IsOptional()
  @IsInt()
  sessionNoteId?: number | null;

  @IsOptional()
  @IsString()
  billingMode?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  durationMinutes?: number | null;
}

export class InvoiceCreateDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => InvoicePracticeDto)
  practice?: InvoicePracticeDto;

  @IsInt()
  @Min(1)
  patientId!: number;

  @Transform(trim)
  @IsString()
  @MaxLength(200)
  title!: string;

  @ArrayMinSize(1)
  @ArrayMaxSize(LINE_COUNT_MAX)
  @ValidateNested({ each: true })
  @Type(() => InvoiceLineDto)
  lines!: InvoiceLineDto[];

  /** Fehlt die Angabe, wird versendet. */
  @IsOptional()
  @IsBoolean()
  send?: boolean;
}

export class InvoiceSettingsDto {
  @IsBoolean()
  smallBusiness!: boolean;

  @IsBoolean()
  allowPositionVat!: boolean;

  @IsBoolean()
  zugferdEnabled!: boolean;

  @IsInt()
  @Min(0)
  @Max(365)
  paymentTermDays!: number;

  @Transform(trim)
  @IsString()
  @MaxLength(200)
  accountHolder!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(42)
  iban!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(11)
  bic!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(20)
  vatId!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(40)
  numberPattern?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(999999)
  numberStart?: number;

  @IsOptional()
  @Transform(({ value }) => (value === '' || value === undefined ? null : value))
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsInt()
  @Min(1)
  fontId?: number | null;

  @IsOptional()
  @IsIn(['flat', 'time'])
  sessionBillingMode?: 'flat' | 'time';

  @IsOptional()
  @Transform(({ value }) => (value === '' || value === undefined ? null : value))
  defaultSessionPrice?: string | null;

  @IsOptional()
  @Transform(({ value }) => (value === '' || value === undefined ? null : value))
  defaultHourlyRate?: string | null;
}

export class ReminderDoneDto {
  @IsString()
  status!: string;
}

export class PaymentStatusDto {
  @IsString()
  status!: string;
}

export class InvoiceCancelDto {
  @Transform(blankToNull)
  @IsOptional()
  @IsString()
  @MaxLength(INVOICE_CANCELLATION_REASON_MAX)
  reason?: string | null;

  @IsOptional()
  @IsBoolean()
  send?: boolean;
}
