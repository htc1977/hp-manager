import { Transform } from 'class-transformer';
import { IsObject, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { RESET_TOKEN_INVALID } from '../../auth/password';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class PortalLoginDto {
  @Transform(trim)
  @IsOptional()
  @IsString()
  token?: string;

  @Transform(trim)
  @IsOptional()
  @IsString()
  email?: string;

  @IsOptional()
  @IsString()
  password?: string;
}

export class PortalRegisterDto {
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

export class PortalAnswersDto {
  @IsObject({ message: 'Die Antworten sind ungültig.' })
  answers!: Record<string, unknown>;
}
