import { Global, Module } from '@nestjs/common';
import { APP_CONFIG } from './config/app-config';
import { loadConfig } from './config/load-config';
import { SmtpAccess } from './mail/smtp-access';
import { PrismaService } from './prisma/prisma.service';

@Global()
@Module({
  providers: [
    {
      provide: APP_CONFIG,
      useFactory: () => loadConfig(),
    },
    PrismaService,
    SmtpAccess,
  ],
  exports: [APP_CONFIG, PrismaService, SmtpAccess],
})
export class CoreModule {}
