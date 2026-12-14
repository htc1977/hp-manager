import { Inject, Injectable } from '@nestjs/common';
import type { AppConfig, AuthUser } from '@onex/shared';
import { APP_CONFIG } from '../config/app-config';
import { PrismaService } from '../prisma/prisma.service';
import { authenticateUser } from './authenticate';

@Injectable()
export class AuthService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  authenticate(username: string, password: string): Promise<AuthUser | null> {
    return authenticateUser(this.prisma, this.config, username, password);
  }

  get cookieSecure(): boolean {
    return this.config.auth.cookieSecure;
  }
}
