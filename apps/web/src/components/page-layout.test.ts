import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, it } from 'node:test';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { patientOrigin, recordTrail } from '../patients/record-trail';
import { DocumentRows } from '../patients/DocumentRows';
import { CREATE_LABELS } from './labels';
import { ConfirmProvider } from './confirm-dialog';
import { originState, readOrigin } from './origin';
import {
  AuditPanel,
  ChoiceGroup,
  CreateAction,
  FormActions,
  ListTable,
  OpenAction,
  PageHead,
  Panel,
  RecordPanel,
  RowActions,
} from './page-layout';

const render = (node: ReactElement) =>
  renderToStaticMarkup(
    createElement(MemoryRouter, null, createElement(ConfirmProvider, null, node)),
  );
const noop = () => undefined;

describe('Gemeinsame Bausteine', () => {
  it('baut den Seitenkopf mit Zurück-Pfeil und Pfad', () => {
    const html = render(
      createElement(PageHead, {
        title: 'Titel',
        back: '/patienten',
        crumbs: [
          { label: 'Patienten', to: '/patienten' },
          { label: 'Max', to: '/patienten/1?tab=termine' },
        ],
      }),
    );
    assert.match(html, /^<header class="page-head">/);
    assert.match(html, /aria-label="Zurück"/);
    assert.match(html, /<\/a><\/span><span> \/ <a href="\/patienten\/1\?tab=termine"/);
  });

  it('setzt Überschrift und Anlegen in den Kopf des Bereichs', () => {
    const html = render(
      createElement(Panel, {
        title: 'Termine',
        actions: createElement(CreateAction, { kind: 'appointment', to: '/termine/neu' }),
      }),
    );
    assert.match(
      html,
      /<section class="panel stack"><div class="panel-head"><h2>Termine<\/h2><div class="head-actions"><a class="button" href="\/termine\/neu"[^>]*>Termin anlegen</,
    );
    assert.match(render(createElement(Panel, { title: 'Leer' })), /<section[^>]*><h2>Leer<\/h2>/);
  });

  it('benennt Anlegen einheitlich', () => {
    const exceptions = [
      'Rechnung erstellen',
      'Dokument erstellen',
      'Rezept erstellen',
      'Einwilligung erfassen',
    ];
    for (const label of Object.values(CREATE_LABELS)) {
      assert.ok(label.endsWith(' anlegen') || exceptions.includes(label), label);
    }
  });

  it('stellt „Abbrechen“ direkt vor das Absenden', () => {
    const create = render(
      createElement(FormActions, { mode: 'create', onCancel: noop }, createElement('i')),
    );
    assert.match(
      create,
      /<i><\/i><button[^>]*>Abbrechen<\/button><button type="submit" class="button">Anlegen</,
    );
    assert.match(render(createElement(FormActions, { mode: 'issue' })), />Ausstellen</);
  });

  it('sperrt „Speichern“ ohne Änderungen', () => {
    assert.match(
      render(createElement(FormActions, { mode: 'edit', dirty: false })),
      /disabled="">Speichern</,
    );
    assert.doesNotMatch(
      render(createElement(FormActions, { mode: 'edit', dirty: true })),
      /disabled/,
    );
  });

  it('öffnet Einträge als Leseansicht mit „Bearbeiten“ oben rechts', () => {
    const props = {
      title: 'Sitzung',
      onEdit: noop,
      form: 'FORMULAR',
      actions: createElement('button', null, 'Aktion'),
      children: 'INHALT',
    };
    assert.match(
      render(createElement(RecordPanel, props)),
      /<div class="head-actions"><button type="button" class="button ghost">Bearbeiten<\/button><\/div><\/div>INHALT<div class="form-actions"><button>Aktion</,
    );
    const editing = render(createElement(RecordPanel, { ...props, editing: true }));
    assert.match(editing, /<h2>Sitzung<\/h2>FORMULAR/);
    assert.doesNotMatch(editing, /Bearbeiten/);
    const locked = render(createElement(RecordPanel, { ...props, onEdit: null, actions: null }));
    assert.doesNotMatch(locked, /Bearbeiten|form-actions/);
    assert.match(
      render(createElement(AuditPanel, { empty: true, children: null })),
      /<h2>Änderungen<\/h2><p class="muted">Noch keine Änderungen./,
    );
  });

  it('gibt Listen eine Aktionsspalte und die Kartenansicht', () => {
    const html = render(
      createElement(
        ListTable,
        { columns: ['Name'], children: null },
        createElement(
          'tr',
          null,
          createElement(RowActions, null, createElement(OpenAction, { name: 'Max', to: '/x' })),
        ),
      ),
    );
    assert.match(html, /<table class="data cards list">/);
    assert.match(html, /<th class="actions">Aktionen<\/th><\/tr>/);
    assert.match(
      html,
      /<div class="row-actions"><a class="icon-action" aria-label="Max öffnen" title="Max öffnen"/,
    );
  });

  it('zeigt Dokumente als Tabelle ohne Eingabefeld in der Zeile', () => {
    const html = render(
      createElement(DocumentRows, {
        patientId: 3,
        items: [
          {
            id: 9,
            title: 'Befund',
            fileName: 'befund.pdf',
            mimeType: 'application/pdf',
            released: false,
            createdAt: '2026-12-01T10:00:00.000Z',
            origin: 'upload',
            kind: null,
            templateName: null,
          },
        ],
        onReleased: noop,
        onRemoved: noop,
        onError: noop,
      }),
    );
    assert.match(html, /<a class="row-link" href="\/patienten\/3\/dokumente\/9"[^>]*>Befund</);
    for (const column of ['Titel', 'Art', 'Datum', 'Vorlage', 'Im Portal']) {
      assert.match(html, new RegExp(`<th>${column}</th>`));
    }
    assert.match(html, /role="switch"/);
    assert.match(html, /Nicht freigegeben/);
    assert.match(html, /aria-label="Befund herunterladen"/);
    assert.match(html, /aria-label="Befund löschen"/);
    assert.doesNotMatch(html, /<input/);
  });

  it('markiert die gewählte Option einer Auswahlgruppe', () => {
    const options = [
      { key: 'a', label: 'A' },
      { key: 'b', label: 'B' },
    ];
    const props = { label: 'Art', options, value: 'b', onChange: noop };
    assert.match(render(createElement(ChoiceGroup, props)), /aria-pressed="true">B</);
    assert.match(
      render(createElement(ChoiceGroup, { ...props, tabs: true })),
      /role="tab" aria-selected="true">B</,
    );
  });
});

