import { IsOptional, IsString } from 'class-validator';

export class MailTemplateDto {
  @IsString({ message: 'Der Betreff fehlt.' })
  subject!: string;

  @IsString({ message: 'Der Text fehlt.' })
  body!: string;

  @IsOptional()
  @IsString({ message: 'Der weitere Text ist ungültig.' })
  closing?: string;
}
