import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { caldavSyncSlot } from '@hp/shared';
import { failureText } from '../caldav/job-summary';
import { AppointmentReminderService } from './appointment-reminder.service';

const TICK_MS = 20_000;

@Injectable()
export class AppointmentReminderCronService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AppointmentReminderCronService.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  private firedSlot: string | null = null;

  constructor(
    @Inject(AppointmentReminderService) private readonly reminders: AppointmentReminderService,
  ) {}

  onModuleInit(): void {
    const beat = () => {
      void this.tick().catch((error: unknown) => {
        this.logger.error(`Terminerinnerung: ${failureText(error)}`);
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
    this.firedSlot = slot;
    const run = await this.reminders.run(now, false);
    if (run.sent > 0 || run.failed > 0) {
      this.logger.log(
        `Terminerinnerung: ${run.sent} gesendet, ${run.failed} fehlgeschlagen, ${run.skipped} übersprungen.`,
      );
    }
  }
}
