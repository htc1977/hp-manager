import { BadRequestException, Controller, Get, Inject, Query } from '@nestjs/common';
import { StatisticsService } from './statistics.service';

@Controller()
export class StatisticsController {
  constructor(@Inject(StatisticsService) private readonly statistics: StatisticsService) {}

  @Get('statistics/today')
  today() {
    return this.statistics.today();
  }

  @Get('statistics')
  report(@Query('year') year?: string) {
    return this.statistics.report(parseYear(year));
  }
}

function parseYear(value: string | undefined): number | null {
  if (value === undefined || value.trim() === '') return null;
  if (!/^\d{4}$/.test(value.trim())) {
    throw new BadRequestException('Das Jahr ist ungültig.');
  }
  const year = Number(value);
  if (year < 1900 || year > 9999) throw new BadRequestException('Das Jahr ist ungültig.');
  return year;
}
