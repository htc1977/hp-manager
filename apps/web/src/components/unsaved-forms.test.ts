import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, it } from 'node:test';
import type { AnamnesisField } from '@hp/shared';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { AnamnesisFieldInputs, AnamnesisForm } from '../anamnesis/AnamnesisForm';
import { TemplateForm } from '../anamnesis/TemplateForm';
import { comparableAnswers } from '../anamnesis/view';
import { AuthProvider } from '../auth/auth-context';
import { ModalProvider } from '../layout/Modal';
import { PatientConsents } from '../privacy/PatientConsents';
import { PasswordForm } from '../users/PasswordForm';
import { UserForm } from '../users/UserForm';
import { ConfirmProvider } from './confirm-dialog';
import { DISCARD_CONFIRM, UnsavedChangesProvider } from './unsaved-changes';
import { UnsavedGuard, hasChanged, snapshot } from './unsaved-guard';

const root = new URL('../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
const noop = () => undefined;
const save = async () => undefined;

function render(node: ReactElement, guarded = true) {
  const inner = createElement(
    AuthProvider,
    null,
    createElement(
      ConfirmProvider,
      null,
      guarded ? createElement(UnsavedChangesProvider, null, node) : node,
    ),
  );
  const router = createMemoryRouter([{ path: '*', element: inner }]);
  return renderToStaticMarkup(createElement(RouterProvider, { router }));
}

const fields: AnamnesisField[] = [
  { key: 'f1', label: 'Beschwerden', type: 'text', required: false, options: [] },
  { key: 'f2', label: 'Allergien', type: 'multiselect', required: false, options: ['A', 'B'] },
];

describe('Rückfrage', () => {
  it('bietet „Hier bleiben“ und „Verwerfen“ an', () => {
    assert.equal(DISCARD_CONFIRM.title, 'Ungespeicherte Änderungen verwerfen?');
    assert.equal(DISCARD_CONFIRM.cancelLabel, 'Hier bleiben');
    assert.equal(DISCARD_CONFIRM.confirmLabel, 'Verwerfen');
  });

  it('fragt ohne Änderungen nicht nach', async () => {
    const guard = new UnsavedGuard();
    const ask = async () => assert.fail('unerwartete Rückfrage');
    assert.equal(await guard.leave(ask), true);
    guard.mark('other', true);
    assert.equal(await guard.leave(ask, 'form'), true);
  });

  it('erhält die Eingaben bei „Hier bleiben“', async () => {
    const guard = new UnsavedGuard();
    let resets = 0;
    guard.mark('form', true, () => (resets += 1));
    assert.equal(await guard.leave(async () => false), false);
    assert.equal(await guard.leave(async () => false, 'form'), false);
    assert.equal(resets, 0);
    assert.equal(guard.hasChanges, true);
  });

  it('verwirft beim Abbrechen nur das eigene Formular', async () => {
    const guard = new UnsavedGuard();
    const reset: string[] = [];
    guard.mark('create', true, () => reset.push('create'));
    guard.mark('upload', true, () => reset.push('upload'));
    assert.equal(await guard.leave(async () => true, 'create'), true);
    assert.deepEqual(reset, ['create']);
    assert.equal(guard.hasChanges, true);
    assert.equal(await guard.leave(async () => true), true);
    assert.deepEqual(reset, ['create', 'upload']);
    assert.equal(guard.hasChanges, false);
  });
});

describe('Geschützte Formulare', () => {
  const forms: Array<[string, ReactElement]> = [
    ['Anamnese-Vorlage anlegen', createElement(TemplateForm, { onSubmit: save, onCancel: noop })],
    [
      'Anamnese-Vorlage bearbeiten',
      createElement(TemplateForm, { initial: { name: 'Bogen', fields }, onSubmit: save }),
    ],
    [
      'Anamnese anlegen',
      createElement(AnamnesisForm, {
        templates: [{ id: 1, name: 'Bogen', fields }],
        onSubmit: save,
        onCancel: noop,
      }),
    ],
    [
      'Anamnese bearbeiten',
      createElement(AnamnesisForm, {
        locked: { templateName: 'Bogen', fields },
        initial: { date: '2026-12-01', templateId: 1, answers: { f1: 'Text' } },
        onSubmit: save,
        onCancel: noop,
      }),
    ],
    ['Einwilligung', createElement(PatientConsents, { patientId: 1, locked: false })],
    ['Benutzer', createElement(UserForm, { onSaved: noop, onCancel: noop })],
    ['Passwort', createElement(PasswordForm, { onSaved: noop, onCancel: noop })],
    ['Dialog', createElement(ModalProvider, null)],
  ];

  for (const [name, form] of forms) {
    it(`${name} ist an den Schutz angebunden`, () => {
      assert.throws(() => render(form, false), /UnsavedChangesProvider fehlt/);
      const html = render(form);
      if (html.includes('>Speichern<')) assert.match(html, /disabled="">Speichern</);
    });
  }

  it('meldet alle Eingaben an und fragt beim Abbrechen nach', () => {
    const expected: Array<[string, RegExp]> = [
      ['anamnesis/TemplateForm.tsx', /useFormGuard\(\{ name, fields \}/],
      ['anamnesis/AnamnesisForm.tsx', /useFormGuard\(\s*\{ templateId, date, answers:/],
      ['privacy/PatientConsents.tsx', /useFormGuard\(\{ subject, version, decision \}/],
      [
        'users/UserForm.tsx',
        /useFormGuard\(\s*\{ username, displayName, email, roleId, password, passwordRepeat \}/,
      ],
      ['users/PasswordForm.tsx', /useFormGuard\(\{ currentPassword, password, passwordRepeat \}/],
    ];
    for (const [path, call] of expected) {
      assert.match(read(path), call, path);
      assert.match(read(path), /guard\.cancel\(/, path);
    }
    assert.match(read('users/UserForm.tsx'), /adoptDefaults\(\{ roleId: preset \}\)/);
    assert.match(read('patients/PatientDocuments.tsx'), /useUnsavedChanges\(title\.trim\(\)/);
  });

  it('lässt kein Formular mit „Speichern“ oder „Anlegen“ ungeschützt', () => {
    const sources = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(
      (path) => path.endsWith('.tsx') && !path.startsWith('components/'),
    );
    for (const path of sources) {
      const text = read(path);
      // Der Rahmen des Briefpapiers überlässt den Schutz den beiden Editoren.
      if (!text.includes('<FormActions') || path === 'administration/LetterheadParts.tsx') continue;
      assert.match(text, /use(FormGuard|SavedBaseline|UnsavedChanges)\(/, path);
    }
  });

  it('gibt die Weiterleitung nach dem Anlegen frei', () => {
    for (const path of ['anamnesis/TemplateFormPage.tsx', 'anamnesis/AnamnesisFormPage.tsx']) {
      assert.match(read(path), /release\(\);[^}]*navigate\(/, path);
    }
    assert.match(read('anamnesis/TemplateFormPage.tsx'), /onChanged=\{\(\) => setAuditKey/);
  });

  it('fragt vor jedem Schließen des Dialogs nach, außer nach dem Speichern', () => {
    const modal = read('layout/Modal.tsx');
    assert.match(
      modal,
      /onCancel=\{\(event\) => \{[^}]*preventDefault\(\);\s*void requestClose\(\);/,
    );
    assert.match(
      modal,
      /onKeyDown=\{[\s\S]*?'Escape'[\s\S]*?preventDefault\(\);\s*void requestClose\(\);/,
    );
    assert.match(modal, /onMouseDown=[\s\S]*?void requestClose\(\);/);
    assert.match(modal, /onClick=\{\(\) => void requestClose\(\)\}\s*aria-label="Schließen"/);
    assert.match(modal, /modal\.render\(closeModal\)/);
    const users = read('users/UserAdminPage.tsx');
    assert.equal(users.match(/onCancel=\{close\}/g)?.length, 2);
  });

  it('wertet zurückgenommene Antworten nicht als Änderung', () => {
    const empty = snapshot(comparableAnswers(fields, {}));
    assert.equal(hasChanged(comparableAnswers(fields, { f1: '', f2: [] }), empty), false);
    assert.equal(hasChanged(comparableAnswers(fields, { f1: 'x' }), empty), true);
    const saved = snapshot(comparableAnswers(fields, { f2: ['B', 'A'], f1: 'x' }));
    assert.equal(hasChanged(comparableAnswers(fields, { f1: 'x', f2: ['A', 'B'] }), saved), false);
  });

  it('lässt das sofortige Speichern im Portal unberührt', () => {
    const html = render(
      createElement(AnamnesisFieldInputs, { fields, answers: {}, onChange: noop }),
      false,
    );
    assert.match(html, /<textarea/);
    const portal = read('portal/PortalAnamnesisPage.tsx');
    assert.doesNotMatch(portal, /unsaved-changes|<AnamnesisForm\b/);
  });
});
