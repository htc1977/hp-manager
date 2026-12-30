import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { actorFrom } from '../audit/actor';
import { parseDto } from '../http/parse-dto';
import { requireAdministrator } from '../users/access';
import { MailTemplateDto } from './dto/mail-template.dto';
import { MailTemplateService } from './mail-template.service';

@Controller('admin/mail-templates')
export class MailTemplateController {
  constructor(@Inject(MailTemplateService) private readonly templates: MailTemplateService) {}

  @Get()
  list(@Req() request: Request) {
    requireAdministrator(request);
    return this.templates.list();
  }

  @Get(':kind')
  detail(@Param('kind') kind: string, @Req() request: Request) {
    requireAdministrator(request);
    return this.templates.detail(kind);
  }

  @Put(':kind')
  async save(@Param('kind') kind: string, @Body() body: unknown, @Req() request: Request) {
    requireAdministrator(request);
    return this.templates.save(kind, await parseDto(MailTemplateDto, body), actorFrom(request));
  }

  @Delete(':kind')
  reset(@Param('kind') kind: string, @Req() request: Request) {
    requireAdministrator(request);
    return this.templates.reset(kind, actorFrom(request));
  }

  @Post(':kind/preview')
  @HttpCode(HttpStatus.OK)
  async preview(@Param('kind') kind: string, @Body() body: unknown, @Req() request: Request) {
    requireAdministrator(request);
    return this.templates.preview(kind, await parseDto(MailTemplateDto, body));
  }
}
