import { SetMetadata } from '@nestjs/common';

export const IS_PORTAL = 'hp:portal';

/** Die Route verlangt eine Patienten-Sitzung, keine Mitarbeiter-Sitzung. */
export const Portal = () => SetMetadata(IS_PORTAL, true);
