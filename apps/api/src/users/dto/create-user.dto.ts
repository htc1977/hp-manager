import { Transform } from 'class-transformer';
import { IsInt, IsString, Matches, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateUserDto {
  @Transform(trim)
  @Matches(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/, {
    message:
      'Der Benutzername besteht aus Buchstaben, Ziffern, Punkt, Unterstrich oder Bindestrich und enthält kein Leerzeichen.',
  })
  username!: string;

  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Der Anzeigename fehlt.' })
  @MaxLength(200, { message: 'Der Anzeigename fehlt.' })
  displayName!: string;

  @Transform(trim)
  @Matches(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, { message: 'Die E-Mail-Adresse ist ungültig.' })
  @MaxLength(255, { message: 'Die E-Mail-Adresse ist ungültig.' })
  email!: string;

  @IsString()
  @MinLength(1, { message: 'Das Passwort fehlt.' })
  @MaxLength(200, { message: 'Das Passwort fehlt.' })
  password!: string;

  @IsString()
  passwordRepeat!: string;

  @IsInt({ message: 'Die Rolle fehlt.' })
  roleId!: number;
}
