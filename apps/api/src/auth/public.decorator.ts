import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'hp:public';

/** Hebt den Session-Guard für diese Route auf. Health, Login und Logout. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
