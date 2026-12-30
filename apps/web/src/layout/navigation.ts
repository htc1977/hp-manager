import { CREATE_LABELS } from '../components/labels';
import { matchRoutes } from 'react-router';

/** Feste Seitennamen. Sie enthalten bewusst keine Daten aus Patientenakten. */
export const PAGE_TITLES: Record<string, string> = {
  '/rechnung/:token': 'Rechnung herunterladen',
  '/portal/anmelden': 'Anmeldung im Patientenportal',
  '/portal/einladung': 'E-Mail bestätigen',
  '/portal/einladung/*': 'E-Mail bestätigen',
  '/portal/impressum': 'Impressum',
  '/portal/datenschutz': 'Datenschutz im Patientenportal',
  '/portal': 'Patientenportal',
  '/portal/dokumente/:id': 'Dokument im Patientenportal',
  '/portal/anamnesen/:id': 'Anamnese im Patientenportal',
  '/portal/*': 'Ungültiger Link',
  '/login': 'Anmeldung',
  '/passwort-vergessen': 'Passwort vergessen',
  '/passwort-zuruecksetzen': 'Neues Passwort',
  '/': 'Übersicht',
  '/profil': 'Profil',
  '/patienten': 'Patienten',
  '/patienten/neu': CREATE_LABELS.patient,
  '/patienten/:id': 'Patientenakte',
  '/patienten/:id/sitzungen/neu': CREATE_LABELS.session,
  '/patienten/:id/sitzungen/:sessionId': 'Sitzung',
  '/patienten/:id/anamnesen/neu': CREATE_LABELS.anamnesis,
  '/patienten/:id/anamnesen/:anamnesisId': 'Anamnese',
  '/patienten/:id/therapieplaene/neu': CREATE_LABELS.therapy,
  '/patienten/:id/therapieplaene/:planId': 'Therapieplan',
  '/patienten/:id/dokumente/:documentId': 'Dokument',
  '/sitzungen': 'Sitzungen',
  '/termine': 'Termine',
  '/termine/neu': CREATE_LABELS.appointment,
  '/termine/:id': 'Termin',
  '/aufgaben': 'Kalenderkonflikte',
  '/datenschutz': 'Datenschutz',
  '/rechnungen': 'Rechnungen',
  '/rechnungen/neu': CREATE_LABELS.invoice,
  '/rechnungen/:id': 'Rechnung',
  '/administration/datenschutz': 'Datenschutz',
  '/administration/rechnungslayout': 'Briefpapier',
  '/administration/erscheinungsbild': 'Erscheinungsbild',
  '/administration/benutzer': 'Benutzer',
  '/administration/vorlagen': 'Vorlagen',
  '/administration/vorlagen/neu': CREATE_LABELS.template,
  '/administration/vorlagen/e-mail/:kind': 'E-Mail-Vorlage bearbeiten',
  '/administration/vorlagen/:templateId': 'Vorlage bearbeiten',
  '/administration/anamnese-vorlagen': 'Anamnese-Vorlagen',
  '/administration/anamnese-vorlagen/neu': CREATE_LABELS.template,
  '/administration/anamnese-vorlagen/:templateId': 'Anamnese-Vorlage bearbeiten',
  '/administration/praxis': 'Praxisdaten',
  '/administration/smtp': 'SMTP-Versand',
  '/administration/kalender': 'Kalender (CalDAV)',
  '/administration/termine': 'Termineinstellungen',
  '/administration/rechnung': 'Rechnungseinstellungen',
  '/administration/briefpapier': 'Briefpapier',
  '/administration/briefpapier/schriften': 'Schriften',
  '/administration/versand-debug': 'Versand-Debugmodus',
};

export const NOT_FOUND_TITLE = 'Seite nicht gefunden';

const routes = Object.entries(PAGE_TITLES).map(([path, title]) => ({ path, title }));

export function pageTitle(pathname: string): string {
  return matchRoutes(routes, pathname)?.[0]?.route.title ?? NOT_FOUND_TITLE;
}

export function documentTitle(pathname: string, appTitle: string): string {
  return `${pageTitle(pathname)} – ${appTitle}`;
}

export function isAdminPath(pathname: string): boolean {
  const lower = pathname.toLowerCase();
  return lower === '/administration' || lower.startsWith('/administration/');
}

/** Von Hand umgeschalteter Zustand. Er gilt nur auf der Seite, auf der umgeschaltet wurde. */
export type AdminNavChoice = { pathname: string; open: boolean } | null;

export function adminNavOpen(pathname: string, choice: AdminNavChoice): boolean {
  return choice?.pathname === pathname ? choice.open : isAdminPath(pathname);
}

/** Unterhalb von 1024 px wird die Sidebar zum einklappbaren Menü. */
export const DRAWER_QUERY = '(width < 1024px)';

/**
 * Setzt den Fokus nach dem Schließen des Menüs: nach einer Auswahl in den Inhalt,
 * sonst zurück auf den Menü-Button. Eine offene Rückfrage behält ihren Fokus.
 */
export function restoreDrawerFocus(
  navigated: boolean,
  targets: { trigger: HTMLElement | null; content: HTMLElement | null; asking?: boolean },
): void {
  if (targets.asking) return;
  if (navigated) targets.content?.focus({ preventScroll: true });
  else targets.trigger?.focus();
}
