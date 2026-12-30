import { useEffect, useState, type FormEvent } from 'react';
import {
  APP_TITLE_MAX,
  DEFAULT_APP_TITLE,
  DEFAULT_BRANDING_COLORS,
  contrastRatio,
  readableTextColor,
  type AppIconInfo,
  type BrandingColors,
  type BrandingSettings,
} from '@hp/shared';
import { AppWindow, ImageIcon } from 'lucide-react';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { useSavedBaseline } from '../components/unsaved-changes';
import { DropZone } from '../components/drop-zone';
import { DangerAction } from '../components/danger-action';
import { applyAppIcon } from '../layout/app-icon';
import { applySavedBrandingColors, logoSrc, useBranding } from '../layout/branding';
import { FieldLabel, ValidatedForm } from '../components/validated-form';

const COLOR_FIELDS: Array<{ key: keyof BrandingColors; label: string }> = [
  { key: 'paper', label: 'Hintergrund' },
  { key: 'card', label: 'Flächen' },
  { key: 'ink', label: 'Text' },
  { key: 'accent', label: 'Buttons und Akzent' },
  { key: 'line', label: 'Linien' },
  { key: 'danger', label: 'Löschaktionen' },
  { key: 'input', label: 'Eingabefelder' },
  { key: 'secondary', label: 'Sekundäre Buttons' },
  { key: 'chartRevenue', label: 'Statistik Umsatz' },
  { key: 'chartUtil', label: 'Statistik Auslastung' },
  { key: 'chartTreatment', label: 'Statistik Behandlungen' },
  { key: 'weekEvent', label: 'Praxistermin' },
  { key: 'weekExternal', label: 'Externer Kalender' },
];

