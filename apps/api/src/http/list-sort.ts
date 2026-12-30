import { BadRequestException } from '@nestjs/common';
import { parseListSort, type ListSort, type ListSortConfig } from '@hp/shared';

export function listSort<K extends string>(
  config: ListSortConfig<K>,
  sort: string | undefined,
  dir: string | undefined,
): ListSort<K> {
  const parsed =
    (sort === undefined || typeof sort === 'string') &&
    (dir === undefined || typeof dir === 'string')
      ? parseListSort(config, sort, dir)
      : null;
  if (!parsed) throw new BadRequestException('Die Sortierung ist ungültig.');
  return parsed;
}
