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
import {
  APPOINTMENT_CALENDAR_MAX_DAYS,
  addCalendarDays,
  calendarDayCount,
  nextBerlinDay,
  startOfBerlinDay,
  todayInBerlin,
} from '@hp/shared';
import type { Request } from 'express';
import { actorFrom } from '../audit/actor';
import { parseDto } from '../http/parse-dto';
import { appointmentStatusOrAll } from './appointment-rules';
import { AppointmentsService } from './appointments.service';
import { AppointmentCancelDto } from './dto/appointment-cancel.dto';
import { AppointmentDecisionDto } from './dto/appointment-decision.dto';
import { AppointmentWriteDto } from './dto/appointment-write.dto';

const appointmentId = new ParseIntPipe({
  exceptionFactory: () => new BadRequestException('Die Termin-Id ist ungültig.'),
});

@Controller()
export class AppointmentsController {
  constructor(@Inject(AppointmentsService) private readonly appointments: AppointmentsService) {}

  @Get('appointments/calendar')
  calendar(@Query('from') from?: string, @Query('to') to?: string) {
    const fromDate = bound(from, 'start');
    const toDate = bound(to, 'end');
    if (!fromDate || !toDate || !from || !to) {
      throw new BadRequestException('Der Zeitraum ist ungültig.');
    }
    if (fromDate.getTime() >= toDate.getTime()) {
      throw new BadRequestException('Der Zeitraum ist ungültig.');
    }
    const exclusiveEnd = addCalendarDays(to.trim(), 1);
    const days = exclusiveEnd ? calendarDayCount(from.trim(), exclusiveEnd) : null;
    if (days === null || days < 1 || days > APPOINTMENT_CALENDAR_MAX_DAYS) {
      throw new BadRequestException('Der Zeitraum ist ungültig.');
    }
    return this.appointments.calendar({ from: fromDate, to: toDate });
  }

  @Get('appointments')
  list(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('patientId') patientId?: string,
    @Query('status') status?: string,
    @Query('upcoming') upcoming?: string,
    @Query('page') page?: string,
    @Query('dir') dir?: string,
  ) {
    const direction = dir?.trim() || 'asc';
    if (direction !== 'asc' && direction !== 'desc') {
      throw new BadRequestException('Die Sortierung ist ungültig.');
    }
    const parsedStatus = appointmentStatusOrAll(status?.trim() || 'all');
    if (!parsedStatus) throw new BadRequestException('Der Status ist ungültig.');
    const fromDate = bound(from, 'start');
    const toDate = bound(to, 'end');
    if (fromDate && toDate && fromDate.getTime() >= toDate.getTime()) {
      throw new BadRequestException('Der Zeitraum ist ungültig.');
    }
    const defaultFrom =
      upcoming === 'false' || (from !== undefined && from.trim() !== '')
        ? fromDate
        : startOfBerlinDay(todayInBerlin());
    return this.appointments.list({
      from: defaultFrom,
      to: toDate,
      patientId: optionalId(patientId),
      status: parsedStatus,
      page: pageNumber(page),
      direction,
    });
  }

  @Get('appointment-tasks')
  tasks(@Query('status') status?: string, @Query('page') page?: string) {
    const parsed = status?.trim() || 'open';
    if (parsed !== 'open' && parsed !== 'done' && parsed !== 'all') {
      throw new BadRequestException('Der Status ist ungültig.');
    }
    return this.appointments.tasks({ status: parsed, page: pageNumber(page) });
  }

  @Get('appointment-tasks/count')
  taskCount() {
    return this.appointments.openTaskCount();
  }

  @Get('appointments/:id')
  detail(@Param('id', appointmentId) id: number) {
    return this.appointments.detail(id);
  }

  @Post('appointments')
  @HttpCode(HttpStatus.CREATED)
  create(@Body() body: unknown, @Req() request: Request) {
    return parseDto(AppointmentWriteDto, body).then((parsed) =>
      this.appointments.create(parsed, actorFrom(request)),
    );
  }

  @Patch('appointments/:id')
  update(@Param('id', appointmentId) id: number, @Body() body: unknown, @Req() request: Request) {
    return parseDto(AppointmentWriteDto, body).then((parsed) =>
      this.appointments.update(id, parsed, actorFrom(request)),
    );
  }

  @Post('appointments/:id/cancel')
  @HttpCode(HttpStatus.OK)
  cancel(@Param('id', appointmentId) id: number, @Body() body: unknown, @Req() request: Request) {
    return parseDto(AppointmentCancelDto, body).then((parsed) =>
      this.appointments.cancel(id, parsed, actorFrom(request)),
    );
  }

  @Post('appointments/:id/decision')
  @HttpCode(HttpStatus.OK)
  decide(@Param('id', appointmentId) id: number, @Body() body: unknown, @Req() request: Request) {
    return parseDto(AppointmentDecisionDto, body).then((parsed) =>
      this.appointments.decide(id, parsed, actorFrom(request)),
    );
  }
}

function bound(value: string | undefined, edge: 'start' | 'end'): Date | null {
  if (value === undefined || value.trim() === '') return null;
  const date = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date))
    throw new BadRequestException('Der Zeitraum ist ungültig.');
  const instant = edge === 'start' ? startOfBerlinDay(date) : nextBerlinDay(date);
  if (!instant) throw new BadRequestException('Der Zeitraum ist ungültig.');
  return instant;
}

function optionalId(value: string | undefined): number | null {
  if (value === undefined || value.trim() === '') return null;
  if (!/^[1-9]\d*$/.test(value.trim()))
    throw new BadRequestException('Die Patienten-Id ist ungültig.');
  return Number(value);
}

function pageNumber(value: string | undefined): number {
  if (value === undefined || value.trim() === '') return 1;
  if (!/^[1-9]\d*$/.test(value.trim())) throw new BadRequestException('Die Seite ist ungültig.');
  const page = Number(value);
  if (page > 10_000) throw new BadRequestException('Die Seite ist ungültig.');
  return page;
}
