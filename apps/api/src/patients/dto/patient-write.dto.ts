import { Transform } from 'class-transformer';
import { IsOptional, IsString } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class PatientWriteDto {
  @Transform(trim)
  @IsString({ message: 'Der Name fehlt.' })
  name!: string;

  @Transform(trim)
  @IsOptional()
  @IsString({ message: 'Die Anrede ist ungültig.' })
  salutation?: string;

  @Transform(trim)
  @IsString({ message: 'Die Straße fehlt.' })
  street!: string;

  @Transform(trim)
  @IsString({ message: 'Die Hausnummer fehlt.' })
  houseNumber!: string;

  @Transform(trim)
  @IsString({ message: 'Die PLZ fehlt.' })
  postalCode!: string;

  @Transform(trim)
  @IsString({ message: 'Der Ort fehlt.' })
  city!: string;

  @Transform(trim)
  @IsString({ message: 'Die E-Mail-Adresse fehlt.' })
  email!: string;

  @Transform(trim)
  @IsOptional()
  @IsString({ message: 'Das Telefon ist ungültig.' })
  phone?: string;

  @Transform(trim)
  @IsString({ message: 'Das Geburtsdatum fehlt.' })
  birthDate!: string;

  @Transform(trim)
  @IsString({ message: 'Das Geschlecht fehlt.' })
  gender!: string;

  @Transform(trim)
  @IsOptional()
  @IsString({ message: 'Die Notizen sind ungültig.' })
  notes?: string;
}
