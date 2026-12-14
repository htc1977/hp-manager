import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ADMINISTRATOR_ROLE, type AuthUser } from '@onex/shared';
import type { Request } from 'express';

export function requireAdministrator(request: Request): AuthUser {
  const user = request.session.user;
  if (!user) throw new UnauthorizedException();
  if (user.role !== ADMINISTRATOR_ROLE) {
    throw new ForbiddenException('Diese Aktion ist der Rolle Administrator vorbehalten.');
  }
  return user;
}