describe('Rückweg einer Seite', () => {
  const list = { label: 'Termine', to: '/termine' };
  const base = { patientId: 7, patientName: 'Max', tab: 'termine' as const };

  it('führt in den Tab, aus dem die Seite geöffnet wurde', () => {
    const origin = readOrigin(originState(patientOrigin(7, 'uebersicht'), { syncWarning: null }));
    const trail = recordTrail({ ...base, origin, list });
    assert.deepEqual(trail.crumbs, [
      { label: 'Patienten', to: '/patienten' },
      { label: 'Max', to: '/patienten/7?tab=uebersicht' },
    ]);
    assert.equal(trail.back, '/patienten/7?tab=uebersicht');
    assert.deepEqual(trail.origin, patientOrigin(7, 'uebersicht'));
  });

  it('folgt beim Laden dem mitgegebenen Ursprung', () => {
    const pending = { ...base, patientId: null, patientName: null, list, loading: true };
    const trail = recordTrail({ ...pending, origin: patientOrigin(7, 'uebersicht') });
    assert.deepEqual(trail.crumbs, [{ label: 'Patienten', to: '/patienten' }]);
    assert.equal(trail.back, '/patienten/7?tab=uebersicht');
    const legacy = recordTrail({
      ...pending,
      origin: { kind: 'patient', patientId: 7, tab: 'stammdaten' },
    });
    assert.equal(legacy.back, '/patienten/7?tab=uebersicht');
    assert.deepEqual(recordTrail({ ...pending, origin: null }).crumbs, [list]);
  });

  it('behält den Rückweg zur Gesamtliste', () => {
    const trail = recordTrail({ ...base, origin: null, list });
    assert.deepEqual(trail.crumbs, [list]);
    assert.equal(trail.origin, null);
    assert.equal(trail.patientPath, '/patienten/7?tab=termine');
    const sessions = { kind: 'list' as const, path: '/sitzungen?billing=all', label: 'Sitzungen' };
    assert.equal(recordTrail({ ...base, origin: sessions }).back, sessions.path);
  });

  it('nimmt ohne passenden Ursprung den Tab des Eintrags', () => {
    assert.equal(recordTrail({ ...base, origin: null }).back, '/patienten/7?tab=termine');
    const other = recordTrail({ ...base, origin: patientOrigin(8, 'uebersicht'), list });
    assert.equal(other.back, '/termine');
    assert.equal(readOrigin({ origin: { kind: 'list', path: '//example.org', label: 'x' } }), null);
  });
});

