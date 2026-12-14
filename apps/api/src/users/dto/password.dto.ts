import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { RESET_TOKEN_INVALID } from '../../auth/password';

export class ChangePasswordDto {
  @IsString()
  @MinLength(1, { message: 'Das bisherige Passwort fehlt.' })
  @MaxLength(200)
  currentPassword!: string;

  @IsString()
  @MinLength(1, { message: 'Das Passwort fehlt.' })
  @MaxLength(200, { message: 'Das Passwort fehlt.' })
  password!: string;

  @IsString()
  passwordRepeat!: string;
}

export class ResetRequestDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  email!: string;
}

export class ResetConfirmDto {
  @IsString()
  @MinLength(1, { message: RESET_TOKEN_INVALID })
  token!: string;

  @IsString()
  @MinLength(1, { message: 'Das Passwort fehlt.' })
  @MaxLength(200, { message: 'Das Passwort fehlt.' })
  password!: string;

  @IsString()
  passwordRepeat!: string;
}
