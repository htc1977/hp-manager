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
import type { Request } from 'express';
import { actorFrom } from '../audit/actor';
import { parseDto } from '../http/parse-dto';
import { TherapyPlanWriteDto } from './dto/therapy-write.dto';
import { TherapyService } from './therapy.service';

const planId = new ParseIntPipe({
  exceptionFactory: () => new BadRequestException('Die Therapieplan-Id ist ungültig.'),
});

const patientIdPipe = new ParseIntPipe({
  exceptionFactory: () => new BadRequestException('Die Patienten-Id ist ungültig.'),
});

@Controller()
export class TherapyController {
  constructor(@Inject(TherapyService) private readonly therapy: TherapyService) {}

  @Get('patients/:patientId/therapy-plans')
  listForPatient(@Param('patientId', patientIdPipe) patientId: number) {
    return this.therapy.listForPatient(patientId);
  }

  @Post('patients/:patientId/therapy-plans')
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Param('patientId', patientIdPipe) patientId: number,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    return this.therapy.create(
      patientId,
      await parseDto(TherapyPlanWriteDto, body),
      actorFrom(request),
    );
  }

  @Get('therapy-plans/:id')
  detail(@Param('id', planId) id: number) {
    return this.therapy.detail(id);
  }

  @Patch('therapy-plans/:id')
  async update(@Param('id', planId) id: number, @Body() body: unknown, @Req() request: Request) {
    return this.therapy.update(id, await parseDto(TherapyPlanWriteDto, body), actorFrom(request));
  }
}
