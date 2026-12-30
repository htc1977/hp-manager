import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import type { AppConfig } from '@hp/shared';
import type { Request } from 'express';
import { actorFrom } from '../audit/actor';
import { resetPageBase } from '../auth/user-rules';
import { APP_CONFIG } from '../config/app-config';
import { parseDto } from '../http/parse-dto';
import { requireAdministrator } from '../users/access';
import {
  AnamnesisAssignDto,
  AnamnesisCreateDto,
  AnamnesisResendDto,
  AnamnesisTemplateActiveDto,
  AnamnesisTemplateWriteDto,
  AnamnesisUpdateDto,
} from './dto/anamnesis.dto';
import { AnamnesisService } from './anamnesis.service';

const templateId = new ParseIntPipe({
  exceptionFactory: () => new BadRequestException('Die Vorlagen-Id ist ungültig.'),
});

const anamnesisId = new ParseIntPipe({
  exceptionFactory: () => new BadRequestException('Die Anamnese-Id ist ungültig.'),
});

const patientIdPipe = new ParseIntPipe({
  exceptionFactory: () => new BadRequestException('Die Patienten-Id ist ungültig.'),
});

@Controller('admin/anamnesis-templates')
export class AnamnesisTemplateController {
  constructor(@Inject(AnamnesisService) private readonly anamnesis: AnamnesisService) {}

  @Get()
  list(@Req() request: Request) {
    requireAdministrator(request);
    return this.anamnesis.listTemplates();
  }

  @Get(':id')
  detail(@Param('id', templateId) id: number, @Req() request: Request) {
    requireAdministrator(request);
    return this.anamnesis.templateDetail(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() body: unknown, @Req() request: Request) {
    requireAdministrator(request);
    return this.anamnesis.createTemplate(
      await parseDto(AnamnesisTemplateWriteDto, body),
      actorFrom(request),
    );
  }

  @Patch(':id/active')
  async setActive(
    @Param('id', templateId) id: number,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    requireAdministrator(request);
    const parsed = await parseDto(AnamnesisTemplateActiveDto, body);
    return this.anamnesis.setTemplateActive(id, parsed.active, actorFrom(request));
  }

  @Patch(':id')
  async update(
    @Param('id', templateId) id: number,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    requireAdministrator(request);
    return this.anamnesis.updateTemplate(
      id,
      await parseDto(AnamnesisTemplateWriteDto, body),
      actorFrom(request),
    );
  }
}

@Controller()
export class AnamnesisController {
  constructor(
    @Inject(AnamnesisService) private readonly anamnesis: AnamnesisService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get('anamnesis-templates/options')
  options() {
    return this.anamnesis.templateOptions();
  }

  @Get('patients/:patientId/anamneses')
  listForPatient(@Param('patientId', patientIdPipe) patientId: number) {
    return this.anamnesis.listForPatient(patientId);
  }

  @Post('patients/:patientId/anamneses/assign')
  @HttpCode(HttpStatus.CREATED)
  async assign(
    @Param('patientId', patientIdPipe) patientId: number,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    const parsed = await parseDto(AnamnesisAssignDto, body);
    return this.anamnesis.assign(
      patientId,
      parsed.templateId,
      pageBase(request, this.config),
      actorFrom(request),
    );
  }

  @Post('patients/:patientId/anamneses')
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Param('patientId', patientIdPipe) patientId: number,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    return this.anamnesis.create(
      patientId,
      await parseDto(AnamnesisCreateDto, body),
      actorFrom(request),
    );
  }

  @Get('anamneses/:id')
  detail(@Param('id', anamnesisId) id: number) {
    return this.anamnesis.detail(id);
  }

  @Post('anamneses/:id/resend')
  @HttpCode(HttpStatus.OK)
  async resend(
    @Param('id', anamnesisId) id: number,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    const parsed = await parseDto(AnamnesisResendDto, body);
    return this.anamnesis.resend(
      id,
      parsed.recipient,
      pageBase(request, this.config),
      actorFrom(request),
    );
  }

  @Patch('anamneses/:id')
  async update(
    @Param('id', anamnesisId) id: number,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    return this.anamnesis.update(id, await parseDto(AnamnesisUpdateDto, body), actorFrom(request));
  }
}

function pageBase(request: Request, config: AppConfig): string {
  if (config.app.publicUrl) return config.app.publicUrl;
  const forwarded = request.get('x-forwarded-proto')?.split(',')[0]?.trim();
  return resetPageBase({
    origin: request.get('origin'),
    protocol: forwarded || request.protocol,
    host: request.get('host'),
  });
}
