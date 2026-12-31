import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Logger,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type {
  AppConfig,
  AuthUser,
  StaffLoginResult,
  StaffOtpSetup,
  StaffOtpStatus,
} from '@hp/shared';
import type { Request, Response } from 'express';
import { mailPageBase } from './user-rules';
import { AuthService } from './auth.service';
import { LoginThrottle, STAFF_LOGIN_LOCKED } from './login-throttle';
import { APP_CONFIG } from '../config/app-config';
import { Public } from './public.decorator';
import { clearSessionCookie } from './session.middleware';
import { parseDto } from '../http/parse-dto';
import { actorFrom } from '../audit/actor';
import { ChangePasswordDto, ResetConfirmDto, ResetRequestDto } from '../users/dto/password.dto';
import { UsersService } from '../users/users.service';
import { StaffOtpCodeDto, StaffOtpDisableDto, StaffOtpSetupDto } from './dto/staff-otp.dto';
import { StaffOtpService } from './staff-otp.service';
import { STAFF_OTP_ATTEMPTS, STAFF_OTP_FAILED } from './staff-otp';

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(StaffOtpService) private readonly otp: StaffOtpService,
    @Inject(LoginThrottle) private readonly throttle: LoginThrottle,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Req() request: Request): Promise<StaffLoginResult> {
    const credentials = readCredentials(body);
    const username = credentials?.username ?? '';
    const ip = clientIp(request);
    if (this.throttle.staffBlocked(username, ip)) {
      Logger.warn(`Anmeldung gesperrt (${labelFor(username)})`, 'Auth');
      throw new HttpException(STAFF_LOGIN_LOCKED, HttpStatus.TOO_MANY_REQUESTS);
    }
    const user = credentials
      ? await this.auth.authenticate(credentials.username, credentials.password)
      : null;
    if (!user) {
      this.throttle.staffFailed(username, ip);
      Logger.warn(`Anmeldung abgelehnt (${labelFor(username)})`, 'Auth');
      if (this.throttle.staffBlocked(username, ip)) {
        throw new HttpException(STAFF_LOGIN_LOCKED, HttpStatus.TOO_MANY_REQUESTS);
      }
      throw new UnauthorizedException('Anmeldung fehlgeschlagen.');
    }
    this.throttle.staffSucceeded(user.username);
    const pending = await this.auth.beginOtp(user);
    await regenerateSession(request);
    if (pending) {
      request.session.pendingStaffOtp = pending;
      Logger.log(`Anmeldung ${user.username} wartet auf OTP`, 'Auth');
      return { otpRequired: true, method: pending.method };
    }
    request.session.user = user;
    Logger.log(`Anmeldung ${user.username}`, 'Auth');
    return user;
  }

  @Public()
  @Post('login/otp')
  @HttpCode(200)
  async loginOtp(@Body() body: unknown, @Req() request: Request): Promise<AuthUser> {
    const pending = request.session.pendingStaffOtp;
    const parsed = await parseDto(StaffOtpCodeDto, body);
    try {
      const user = await this.auth.finishOtp(pending, parsed.code);
      await regenerateSession(request);
      request.session.user = user;
      Logger.log(`Anmeldung ${user.username}`, 'Auth');
      return user;
    } catch (error) {
      if (pending) request.session.pendingStaffOtp = pending;
      if (pending && pending.attempts >= STAFF_OTP_ATTEMPTS) {
        delete request.session.pendingStaffOtp;
      }
      throw error instanceof UnauthorizedException
        ? error
        : new UnauthorizedException(STAFF_OTP_FAILED);
    }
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

  @Get('otp')
  otpStatus(@Req() request: Request): Promise<StaffOtpStatus> {
    const user = requireStaff(request);
    return this.otp.status(user.id);
  }

  @Post('otp/setup')
  async otpSetup(@Body() body: unknown, @Req() request: Request): Promise<StaffOtpSetup> {
    const user = requireStaff(request);
    const parsed = await parseDto(StaffOtpSetupDto, body);
    const setup = await this.otp.startSetup(
      user.id,
      parsed.method,
      actorFrom(request),
      parsed.currentCode,
      request.session.pendingStaffOtpManage,
    );
    delete request.session.pendingStaffOtpManage;
    return setup;
  }

  @Post('otp/confirm')
  async otpConfirm(@Body() body: unknown, @Req() request: Request): Promise<StaffOtpStatus> {
    const user = requireStaff(request);
    const parsed = await parseDto(StaffOtpCodeDto, body);
    return this.otp.confirmSetup(user.id, parsed.code, actorFrom(request));
  }

  @Post('otp/challenge')
  @HttpCode(204)
  async otpChallenge(@Req() request: Request): Promise<void> {
    const user = requireStaff(request);
    const pending = await this.otp.prepareActiveChallenge(user.id);
    if (pending) request.session.pendingStaffOtpManage = pending;
    else delete request.session.pendingStaffOtpManage;
  }

  @Post('otp/disable')
  async otpDisable(@Body() body: unknown, @Req() request: Request): Promise<StaffOtpStatus> {
    const user = requireStaff(request);
    const parsed = await parseDto(StaffOtpDisableDto, body);
    const status = await this.otp.disable(
      user.id,
      parsed.password,
      parsed.code,
      actorFrom(request),
      request.session.pendingStaffOtpManage,
    );
    delete request.session.pendingStaffOtpManage;
    return status;
  }

  @Public()
  @Post('password-reset')
  @HttpCode(200)
  async requestReset(@Body() body: unknown, @Req() request: Request): Promise<{ message: string }> {
    const parsed = await parseDto(ResetRequestDto, body);
    const forwarded = request.get('x-forwarded-proto')?.split(',')[0]?.trim();
    await this.users.requestReset(
      parsed.email,
      mailPageBase({
        publicUrl: this.config.app.publicUrl,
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

function requireStaff(request: Request): AuthUser {
  const user = request.session.user;
  if (!user) throw new UnauthorizedException();
  return user;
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

function clientIp(request: Request): string {
  return request.ip || request.socket.remoteAddress || 'unknown';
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
