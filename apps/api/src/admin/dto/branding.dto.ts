import { Transform, Type } from 'class-transformer';
import { IsString, Matches, MaxLength, ValidateNested } from 'class-validator';
import { APP_TITLE_MAX } from '@hp/shared';

export class BrandingTitleDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Der Anwendungsname fehlt.' })
  @MaxLength(APP_TITLE_MAX, { message: 'Der Anwendungsname darf höchstens 80 Zeichen haben.' })
  @Matches(/\S/, { message: 'Der Anwendungsname fehlt.' })
  appTitle!: string;
}

const HEX = /^#[0-9A-Fa-f]{6}$/;

export class BrandingColorsDto {
  @IsString()
  @Matches(HEX, { message: 'Die Farbe Hintergrund ist ungültig.' })
  paper!: string;

  @IsString()
  @Matches(HEX, { message: 'Die Farbe Fläche ist ungültig.' })
  card!: string;

  @IsString()
  @Matches(HEX, { message: 'Die Farbe Text ist ungültig.' })
  ink!: string;

  @IsString()
  @Matches(HEX, { message: 'Die Farbe Akzent ist ungültig.' })
  accent!: string;

  @IsString()
  @Matches(HEX, { message: 'Die Farbe Linie ist ungültig.' })
  line!: string;

  @IsString()
  @Matches(HEX, { message: 'Die Farbe Umsatz ist ungültig.' })
  chartRevenue!: string;

  @IsString()
  @Matches(HEX, { message: 'Die Farbe Auslastung ist ungültig.' })
  chartUtil!: string;

  @IsString()
  @Matches(HEX, { message: 'Die Farbe Behandlungen ist ungültig.' })
  chartTreatment!: string;

  @IsString()
  @Matches(HEX, { message: 'Die Farbe Praxistermin ist ungültig.' })
  weekEvent!: string;

  @IsString()
  @Matches(HEX, { message: 'Die Farbe externer Kalender ist ungültig.' })
  weekExternal!: string;

  @IsString()
  @Matches(HEX, { message: 'Die Farbe Löschaktionen ist ungültig.' })
  danger!: string;

  @IsString()
  @Matches(HEX, { message: 'Die Farbe Eingabefelder ist ungültig.' })
  input!: string;

  @IsString()
  @Matches(HEX, { message: 'Die Farbe Sekundäre Buttons ist ungültig.' })
  secondary!: string;
}

export class BrandingColorsWriteDto {
  @ValidateNested()
  @Type(() => BrandingColorsDto)
  colors!: BrandingColorsDto;
}
