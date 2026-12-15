import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { IS_PORTAL } from '../portal/portal.decorator';
import { IS_PUBLIC } from './public.decorator';

@Injectable()
export class SessionAuthGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }
    if (context.getType() !== 'http') {
      throw new UnauthorizedException();
    }
    const request = context.switchToHttp().getRequest<Request>();
    const portalRoute = this.reflector.getAllAndOverride<boolean>(IS_PORTAL, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (portalRoute) {
      if (request.session?.portal) return true;
      throw new UnauthorizedException();
    }
    if (request.session?.user) {
      return true;
    }
    throw new UnauthorizedException();
  }
}
