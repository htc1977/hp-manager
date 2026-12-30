import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import {
  INVOICE_SORT,
  canIssueInvoices,
  isInvoiceStatusFilter,
  type AppConfig,
  type InvoiceStatusFilter,
  type ReminderStatus,
} from '@hp/shared';
import type { Request } from 'express';
import { actorFrom } from '../audit/actor';
import { resetPageBase } from '../auth/user-rules';
import { APP_CONFIG } from '../config/app-config';
import { listSort } from '../http/list-sort';
import { parseDto } from '../http/parse-dto';
import { requireAdministrator } from '../users/access';
import {
  InvoiceCancelDto,
  InvoiceCreateDto,
  InvoiceSettingsDto,
  PaymentStatusDto,
  ReminderDoneDto,
} from './dto/invoice.dto';
import { InvoiceSettingsService } from './invoice-settings.service';
import { InvoicesService } from './invoices.service';

const invoiceId = new ParseIntPipe({
  exceptionFactory: () => new BadRequestException('Die Rechnungs-Id ist ungültig.'),
});

@Controller()
export class InvoicesController {
  constructor(
    @Inject(InvoicesService) private readonly invoices: InvoicesService,
    @Inject(InvoiceSettingsService) private readonly settings: InvoiceSettingsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get('invoices/setup')
  async setup(@Req() request: Request) {
    const loaded = await this.invoices.setup();
    return { ...loaded, canIssue: canIssueInvoices(roleOf(request)) };
  }

  @Get('invoices/billable-sessions')
  billable(@Query('patientId') patientId?: string) {
    return this.invoices.billableSessions(requiredPatientId(patientId));
  }

  @Get('invoices')
  list(
    @Query('patientId') patientId?: string,
    @Query('reminder') reminder?: string,
    @Query('payment') payment?: string,
    @Query('q') q?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('page') page?: string,
    @Query('sort') sort?: string,
    @Query('dir') dir?: string,
  ) {
    return this.invoices.list({
      patientId: optionalPatientId(patientId),
      reminder: reminderFilter(reminder),
      payment: paymentFilter(payment),
      q: q?.trim() ?? '',
      from: optionalDate(from),
      to: optionalDate(to),
      page: pageNumber(page),
      sort: listSort(INVOICE_SORT, sort, dir),
    });
  }

  @Post('invoices')
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() body: unknown, @Req() request: Request) {
    requireIssuer(request);
    return this.invoices.create(
      await parseDto(InvoiceCreateDto, body),
      actorFrom(request),
      pageBase(request, this.config),
    );
  }

  @Post('invoices/preview')
  @HttpCode(HttpStatus.OK)
  async preview(@Body() body: unknown, @Req() request: Request) {
    requireIssuer(request);
    return this.invoices.preview(
      await parseDto(InvoiceCreateDto, body),
      pageBase(request, this.config),
    );
  }

  @Get('admin/invoice-settings')
  readSettings(@Req() request: Request) {
    requireAdministrator(request);
    return this.settings.read();
  }

  @Put('admin/invoice-settings')
  async saveSettings(@Body() body: unknown, @Req() request: Request) {
    requireAdministrator(request);
    const parsed = await parseDto(InvoiceSettingsDto, body);
    return this.settings.save(parsed, actorFrom(request));
  }

  @Get('invoices/:id')
  detail(@Param('id', invoiceId) id: number) {
    return this.invoices.detail(id);
  }

  @Get('invoices/:id/pdf')
  pdf(@Param('id', invoiceId) id: number) {
    return this.invoices.pdf(id);
  }

  @Post('invoices/:id/cancel')
  @HttpCode(HttpStatus.CREATED)
  async cancel(@Param('id', invoiceId) id: number, @Body() body: unknown, @Req() request: Request) {
    requireIssuer(request);
    return this.invoices.cancel(
      id,
      await parseDto(InvoiceCancelDto, body),
      actorFrom(request),
      pageBase(request, this.config),
    );
  }

  @Post('invoices/:id/reminder')
  @HttpCode(HttpStatus.OK)
  remind(@Param('id', invoiceId) id: number, @Req() request: Request) {
    requireIssuer(request);
    return this.invoices.remind(id, actorFrom(request), pageBase(request, this.config));
  }

  @Post('invoices/:id/resend')
  @HttpCode(HttpStatus.OK)
  resend(@Param('id', invoiceId) id: number, @Req() request: Request) {
    requireIssuer(request);
    return this.invoices.resend(id, actorFrom(request), pageBase(request, this.config));
  }

  @Patch('invoices/:id/payment')
  async setPayment(
    @Param('id', invoiceId) id: number,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    requireIssuer(request);
    const parsed = await parseDto(PaymentStatusDto, body);
    if (parsed.status !== 'paid' && parsed.status !== 'open') {
      throw new BadRequestException('Der Zahlungsstatus ist ungültig.');
    }
    return this.invoices.setPayment(id, parsed.status, actorFrom(request));
  }

  @Patch('invoices/:id/reminder')
  async markDone(
    @Param('id', invoiceId) id: number,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    requireIssuer(request);
    const parsed = await parseDto(ReminderDoneDto, body);
    if (parsed.status !== 'done') {
      throw new BadRequestException('Der Status ist ungültig.');
    }
    return this.invoices.markDone(id, actorFrom(request));
  }
}

function requireIssuer(request: Request): void {
  if (!request.session.user) throw new UnauthorizedException();
  if (!canIssueInvoices(roleOf(request))) {
    throw new ForbiddenException(
      'Diese Aktion ist dem Administrator und dem Heilpraktiker vorbehalten.',
    );
  }
}

function roleOf(request: Request): string {
  return request.session.user?.role ?? '';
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

function requiredPatientId(value: string | undefined): number {
  const id = optionalPatientId(value);
  if (id === null) throw new BadRequestException('Der Patient ist ungültig.');
  return id;
}

function optionalPatientId(value: string | undefined): number | null {
  if (value === undefined || value.trim() === '') return null;
  if (!/^[1-9]\d*$/.test(value.trim())) {
    throw new BadRequestException('Der Patient ist ungültig.');
  }
  const id = Number(value);
  if (!Number.isSafeInteger(id)) throw new BadRequestException('Der Patient ist ungültig.');
  return id;
}

function pageNumber(value: string | undefined): number {
  if (value === undefined || value.trim() === '') return 1;
  if (!/^[1-9]\d*$/.test(value.trim())) throw new BadRequestException('Die Seite ist ungültig.');
  const page = Number(value);
  if (!Number.isSafeInteger(page)) throw new BadRequestException('Die Seite ist ungültig.');
  return page;
}

function reminderFilter(value: string | undefined): ReminderStatus | 'all' {
  if (value === undefined || value.trim() === '' || value === 'all') return 'all';
  if (value === 'open' || value === 'sent' || value === 'done') return value;
  throw new BadRequestException('Der Status der Zahlungserinnerung ist ungültig.');
}

function paymentFilter(value: string | undefined): InvoiceStatusFilter | 'all' {
  if (value === undefined || value.trim() === '' || value === 'all') return 'all';
  if (isInvoiceStatusFilter(value)) return value;
  throw new BadRequestException('Der Zahlungsstatus ist ungültig.');
}

function optionalDate(value: string | undefined): string | null {
  if (value === undefined || value.trim() === '') return null;
  const date = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < '1900-01-01') {
    throw new BadRequestException('Der Zeitraum ist ungültig.');
  }
  return date;
}
