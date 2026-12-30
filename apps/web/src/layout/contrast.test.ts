import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_BRANDING_COLORS, contrastRatio, type BrandingColors } from '@hp/shared';
import { BRANDING_CACHE_KEY, readCachedColors, writeCachedColors } from './branding-cache';
import { GRID_CONTRAST, TEXT_CONTRAST, UI_CONTRAST, deriveContrastColors } from './contrast';

const palettes: Record<string, BrandingColors> = {
  Standard: DEFAULT_BRANDING_COLORS,
  Dunkel: {
    ...DEFAULT_BRANDING_COLORS,
    paper: '#121417',
    card: '#1d2127',
    ink: '#e8eaed',
    line: '#2a2f36',
    input: '#15181c',
  },
  Blass: {
    ...DEFAULT_BRANDING_COLORS,
    paper: '#ffffff',
    card: '#f4f7fb',
    ink: '#9aa0a6',
    accent: '#f5d76e',
    danger: '#ffb3b3',
    line: '#ffffff',
  },
  Mittelgrau: { ...DEFAULT_BRANDING_COLORS, paper: '#777777', card: '#777777', input: '#808080' },
};

describe('Abgeleitete Kontrastfarben', () => {
  for (const [name, colors] of Object.entries(palettes)) {
    it(`halten die Mindestwerte: ${name}`, () => {
      const before = { ...colors };
      const derived = deriveContrastColors(colors);
      assert.deepEqual(colors, before);
      const atLeast = (color: string, surface: string, minimum: number) =>
        assert.ok(contrastRatio(color, surface) >= minimum, `${color} auf ${surface}`);
      atLeast(derived.placeholder, colors.input, TEXT_CONTRAST);
      atLeast(derived.inputLine, colors.input, UI_CONTRAST);
      atLeast(derived.onDisabled, derived.disabled, TEXT_CONTRAST);
      atLeast(derived.switchOffKnob, derived.switchOff, UI_CONTRAST);
      for (const surface of [colors.paper, colors.card]) {
        for (const text of [derived.text, derived.muted, derived.accentText, derived.dangerText]) {
          atLeast(text, surface, TEXT_CONTRAST);
        }
        atLeast(derived.switchOff, surface, UI_CONTRAST);
        atLeast(derived.switchOn, surface, UI_CONTRAST);
      }
    });
  }

  for (const [name, colors] of Object.entries(palettes)) {
    it(`halten Kalenderraster und abgesagte Termine erkennbar: ${name}`, () => {
      const derived = deriveContrastColors(colors);
      assert.ok(contrastRatio(derived.cancelledText, colors.card) >= TEXT_CONTRAST);
      for (const surface of [colors.card, derived.weekOff]) {
        assert.ok(contrastRatio(derived.weekLine, surface) >= GRID_CONTRAST, surface);
        assert.ok(contrastRatio(derived.cancelledLine, surface) >= UI_CONTRAST, surface);
      }
    });
  }

  for (const [name, colors] of Object.entries(palettes)) {
    it(`halten Fehler- und Gefahrenflächen lesbar: ${name}`, () => {
      const derived = deriveContrastColors(colors);
      for (const surface of [derived.dangerSurface, derived.dangerSurfaceHover]) {
        assert.ok(contrastRatio(derived.onDangerSurface, surface) >= TEXT_CONTRAST, surface);
        assert.ok(contrastRatio(derived.dangerSurfaceText, surface) >= TEXT_CONTRAST, surface);
      }
      for (const surface of [derived.dangerSurface, colors.card]) {
        assert.ok(contrastRatio(derived.dangerSurfaceLine, surface) >= UI_CONTRAST, surface);
      }
    });
  }

  it('leiten Gefahrenflächen aus der Farbe für Löschaktionen ab', () => {
    const standard = deriveContrastColors(DEFAULT_BRANDING_COLORS);
    const blue = deriveContrastColors({ ...DEFAULT_BRANDING_COLORS, danger: '#1d4e89' });
    assert.equal(blue.onDangerSurface, '#1d4e89');
    assert.notEqual(blue.dangerSurface, standard.dangerSurface);
    assert.notEqual(blue.dangerSurfaceHover, standard.dangerSurfaceHover);
    assert.notEqual(blue.dangerSurfaceLine, standard.dangerSurfaceLine);
  });

  it('behalten ausreichend kontrastreiche Farben bei', () => {
    const derived = deriveContrastColors(DEFAULT_BRANDING_COLORS);
    assert.equal(derived.accentText, DEFAULT_BRANDING_COLORS.accent);
    assert.equal(derived.dangerText, DEFAULT_BRANDING_COLORS.danger);
  });
});

describe('Gemerkte Farben', () => {
  const memory = () => {
    const values = new Map<string, string>();
    return {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
    };
  };

  it('liefert die zuletzt gespeicherten Farben', () => {
    const store = memory();
    assert.equal(
      readCachedColors(() => store),
      null,
    );
    writeCachedColors(() => store, palettes.Dunkel!);
    writeCachedColors(() => store, palettes.Blass!);
    assert.deepEqual(
      readCachedColors(() => store),
      palettes.Blass,
    );
  });

  it('übersteht ungültige Werte und fehlenden Speicher', () => {
    const store = memory();
    store.setItem(BRANDING_CACHE_KEY, '{kaputt');
    assert.equal(
      readCachedColors(() => store),
      null,
    );
    store.setItem(BRANDING_CACHE_KEY, JSON.stringify({ paper: 'red;x', card: '#000000' }));
    assert.deepEqual(
      readCachedColors(() => store),
      {
        ...DEFAULT_BRANDING_COLORS,
        card: '#000000',
      },
    );
    const blocked = () => {
      throw new Error('gesperrt');
    };
    assert.equal(readCachedColors(blocked), null);
    writeCachedColors(blocked, DEFAULT_BRANDING_COLORS);
  });
});
