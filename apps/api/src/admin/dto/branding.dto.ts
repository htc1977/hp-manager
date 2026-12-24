import { Transform } from 'class-transformer';
import { IsString, Matches, MaxLength } from 'class-validator';
import { APP_TITLE_MAX } from '@hp/shared';

export class BrandingTitleDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Der Anwendungsname fehlt.' })
  @MaxLength(APP_TITLE_MAX, { message: 'Der Anwendungsname darf höchstens 80 Zeichen haben.' })
  @Matches(/\S/, { message: 'Der Anwendungsname fehlt.' })
  appTitle!: string;
}
