import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class MailDebugDto {
  @IsBoolean()
  enabled!: boolean;
}

export class SmtpSecureDto {
  @IsBoolean()
  secure!: boolean;
}

export class SmtpSettingsDto {
  @Transform(trim)
  @IsString()
  @MaxLength(255)
  host!: string;

  @IsInt()
  @Min(1)
  @Max(65535)
  port!: number;

  @IsBoolean()
  secure!: boolean;

  @IsOptional()
  @IsBoolean()
  requireTls?: boolean;

  @Transform(trim)
  @IsString()
  @MaxLength(255)
  user!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  password!: string | null;

  @Transform(trim)
  @IsString()
  @MaxLength(255)
  fromAddress!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(200)
  fromName!: string;
}
