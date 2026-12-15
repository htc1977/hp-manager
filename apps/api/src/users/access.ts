import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { canAdminister, canErasePatients, type AuthUser } from '@hp/shared';
import type { Request } from 'express';

export function requireAdministrator(request: Request): AuthUser {
  const user = request.session.user;
  if (!user) throw new UnauthorizedException();
  if (!canAdminister(user.role)) {
    throw new ForbiddenException('Diese Aktion ist der Rolle Administrator vorbehalten.');
  }
  return user;
}

export function requirePatientErasure(request: Request): AuthUser {
  const user = request.session.user;
  if (!user) throw new UnauthorizedException();
  if (!canErasePatients(user.role)) {
    throw new ForbiddenException(
      'Diese Aktion ist dem Administrator und dem Heilpraktiker vorbehalten.',
    );
  }
  return user;
}