export function BrandingPage() {
  const branding = useBranding();
  const [appTitle, setAppTitle] = useState(DEFAULT_APP_TITLE);
  const [logoPresent, setLogoPresent] = useState(false);
  const [logoVersion, setLogoVersion] = useState<string | null>(null);
  const [iconPresent, setIconPresent] = useState(false);
  const [iconVersion, setIconVersion] = useState<string | null>(null);
  const [iconFromLogo, setIconFromLogo] = useState(false);
  const [colors, setColors] = useState<BrandingColors>({ ...DEFAULT_BRANDING_COLORS });
  const markSaved = useSavedBaseline({ appTitle, colors });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api<BrandingSettings>('/api/admin/branding', { signal: controller.signal })
      .then((row) => apply(row))
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError ? caught.message : 'Die Einstellungen sind nicht erreichbar.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  function apply(row: BrandingSettings) {
    setAppTitle(row.appTitle);
    setLogoPresent(row.logoPresent);
    setLogoVersion(row.logoVersion);
    setIconPresent(row.iconPresent);
    setIconVersion(row.iconVersion);
    setIconFromLogo(row.iconFromLogo);
    setColors(row.colors ?? { ...DEFAULT_BRANDING_COLORS });
    markSaved({ appTitle: row.appTitle, colors: row.colors ?? { ...DEFAULT_BRANDING_COLORS } });
    applyAppIcon(iconInfo(row));
    applySavedBrandingColors(row.colors ?? { ...DEFAULT_BRANDING_COLORS });
    branding.refresh();
  }

  async function saveColors(next: BrandingColors) {
    setSaving(true);
    setError(null);
    try {
      const saved = await api<BrandingSettings>('/api/admin/branding/colors', {
        method: 'PUT',
        body: JSON.stringify({ colors: next }),
      });
      apply(saved);
      toast.success('Farben gespeichert.');
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : 'Die Farben wurden nicht gespeichert.',
      );
    } finally {
      setSaving(false);
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (appTitle.trim() === '') {
      setError('Der Anwendungsname fehlt.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await api<BrandingSettings>('/api/admin/branding', {
        method: 'PUT',
        body: JSON.stringify({ appTitle: appTitle.trim() }),
      });
      apply(saved);
      toast.success('Anwendungsname gespeichert.');
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Der Anwendungsname konnte nicht gespeichert werden.',
      );
    } finally {
      setSaving(false);
    }
  }

  async function uploadLogo(file: File) {
    setError(null);
    const body = new FormData();
    body.set('file', file);
    try {
      const saved = await api<BrandingSettings>('/api/admin/branding/logo', {
        method: 'POST',
        body,
      });
      apply(saved);
      toast.success('Logo gespeichert.');
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : 'Das Logo konnte nicht gespeichert werden.',
      );
    }
  }

  async function uploadIcon(file: File) {
    setError(null);
    const body = new FormData();
    body.set('file', file);
    try {
      const saved = await api<BrandingSettings>('/api/admin/branding/icon', {
        method: 'POST',
        body,
      });
      apply(saved);
      toast.success('Icon gespeichert.');
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : 'Das Icon konnte nicht gespeichert werden.',
      );
    }
  }

  async function removeIcon() {
    setError(null);
    try {
      const saved = await api<BrandingSettings>('/api/admin/branding/icon', { method: 'DELETE' });
      apply(saved);
      toast.success(
        saved.iconFromLogo
          ? 'Icons wieder aus dem Logo erzeugt.'
          : 'Mitgeliefertes Zeichen wiederhergestellt.',
      );
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : 'Das Icon konnte nicht gelöscht werden.',
      );
    }
  }

  async function removeLogo() {
    setError(null);
    try {
      const saved = await api<BrandingSettings>('/api/admin/branding/logo', { method: 'DELETE' });
      apply(saved);
      toast.success('Textmarke wiederhergestellt.');
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : 'Das Logo konnte nicht gelöscht werden.',
      );
    }
  }

  const mark = logoSrc({ logoPresent, logoVersion });
  const ownIcon = iconPresent && !iconFromLogo ? iconVersion : null;

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1>Erscheinungsbild</h1>
          <p className="muted">Anwendungsname, Praxis-Logo, App-Icon und Farben.</p>
        </div>
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      {loading ? <p className="muted">Einstellungen werden geladen …</p> : null}
      <div className="sections">
        <section className="panel stack">
          <h2>Name, Logo und App-Icon</h2>
          <ValidatedForm className="inline-form" onSubmit={onSubmit}>
            <div className="form-grid flat sized">
              <label className="field-grow">
                <FieldLabel>Anwendungsname</FieldLabel>
                <input
                  value={appTitle}
                  maxLength={APP_TITLE_MAX}
                  required
                  onChange={(event) => setAppTitle(event.target.value)}
                />
              </label>
            </div>
            <div className="form-actions">
              <button type="submit" className="button" disabled={saving || loading}>
                {saving ? 'Speichert …' : 'Speichern'}
              </button>
            </div>
          </ValidatedForm>
          <DropZone
            label="Praxis-Logo"
            hint={`Für Sidebar, Login-Seite und Rechnungen${mark ? '' : ', bisher als Textmarke'}. SVG, PNG oder WebP, höchstens 1 MB. Datei hierher ziehen oder auswählen.`}
            accept=".svg,.png,.webp,image/svg+xml,image/png,image/webp"
            onFile={(file) => void uploadLogo(file)}
            row={{
              preview: mark ? (
                <img src={mark} alt="Aktuelles Praxis-Logo" />
              ) : (
                <ImageIcon aria-label="Kein eigenes Logo" role="img" className="size-6" />
              ),
              action: mark ? 'Ersetzen' : 'Hochladen',
              extra: mark ? (
                <DangerAction
                  kind="delete"
                  iconFor="Logo"
                  confirm={{
                    title: 'Logo löschen?',
                    description: `Das Praxis-Logo wird gelöscht und Sidebar und Anmeldung zeigen wieder die Textmarke${iconFromLogo ? '. Auch das daraus erzeugte App-Icon entfällt' : ''}.`,
                  }}
                  onConfirm={removeLogo}
                />
              ) : null,
            }}
          />
          <DropZone
            label="App-Icon"
            hint={`Für Browser-Tab, Web-App und Mobilgeräte${ownIcon ? '' : iconFromLogo ? ', bisher aus dem Logo erzeugt' : ', bisher das mitgelieferte Zeichen'}. Quadratisches SVG, PNG, JPEG oder WebP, höchstens 1 MB. Datei hierher ziehen oder auswählen.`}
            accept=".svg,.png,.jpg,.jpeg,.webp,image/svg+xml,image/png,image/jpeg,image/webp"
            onFile={(file) => void uploadIcon(file)}
            row={{
              preview: ownIcon ? (
                <img
                  src={`/api/branding/icon-file/icon-192.png?v=${encodeURIComponent(ownIcon)}`}
                  alt="Aktuelles App-Icon"
                />
              ) : (
                <AppWindow aria-label="Kein eigenes App-Icon" role="img" className="size-6" />
              ),
              action: ownIcon ? 'Ersetzen' : 'Hochladen',
              extra: ownIcon ? (
                <DangerAction
                  kind="delete"
                  iconFor="App-Icon"
                  confirm={{
                    title: 'App-Icon löschen?',
                    description: `Das eigene App-Icon wird gelöscht und ${logoPresent ? 'das App-Icon entsteht wieder aus dem Logo' : 'es gilt wieder das mitgelieferte Zeichen'}.`,
                  }}
                  onConfirm={removeIcon}
                />
              ) : null,
            }}
          />
        </section>
        <section className="panel stack">
          <h2>Farben</h2>
          <div className="form-grid flat color-grid">
            {COLOR_FIELDS.map((field) => (
              <label key={field.key}>
                {field.label}
                <input
                  type="color"
                  value={colors[field.key]}
                  onChange={(event) =>
                    setColors((current) => ({ ...current, [field.key]: event.target.value }))
                  }
                />
              </label>
            ))}
          </div>
          {contrastRatio(colors.ink, colors.paper) < 4.5 ? (
            <p className="banner note">Der Kontrast von Text auf Hintergrund ist schwach.</p>
          ) : null}
          {contrastRatio('#ffffff', colors.accent) < 3 ? (
            <p className="banner note">
              Der Kontrast heller Schrift auf der Buttonfarbe ist schwach.
            </p>
          ) : null}
          <div className="color-preview">
            <button type="button" className="button" style={{ background: colors.accent }}>
              Beispielbutton
            </button>
            <button
              type="button"
              className="button ghost"
              style={{
                background: colors.secondary,
                color: readableTextColor(colors.secondary, colors.ink),
              }}
            >
              Sekundär
            </button>
            <button
              type="button"
              className="button danger"
              style={{ background: colors.danger, color: readableTextColor(colors.danger) }}
            >
              Löschen
            </button>
            <article className="panel" style={{ background: colors.card, color: colors.ink }}>
              Beispielkarte
              <input
                className="color-preview-input"
                aria-label="Beispielfeld"
                readOnly
                value="Eingabefeld"
                style={{
                  background: colors.input,
                  color: readableTextColor(colors.input, colors.ink),
                }}
              />
            </article>
            <span
              className="treatment-bar"
              style={{ width: '8rem', background: colors.chartTreatment }}
            />
          </div>
          <div className="form-actions">
            <DangerAction
              label="Auf Standard zurücksetzen"
              disabled={saving || loading}
              confirm={{
                title: 'Farben auf Standard zurücksetzen?',
                description:
                  'Alle eingestellten Farben der Oberfläche werden sofort durch die Standardfarben ersetzt.',
                confirmLabel: 'Zurücksetzen',
              }}
              onConfirm={() => saveColors({ ...DEFAULT_BRANDING_COLORS })}
            />
            <button
              type="button"
              className="button"
              disabled={saving || loading}
              onClick={() => void saveColors(colors)}
            >
              Farben speichern
            </button>
          </div>
        </section>
      </div>
    </section>
  );
}

function iconInfo(row: BrandingSettings): AppIconInfo {
  return { present: row.iconPresent, version: row.iconVersion, kind: row.iconKind };
}
