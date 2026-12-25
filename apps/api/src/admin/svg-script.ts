/**
 * Erkennt tatsächliches Skript in SVG: `<script>`-Elemente, `javascript:`-URLs
 * und Event-Handler-Attribute. Inkscape-Angaben wie `standalone=` oder
 * `contentScriptType=` zählen nicht dazu.
 */
export function svgContainsScript(text: string): boolean {
  if (/<script\b/i.test(text)) return true;
  if (/javascript\s*:/i.test(text)) return true;
  return /(?:^|[^A-Za-z0-9_:-])on[a-z]+\s*=/i.test(text);
}
