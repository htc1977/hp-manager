import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { MailDebugService } from './mail-debug.service';

@Module({
  controllers: [AdminController],
  providers: [MailDebugService],
})
export class AdminModule {}