describe('Einheitliche Verwendung', () => {
  const root = new URL('../', import.meta.url);
  const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
  const sources = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((path) => path.endsWith('.tsx') && !path.startsWith('components/'))
    .map((path) => ({ path, text: read(path) }));

  it('baut Tabs und Listen der Administration mit den gemeinsamen Bausteinen', () => {
    for (const path of [
      'appointments/PatientAppointments.tsx',
      'sessions/PatientSessions.tsx',
      'invoices/PatientInvoices.tsx',
      'anamnesis/PatientAnamneses.tsx',
      'therapy/PatientTherapyPlans.tsx',
      'privacy/PatientConsents.tsx',
      'templates/TemplateListPage.tsx',
      'templates/MailTemplateList.tsx',
      'anamnesis/TemplateListPage.tsx',
      'users/UserAdminPage.tsx',
      'patients/PatientListPage.tsx',
      'sessions/SessionListPage.tsx',
      'invoices/InvoiceListPage.tsx',
    ]) {
      const text = read(path);
      assert.match(text, /<Panel\b/, path);
      assert.match(text, /<ListTable\b/, path);
      assert.match(text, /<RowActions>/, path);
      assert.doesNotMatch(text, /<table/, path);
    }
  });

  it('gibt jeder Anlegeseite „Abbrechen“ und jeder Detailseite die Leseansicht', () => {
    for (const path of [
      'patients/PatientFormPage.tsx',
      'sessions/SessionFormPage.tsx',
      'therapy/TherapyFormPage.tsx',
      'anamnesis/AnamnesisFormPage.tsx',
      'appointments/AppointmentFormPage.tsx',
      'invoices/InvoiceFormPage.tsx',
      'templates/TemplateFormPage.tsx',
      'anamnesis/TemplateFormPage.tsx',
    ]) {
      assert.match(read(path), /onCancel=\{cancel\}/, path);
    }
    for (const path of [
      'sessions/SessionDetailPage.tsx',
      'therapy/TherapyDetailPage.tsx',
      'anamnesis/AnamnesisDetailPage.tsx',
      'appointments/AppointmentDetailPage.tsx',
      'patients/DocumentViewPage.tsx',
    ]) {
      assert.match(read(path), /<RecordPanel\b/, path);
      assert.match(read(path), /crumbs=\{trail\.crumbs\}/, path);
    }
  });

  it('verwendet keine eigenen Beschriftungen für Speichern, Bearbeiten und Zurück', () => {
    for (const { path, text } of sources) {
      assert.doesNotMatch(text, /'Speichern'|>\s*(\S+ )?[sS]peichern\s*</, path);
      assert.doesNotMatch(text, />\s*Bearbeiten\s*</, path);
      assert.doesNotMatch(text, /back-button|submitLabel=/, path);
    }
  });
});
