import type { AppIconInfo } from '@hp/shared';

const LINKS: Array<{ name: string; rel: string; type?: string; svg?: boolean }> = [
  { name: 'favicon.ico', rel: 'icon' },
  { name: 'favicon.svg', rel: 'icon', type: 'image/svg+xml', svg: true },
  { name: 'apple-touch-icon.png', rel: 'apple-touch-icon' },
  { name: 'site.webmanifest', rel: 'manifest' },
];

/** Setzt die Tab- und App-Icons. Ohne eigenes Icon gelten die mitgelieferten Dateien. */
export function applyAppIcon(info: AppIconInfo): void {
  for (const link of LINKS) {
    if (link.svg && info.present && info.kind !== 'svg') {
      document.querySelector(`link[data-hp-icon="${link.name}"]`)?.remove();
      continue;
    }
    const element = ensureLink(link);
    if (!info.present || !info.version) {
      element.href = link.name === 'site.webmanifest' ? '/site.webmanifest' : `/${link.name}`;
      continue;
    }
    const version = encodeURIComponent(info.version);
    element.href =
      link.name === 'site.webmanifest'
        ? `/api/branding/icon-file/site.webmanifest?v=${version}`
        : `/api/branding/icon-file/${link.name}?v=${version}`;
  }
}

function ensureLink(link: { name: string; rel: string; type?: string }): HTMLLinkElement {
  const found = document.querySelector<HTMLLinkElement>(`link[data-hp-icon="${link.name}"]`);
  if (found) {
    found.rel = link.rel;
    return found;
  }
  const element = document.createElement('link');
  element.rel = link.rel;
  element.dataset.hpIcon = link.name;
  if (link.type) element.type = link.type;
  document.head.appendChild(element);
  return element;
}
