import { Transform } from 'class-transformer';
import { IsString } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class SessionBillingDto {
  @Transform(trim)
  @IsString({ message: 'Der Abrechnungsstatus fehlt.' })
  billingStatus!: string;
}
