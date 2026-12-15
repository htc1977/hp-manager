import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CALDAV_SYNC_JOB, caldavSyncSlot } from '@hp/shared';
import { PrismaService } from '../prisma/prisma.service';
import { failureText } from './job-summary';
import { AppointmentSyncService } from './sync.service';

const TICK_MS = 20_000;

@Injectable()
export class CaldavCronService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CaldavCronService.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  private firedSlot: string | null = null;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AppointmentSyncService) private readonly sync: AppointmentSyncService,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.prisma.syncRun.updateMany({
        where: { job: CALDAV_SYNC_JOB, status: 'running' },
        data: {
          status: 'failed',
          finishedAt: new Date(),
          protocol: 'Der Lauf wurde abgebrochen.',
        },
      });
      await this.prisma.cronJob.upsert({
        where: { job: CALDAV_SYNC_JOB },
        update: {},
        create: { job: CALDAV_SYNC_JOB, enabled: false },
      });
    } catch (error) {
      this.logger.warn(`Zeitplan: ${failureText(error)}`);
    }
    const beat = () => {
      void this.tick().catch((error: unknown) => {
        this.logger.error(`Zeitplan: ${failureText(error)}`);
      });
    };
    beat();
    this.timer = setInterval(beat, TICK_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async tick(now = new Date()): Promise<void> {
    const slot = caldavSyncSlot(now);
    if (this.firedSlot === slot) return;
    const row = await this.prisma.cronJob.findUnique({ where: { job: CALDAV_SYNC_JOB } });
    this.firedSlot = slot;
    if (!row?.enabled) return;
    const run = await this.sync.run('schedule');
    this.logger.log(`CalDAV-Abgleich ${run.status}`);
  }
}
