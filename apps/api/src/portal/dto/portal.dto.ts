import { Transform } from 'class-transformer';
import { IsObject, IsString } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class PortalLoginDto {
  @Transform(trim)
  @IsString({ message: 'Der Link ist ungültig oder abgelaufen.' })
  token!: string;
}

export class PortalAnswersDto {
  @IsObject({ message: 'Die Antworten sind ungültig.' })
  answers!: Record<string, unknown>;
}
