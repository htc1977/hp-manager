import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { actorFrom } from '../audit/actor';
import { parseDto } from '../http/parse-dto';
import {
  requireAdministrator,
  requireConsentDeletion,
  requirePatientErasure,
} from '../users/access';
import { DeletionService } from './deletion.service';
import { ConsentWriteDto, PrivacySettingsDto, ProcessorWriteDto } from './dto/privacy.dto';
import { PrivacyService } from './privacy.service';

const patientId = new ParseIntPipe({
  exceptionFactory: () => new BadRequestException('Die Patienten-Id ist ungültig.'),
});

const processorId = new ParseIntPipe({
  exceptionFactory: () => new BadRequestException('Die Verarbeiter-Id ist ungültig.'),
});

const consentId = new ParseIntPipe({
  exceptionFactory: () => new BadRequestException('Die Einwilligungs-Id ist ungültig.'),
});

@Controller()
export class PrivacyController {
  constructor(
    @Inject(PrivacyService) private readonly privacy: PrivacyService,
    @Inject(DeletionService) private readonly deletion: DeletionService,
  ) {}

  @Get('patients/:id/consents')
  consents(@Param('id', patientId) id: number) {
    return this.privacy.listConsents(id);
  }

  @Post('patients/:id/consents')
  @HttpCode(HttpStatus.CREATED)
  async recordConsent(
    @Param('id', patientId) id: number,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    return this.privacy.recordConsent(
      id,
      await parseDto(ConsentWriteDto, body),
      actorFrom(request),
    );
  }

  @Delete('patients/:id/consents/:consentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeConsent(
    @Param('id', patientId) id: number,
    @Param('consentId', consentId) consent: number,
    @Req() request: Request,
  ): Promise<void> {
    requireConsentDeletion(request);
    await this.privacy.removeConsent(id, consent, actorFrom(request));
  }

  @Post('patients/:id/deletion')
  @HttpCode(HttpStatus.OK)
  requestDeletion(@Param('id', patientId) id: number, @Req() request: Request) {
    requirePatientErasure(request);
    return this.deletion.request(id, actorFrom(request));
  }

  @Delete('patients/:id/deletion')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokeDeletion(@Param('id', patientId) id: number, @Req() request: Request): Promise<void> {
    requirePatientErasure(request);
    await this.deletion.revoke(id, actorFrom(request));
  }

  @Get('privacy/purge-due')
  purgeDue(@Req() request: Request) {
    requirePatientErasure(request);
    return this.deletion.dueCount();
  }

  @Post('privacy/purge')
  @HttpCode(HttpStatus.OK)
  purge(@Req() request: Request) {
    requirePatientErasure(request);
    return this.deletion.purge(actorFrom(request));
  }

  @Get('privacy/protocols')
  protocols() {
    return this.privacy.listProtocols();
  }

  @Get('admin/privacy-settings')
  readSettings(@Req() request: Request) {
    requireAdministrator(request);
    return this.privacy.readSettings();
  }

  @Put('admin/privacy-settings')
  async saveSettings(@Body() body: unknown, @Req() request: Request) {
    requireAdministrator(request);
    return this.privacy.saveSettings(await parseDto(PrivacySettingsDto, body), actorFrom(request));
  }

  @Get('privacy/processors')
  processors() {
    return this.privacy.listProcessors();
  }

  @Post('admin/processors')
  @HttpCode(HttpStatus.CREATED)
  async createProcessor(@Body() body: unknown, @Req() request: Request) {
    requireAdministrator(request);
    return this.privacy.createProcessor(
      await parseDto(ProcessorWriteDto, body),
      actorFrom(request),
    );
  }

  @Patch('admin/processors/:id')
  async updateProcessor(
    @Param('id', processorId) id: number,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    requireAdministrator(request);
    return this.privacy.updateProcessor(
      id,
      await parseDto(ProcessorWriteDto, body),
      actorFrom(request),
    );
  }

  @Delete('admin/processors/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeProcessor(
    @Param('id', processorId) id: number,
    @Req() request: Request,
  ): Promise<void> {
    requireAdministrator(request);
    await this.privacy.removeProcessor(id, actorFrom(request));
  }
}
