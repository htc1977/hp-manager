import { contrastRatio, readableTextColor, type BrandingColors } from '@hp/shared';

export const TEXT_CONTRAST = 4.5;
export const UI_CONTRAST = 3;
/** Rasterlinien im Kalender: erkennbar, aber zurückhaltend. */
export const GRID_CONTRAST = 1.6;

function channels(hex: string): number[] {
  return [1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16));
}

/** Mischt `amount` Anteile von `foreground` in `background`. */
export function mixHex(foreground: string, background: string, amount: number): string {
  const right = channels(background);
  return `#${channels(foreground)
    .map((channel, index) =>
      Math.round(channel * amount + (right[index] ?? 0) * (1 - amount))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

function weakest(color: string, surfaces: readonly string[]): number {
  return Math.min(...surfaces.map((surface) => contrastRatio(color, surface)));
}

/**
 * Verschiebt `start` in Richtung `toward`, bis der Kontrast gegen alle Flächen reicht.
 * Reicht auch `toward` nicht, geht es weiter zu Schwarz oder Weiß.
 */
export function ensureContrast(
  start: string,
  toward: string,
  surfaces: readonly string[],
  minimum: number,
): string {
  const extreme =
    weakest('#000000', surfaces) >= weakest('#ffffff', surfaces) ? '#000000' : '#ffffff';
  const legs: [string, string][] = [
    [start, toward],
    [toward, extreme],
  ];
  for (const [from, to] of legs) {
    for (let step = 0; step <= 50; step += 1) {
      const color = mixHex(to, from, step / 50);
      if (weakest(color, surfaces) >= minimum) return color;
    }
  }
  return [start, toward, extreme].reduce((best, color) =>
    weakest(color, surfaces) > weakest(best, surfaces) ? color : best,
  );
}

/** Gedämpfte Fassung von `foreground` auf `background`, die den Mindestkontrast hält. */
function softened(foreground: string, background: string, amount: number, minimum: number) {
  return ensureContrast(mixHex(foreground, background, amount), foreground, [background], minimum);
}

/** Bahn eines Schalters, bevorzugt so, dass ein heller Knopf darauf erkennbar bleibt. */
function switchTrack(start: string, toward: string, surfaces: readonly string[]): string {
  const track = ensureContrast(start, toward, [...surfaces, '#ffffff'], UI_CONTRAST);
  return weakest(track, surfaces) >= UI_CONTRAST
    ? track
    : ensureContrast(start, toward, surfaces, UI_CONTRAST);
}

function knob(track: string): string {
  return contrastRatio('#ffffff', track) >= UI_CONTRAST ? '#ffffff' : readableTextColor(track);
}

/** Flächen für Fehler und Gefahren, abgeleitet aus der Farbe für Löschaktionen. */
function dangerSurfaces(colors: BrandingColors, text: string, dangerText: string) {
  const surface = mixHex(colors.danger, colors.card, 0.1);
  const hover = mixHex(colors.danger, colors.card, 0.18);
  return {
    dangerSurface: surface,
    dangerSurfaceHover: hover,
    onDangerSurface: ensureContrast(dangerText, dangerText, [surface, hover], TEXT_CONTRAST),
    dangerSurfaceText: ensureContrast(text, text, [surface, hover], TEXT_CONTRAST),
    dangerSurfaceLine: ensureContrast(
      mixHex(dangerText, surface, 0.75),
      dangerText,
      [surface, colors.card],
      UI_CONTRAST,
    ),
  };
}

/** Kontrastfarben, abgeleitet aus den eingestellten Farben. Diese selbst bleiben unverändert. */
export function deriveContrastColors(colors: BrandingColors) {
  const surfaces = [colors.card, colors.paper];
  const onInput = readableTextColor(colors.input, colors.ink);
  const text = ensureContrast(colors.ink, colors.ink, surfaces, TEXT_CONTRAST);
  const disabled = mixHex(colors.ink, colors.card, 0.1);
  const switchOff = switchTrack(mixHex(text, colors.card, 0.4), text, surfaces);
  const switchOn = switchTrack('#2f6b4f', '#2f6b4f', surfaces);
  const weekOff = mixHex(text, mixHex(colors.line, colors.card, 0.5), 0.04);
  const weekSurfaces = [colors.card, weekOff];
  const weekLine = ensureContrast(colors.line, text, weekSurfaces, GRID_CONTRAST);
  const dangerText = ensureContrast(colors.danger, colors.danger, surfaces, TEXT_CONTRAST);
  return {
    ...dangerSurfaces(colors, text, dangerText),
    weekOff,
    weekLine,
    weekHalfLine: mixHex(weekLine, colors.card, 0.5),
    cancelledLine: ensureContrast(mixHex(text, colors.card, 0.5), text, weekSurfaces, UI_CONTRAST),
    cancelledText: softened(text, colors.card, 0.8, TEXT_CONTRAST),
    text,
    muted: ensureContrast(mixHex(colors.ink, colors.paper, 0.72), text, surfaces, TEXT_CONTRAST),
    placeholder: softened(onInput, colors.input, 0.5, TEXT_CONTRAST),
    inputLine: ensureContrast(
      mixHex(onInput, colors.line, 0.18),
      onInput,
      [colors.input, ...surfaces],
      UI_CONTRAST,
    ),
    accentText: ensureContrast(colors.accent, colors.accent, surfaces, TEXT_CONTRAST),
    dangerText,
    switchOff,
    switchOffKnob: knob(switchOff),
    switchOn,
    switchOnKnob: knob(switchOn),
    check: ensureContrast(colors.accent, colors.accent, [colors.input, colors.card], UI_CONTRAST),
    disabled,
    onDisabled: ensureContrast(mixHex(text, disabled, 0.6), text, [disabled], TEXT_CONTRAST),
  };
}
