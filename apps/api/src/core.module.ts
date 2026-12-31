import { Global, Module } from '@nestjs/common';
import { LoginThrottle } from './auth/login-throttle';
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
    LoginThrottle,
  ],
  exports: [APP_CONFIG, PrismaService, SmtpAccess, LoginThrottle],
})
export class CoreModule {}
