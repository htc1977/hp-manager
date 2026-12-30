import { useLocation } from 'react-router';
import { originState, readOrigin, type NavOrigin } from '../components/origin';
import type { Crumb } from '../components/page-layout';
import { PATIENT_TABS, patientTabPath, type PatientTab } from './tabs';

export type Trail = {
  crumbs: Crumb[];
  /** Ziel für „Abbrechen“ und Rückfall für „Zurück“. */
  back: string;
  /** Ursprung für weitere Links und die Weiterleitung nach dem Anlegen. */
  origin: NavOrigin | null;
  /** Tab des Patienten, aus dem die Seite stammt, sonst der passende Tab. */
  patientPath: string;
};

const PATIENTS: Crumb = { label: 'Patienten', to: '/patienten' };

export function patientOrigin(patientId: number, tab: PatientTab): NavOrigin {
  return { kind: 'patient', patientId, tab };
}

/**
 * Rückweg einer Detail- oder Anlegeseite. Er folgt dem Ursprung. Ohne Ursprung
 * führt er mit `list` zur Gesamtliste, sonst in den Tab des Patienten.
 */
export function recordTrail({
  origin,
  patientId,
  patientName,
  tab,
  list,
  loading = false,
}: {
  origin: NavOrigin | null;
  patientId: number | null;
  patientName?: string | null;
  tab: PatientTab;
  list?: Crumb;
  /** Solange der Eintrag lädt, gilt der mitgegebene Ursprung. */
  loading?: boolean;
}): Trail {
  if (loading && patientId === null && origin?.kind === 'patient') patientId = origin.patientId;
  const from =
    origin?.kind === 'patient' && origin.patientId === patientId
      ? PATIENT_TABS.find((item) => item.key === origin.tab)?.key
      : undefined;
  const patientPath = patientId === null ? PATIENTS.to : patientTabPath(patientId, from ?? tab);
  const target = origin?.kind === 'list' ? { label: origin.label, to: origin.path } : list;
  if (target && !from) {
    return {
      crumbs: [target],
      back: target.to,
      origin: origin?.kind === 'list' ? origin : null,
      patientPath,
    };
  }
  return {
    crumbs:
      patientId !== null && patientName
        ? [PATIENTS, { label: patientName, to: patientPath }]
        : [PATIENTS],
    back: patientPath,
    origin: patientId === null ? null : patientOrigin(patientId, from ?? tab),
    patientPath,
  };
}

export function useRecordTrail(
  options: Omit<Parameters<typeof recordTrail>[0], 'origin'>,
): Trail & { state: (extra?: Record<string, unknown>) => Record<string, unknown> | undefined } {
  const trail = recordTrail({ ...options, origin: readOrigin(useLocation().state) });
  return { ...trail, state: (extra) => originState(trail.origin, extra) };
}

export function routeId(value: string | undefined | null): number | null {
  return value && /^[1-9]\d*$/.test(value) ? Number(value) : null;
}
