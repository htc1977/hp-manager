import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  NOT_FOUND_TITLE,
  PAGE_TITLES,
  adminNavOpen,
  documentTitle,
  pageTitle,
  restoreDrawerFocus,
} from './navigation';

describe('Seitentitel', () => {
  it('verbindet Seitenname und Anwendungsname', () => {
    assert.equal(documentTitle('/patienten', 'Lindenpraxis'), 'Patienten – Lindenpraxis');
    assert.equal(
      documentTitle('/gibt-es-nicht', 'Lindenpraxis'),
      'Seite nicht gefunden – Lindenpraxis',
    );
  });

  it('kennt jede Route der Anwendung', () => {
    const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
    const paths = [...app.matchAll(/path="([^"]+)"/g)].map((match) => match[1]!);
    assert.ok(paths.length > 40);
    for (const path of paths) {
      if (path === '*') continue;
      const full = path.startsWith('/') ? path : `/portal/${path}`;
      assert.ok(PAGE_TITLES[full], `Titel für ${full} fehlt`);
    }
  });

  it('unterscheidet Anlage und Detail', () => {
    assert.equal(pageTitle('/patienten/neu'), 'Patient anlegen');
    assert.equal(pageTitle('/patienten/7'), 'Patientenakte');
    assert.equal(pageTitle('/patienten/7/sitzungen/neu'), 'Sitzung anlegen');
    assert.equal(pageTitle('/rechnungen/3'), 'Rechnung');
    assert.equal(pageTitle('/portal/xyz'), 'Ungültiger Link');
    assert.equal(pageTitle('/patienten/7/xyz'), NOT_FOUND_TITLE);
  });

  it('nennt /aufgaben Kalenderkonflikte', () => {
    assert.equal(pageTitle('/aufgaben'), 'Kalenderkonflikte');
  });

  it('benennt Administration und Hauptnavigation verschieden', () => {
    assert.notEqual(pageTitle('/administration/termine'), pageTitle('/termine'));
    assert.equal(pageTitle('/administration/rechnung'), 'Rechnungseinstellungen');
  });
});

describe('Administration in der Navigation', () => {
  it('ist nur auf Administrationsseiten aufgeklappt', () => {
    assert.equal(adminNavOpen('/patienten', null), false);
    assert.equal(adminNavOpen('/administration/smtp', null), true);
  });

  it('folgt nach einem Seitenwechsel wieder der Seite', () => {
    assert.equal(adminNavOpen('/', { pathname: '/', open: true }), true);
    assert.equal(adminNavOpen('/termine', { pathname: '/', open: true }), false);
    const closed = { pathname: '/administration/smtp', open: false };
    assert.equal(adminNavOpen('/administration/smtp', closed), false);
    assert.equal(adminNavOpen('/administration/praxis', closed), true);
  });
});

describe('Fokus nach dem Schließen des Menüs', () => {
  function run(navigated: boolean, asking = false) {
    const calls: string[] = [];
    const target = (name: string) => ({ focus: () => calls.push(name) }) as unknown as HTMLElement;
    restoreDrawerFocus(navigated, { trigger: target('menu'), content: target('content'), asking });
    return calls;
  }

  it('kehrt nach Escape oder „Schließen“ zu „Menü öffnen“ zurück', () => {
    assert.deepEqual(run(false), ['menu']);
  });

  it('geht nach einer Auswahl in den Inhalt', () => {
    assert.deepEqual(run(true), ['content']);
  });

  it('lässt eine offene Rückfrage unberührt', () => {
    assert.deepEqual(run(true, true), []);
  });

  it('ist im Menü angebunden', () => {
    const shell = readFileSync(new URL('./shell.tsx', import.meta.url), 'utf8');
    assert.match(shell, /ref=\{menuButton\}[^>]*aria-label="Menü öffnen"/);
    assert.match(shell, /onCloseAutoFocus=\{onMenuClosed\}/);
    assert.match(shell, /onNavigate=\{leaveMenu\}/);
  });
});
