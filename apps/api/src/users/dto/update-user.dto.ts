import { Transform } from 'class-transformer';
import { IsInt, IsString, Matches, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class UpdateUserDto {
  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Der Anzeigename fehlt.' })
  @MaxLength(200, { message: 'Der Anzeigename fehlt.' })
  displayName!: string;

  @Transform(trim)
  @Matches(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, { message: 'Die E-Mail-Adresse ist ungültig.' })
  @MaxLength(255, { message: 'Die E-Mail-Adresse ist ungültig.' })
  email!: string;

  @IsInt({ message: 'Die Rolle fehlt.' })
  roleId!: number;
}
