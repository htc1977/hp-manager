import { Global, Module } from '@nestjs/common';
import { APP_CONFIG } from './config/app-config';
import { loadConfig } from './config/load-config';
import { PrismaService } from './prisma/prisma.service';

@Global()
@Module({
  providers: [
    {
      provide: APP_CONFIG,
      useFactory: () => loadConfig(),
    },
    PrismaService,
  ],
  exports: [APP_CONFIG, PrismaService],
})
export class CoreModule {}
