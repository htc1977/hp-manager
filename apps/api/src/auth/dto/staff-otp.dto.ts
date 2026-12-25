import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { STAFF_OTP_EMAIL, STAFF_OTP_TOTP } from '@hp/shared';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class StaffOtpSetupDto {
  @IsIn([STAFF_OTP_TOTP, STAFF_OTP_EMAIL], { message: 'Diese OTP-Methode gibt es nicht.' })
  method!: typeof STAFF_OTP_TOTP | typeof STAFF_OTP_EMAIL;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @Matches(/^\d{6}$/, { message: 'Der Code besteht aus sechs Ziffern.' })
  currentCode?: string;
}

export class StaffOtpCodeDto {
  @Transform(trim)
  @IsString()
  @Matches(/^\d{6}$/, { message: 'Der Code besteht aus sechs Ziffern.' })
  code!: string;
}

export class StaffOtpDisableDto {
  @IsString()
  @MinLength(1, { message: 'Das Passwort fehlt.' })
  @MaxLength(200)
  password!: string;

  @Transform(trim)
  @IsString()
  @Matches(/^\d{6}$/, { message: 'Der Code besteht aus sechs Ziffern.' })
  code!: string;
}
