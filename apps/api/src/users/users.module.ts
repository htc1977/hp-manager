import { Module } from '@nestjs/common';
import { AuthController } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import { StaffOtpService } from '../auth/staff-otp.service';
import { UserBootstrap } from '../auth/user-bootstrap';
import { SmtpMailer } from '../mail/smtp-mailer';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  controllers: [AuthController, UsersController],
  providers: [AuthService, StaffOtpService, UsersService, SmtpMailer, UserBootstrap],
  exports: [AuthService],
})
export class UsersModule {}
