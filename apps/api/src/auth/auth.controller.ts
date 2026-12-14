import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Logger,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { AuthUser } from '@onex/shared';
import type { Request, Response } from 'express';
import { resetPageBase } from './user-rules';
import { AuthService } from './auth.service';
import { Public } from './public.decorator';
import { clearSessionCookie } from './session.middleware';
import { parseDto } from '../http/parse-dto';
import { actorFrom } from '../audit/actor';
import { ChangePasswordDto, ResetConfirmDto, ResetRequestDto } from '../users/dto/password.dto';
import { UsersService } from '../users/users.service';

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(UsersService) private readonly users: UsersService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Req() request: Request): Promise<AuthUser> {
    const credentials = readCredentials(body);
    const user = credentials
      ? await this.auth.authenticate(credentials.username, credentials.password)
      : null;
    if (!user) {
      Logger.warn(`Anmeldung abgelehnt (${labelFor(credentials?.username ?? '')})`, 'Auth');
      throw new UnauthorizedException('Anmeldung fehlgeschlagen.');
    }
    await regenerateSession(request);
    request.session.user = user;
    Logger.log(`Anmeldung ${user.username}`, 'Auth');
    return user;
  }

  @Get('me')
  me(@Req() request: Request): AuthUser {
    const user = request.session.user;
    if (!user) {
      throw new UnauthorizedException();
    }
    return user;
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await destroySession(request);
    clearSessionCookie(response, this.auth.cookieSecure);
  }

  @Post('password')
  @HttpCode(204)
  async changePassword(@Body() body: unknown, @Req() request: Request): Promise<void> {
    const user = request.session.user;
    if (!user) throw new UnauthorizedException();
    await this.users.changePassword(
      user.id,
      await parseDto(ChangePasswordDto, body),
      actorFrom(request),
      request.sessionID,
    );
  }

  @Public()
  @Post('password-reset')
  @HttpCode(200)
  async requestReset(@Body() body: unknown, @Req() request: Request): Promise<{ message: string }> {
    const parsed = await parseDto(ResetRequestDto, body);
    const forwarded = request.get('x-forwarded-proto')?.split(',')[0]?.trim();
    await this.users.requestReset(
      parsed.email,
      resetPageBase({
        origin: request.get('origin'),
        protocol: forwarded || request.protocol,
        host: request.get('host'),
      }),
    );
    return { message: this.users.resetNotice() };
  }

  @Public()
  @Post('password-reset/confirm')
  @HttpCode(204)
  async confirmReset(@Body() body: unknown): Promise<void> {
    const parsed = await parseDto(ResetConfirmDto, body);
    await this.users.confirmReset(parsed.token, parsed.password, parsed.passwordRepeat);
  }
}

function readCredentials(body: unknown): { username: string; password: string } | null {
  if (typeof body !== 'object' || body === null) {
    return null;
  }
  const record = body as Record<string, unknown>;
  if (typeof record.username !== 'string' || typeof record.password !== 'string') {
    return null;
  }
  return { username: record.username, password: record.password };
}

function labelFor(username: string): string {
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(username.trim()) ? username.trim() : 'ungültig';
}

function regenerateSession(request: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    request.session.regenerate((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

function destroySession(request: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    request.session.destroy((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}
