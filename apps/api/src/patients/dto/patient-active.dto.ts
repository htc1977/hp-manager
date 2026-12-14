import { IsBoolean } from 'class-validator';

export class PatientActiveDto {
  @IsBoolean({ message: 'Der Aktiv-Status fehlt.' })
  active!: boolean;
}
