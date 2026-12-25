import { Inject, Injectable } from '@nestjs/common';
import type { AppConfig, AuthUser } from '@hp/shared';
import { APP_CONFIG } from '../config/app-config';
import { PrismaService } from '../prisma/prisma.service';
import { authenticateUser } from './authenticate';
import type { PendingStaffOtp } from './staff-otp';
import { StaffOtpService } from './staff-otp.service';

@Injectable()
export class AuthService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(StaffOtpService) private readonly otp: StaffOtpService,
  ) {}

  authenticate(username: string, password: string): Promise<AuthUser | null> {
    return authenticateUser(this.prisma, this.config, username, password);
  }

  beginOtp(user: AuthUser): Promise<PendingStaffOtp | null> {
    return this.otp.beginLogin(user);
  }

  finishOtp(pending: PendingStaffOtp | undefined, code: string): Promise<AuthUser> {
    return this.otp.finishLogin(pending, code);
  }

  get cookieSecure(): boolean {
    return this.config.auth.cookieSecure;
  }
}
