import { Body, Controller, Get, Inject, Put, Req } from '@nestjs/common';
import type { PracticeRecord } from '@hp/shared';
import type { Request } from 'express';
import { actorFrom } from '../audit/actor';
import { parseDto } from '../http/parse-dto';
import { InvoicePracticeDto } from '../invoices/dto/invoice.dto';
import { requireAdministrator } from '../users/access';
import { PracticeService } from './practice.service';

@Controller()
export class PracticeController {
  constructor(@Inject(PracticeService) private readonly practice: PracticeService) {}

  @Get('practice')
  readForStaff(): Promise<PracticeRecord> {
    return this.practice.read();
  }

  @Get('admin/practice')
  read(@Req() request: Request): Promise<PracticeRecord> {
    requireAdministrator(request);
    return this.practice.read();
  }

  @Put('admin/practice')
  async save(@Body() body: unknown, @Req() request: Request): Promise<PracticeRecord> {
    requireAdministrator(request);
    const parsed = await parseDto(InvoicePracticeDto, body);
    return this.practice.save(parsed, actorFrom(request));
  }
}
