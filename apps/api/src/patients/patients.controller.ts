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
  Query,
  Req,
} from '@nestjs/common';
import { PATIENT_SORT } from '@hp/shared';
import type { Request } from 'express';
import { actorFrom } from '../audit/actor';
import { listSort } from '../http/list-sort';
import { parseDto } from '../http/parse-dto';
import { PatientActiveDto } from './dto/patient-active.dto';
import { PatientWriteDto } from './dto/patient-write.dto';
import { PatientsService } from './patients.service';

const patientId = new ParseIntPipe({
  exceptionFactory: () => new BadRequestException('Die Patienten-Id ist ungültig.'),
});

@Controller()
export class PatientsController {
  constructor(@Inject(PatientsService) private readonly patients: PatientsService) {}

  @Get('patients/options')
  options() {
    return this.patients.listOptions();
  }

  @Get('patients')
  list(
    @Query('q') q?: string,
    @Query('activeOnly') activeOnly?: string,
    @Query('page') page?: string,
    @Query('sort') sort?: string,
    @Query('dir') dir?: string,
  ) {
    return this.patients.list({
      q: typeof q === 'string' ? q : '',
      activeOnly: activeOnly !== 'false',
      page: pageNumber(page),
      sort: listSort(PATIENT_SORT, sort, dir),
    });
  }

  @Get('patients/:id')
  detail(@Param('id', patientId) id: number, @Req() request: Request) {
    return this.patients.detail(id, actorFrom(request));
  }

  @Post('patients')
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() body: unknown, @Req() request: Request) {
    return this.patients.create(await parseDto(PatientWriteDto, body), actorFrom(request));
  }

  @Patch('patients/:id/active')
  async setActive(
    @Param('id', patientId) id: number,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    return this.patients.setActive(id, await parseDto(PatientActiveDto, body), actorFrom(request));
  }

  @Patch('patients/:id')
  async update(@Param('id', patientId) id: number, @Body() body: unknown, @Req() request: Request) {
    return this.patients.update(id, await parseDto(PatientWriteDto, body), actorFrom(request));
  }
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
