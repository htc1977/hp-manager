import { IsBoolean } from 'class-validator';

export class DocumentReleaseDto {
  @IsBoolean({ message: 'Die Freigabe ist ungültig.' })
  released!: boolean;
}
