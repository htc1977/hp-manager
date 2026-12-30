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
  Query,
  Req,
} from '@nestjs/common';
import { SESSION_SORT } from '@hp/shared';
import type { Request } from 'express';
import { actorFrom } from '../audit/actor';
import { listSort } from '../http/list-sort';
import { parseDto } from '../http/parse-dto';
import { SessionBillingDto } from './dto/session-billing.dto';
import { SessionWriteDto } from './dto/session-write.dto';
import { sessionListError } from './session-rules';
import { SessionsService } from './sessions.service';

const sessionId = new ParseIntPipe({
  exceptionFactory: () => new BadRequestException('Die Sitzungs-Id ist ungültig.'),
});

const patientIdPipe = new ParseIntPipe({
  exceptionFactory: () => new BadRequestException('Die Patienten-Id ist ungültig.'),
});

@Controller()
export class SessionsController {
  constructor(@Inject(SessionsService) private readonly sessions: SessionsService) {}

  @Get('sessions')
  list(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('patientId') patientId?: string,
    @Query('billing') billing?: string,
    @Query('page') page?: string,
    @Query('sort') sort?: string,
    @Query('dir') dir?: string,
  ) {
    const filter = {
      from: blankToNull(from),
      to: blankToNull(to),
      billing: typeof billing === 'string' && billing.trim() !== '' ? billing.trim() : 'unbilled',
    };
    const error = sessionListError(filter);
    if (error) throw new BadRequestException(error);
    return this.sessions.list({
      from: filter.from,
      to: filter.to,
      patientId: optionalPatientId(patientId),
      billing: filter.billing as 'unbilled' | 'billed' | 'all',
      page: pageNumber(page),
      sort: listSort(SESSION_SORT, sort, dir),
    });
  }

  @Get('sessions/:id')
  detail(@Param('id', sessionId) id: number) {
    return this.sessions.detail(id);
  }

  @Get('patients/:patientId/sessions')
  listForPatient(@Param('patientId', patientIdPipe) patientId: number) {
    return this.sessions.listForPatient(patientId);
  }

  @Post('patients/:patientId/sessions')
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Param('patientId', patientIdPipe) patientId: number,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    return this.sessions.create(
      patientId,
      await parseDto(SessionWriteDto, body),
      actorFrom(request),
    );
  }

  @Patch('sessions/:id/billing')
  async setBilling(
    @Param('id', sessionId) id: number,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    return this.sessions.setBilling(
      id,
      await parseDto(SessionBillingDto, body),
      actorFrom(request),
    );
  }

  @Patch('sessions/:id')
  async update(@Param('id', sessionId) id: number, @Body() body: unknown, @Req() request: Request) {
    return this.sessions.update(id, await parseDto(SessionWriteDto, body), actorFrom(request));
  }

  @Delete('sessions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', sessionId) id: number, @Req() request: Request) {
    await this.sessions.remove(id, actorFrom(request));
  }
}

function blankToNull(value: string | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function optionalPatientId(value: string | undefined): number | null {
  if (value === undefined || value.trim() === '') return null;
  if (!/^[1-9]\d*$/.test(value.trim())) {
    throw new BadRequestException('Der Patient ist ungültig.');
  }
  const id = Number(value);
  if (!Number.isSafeInteger(id)) {
    throw new BadRequestException('Der Patient ist ungültig.');
  }
  return id;
}

function pageNumber(value: string | undefined): number {
  if (value === undefined || value.trim() === '') return 1;
  if (!/^[1-9]\d*$/.test(value.trim())) {
    throw new BadRequestException('Die Seite ist ungültig.');
  }
  const page = Number(value);
  if (!Number.isSafeInteger(page)) {
    throw new BadRequestException('Die Seite ist ungültig.');
  }
  return page;
}
