import { BadRequestException } from '@nestjs/common';
import type { ValidationError } from 'class-validator';

export function validationException(errors: ValidationError[]): BadRequestException {
  return new BadRequestException(flattenValidationErrors(errors));
}

function flattenValidationErrors(errors: ValidationError[]): string[] {
  const messages: string[] = [];
  for (const error of errors) {
    if (error.constraints) {
      for (const message of Object.values(error.constraints)) {
        messages.push(message);
      }
    }
    if (error.children && error.children.length > 0) {
      messages.push(...flattenValidationErrors(error.children));
    }
  }
  return messages;
}
