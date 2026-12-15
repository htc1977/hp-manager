import { Transform } from 'class-transformer';
import { IsObject, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { PORTAL_LINK_INVALID } from '../portal-mail';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class PortalLoginCodeDto {
  @Transform(trim)
  @IsString()
  @MaxLength(255)
  email!: string;
}

export class PortalLoginDto {
  @Transform(trim)
  @IsOptional()
  @IsString()
  token?: string;

  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(255)
  email?: string;

  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(32)
  code?: string;
}

export class PortalConfirmDto {
  @IsString()
  @MinLength(1, { message: PORTAL_LINK_INVALID })
  token!: string;
}

export class PortalAnswersDto {
  @IsObject({ message: 'Die Antworten sind ungültig.' })
  answers!: Record<string, unknown>;
}
