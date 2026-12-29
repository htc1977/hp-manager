export type CaldavConnection = {
  calendarUrl: string;
  username: string;
  password: string;
};

export type RemoteObject = {
  href: string;
  etag: string | null;
  lastModified: Date | null;
  body: string;
};

export type RemoteWrite = {
  etag: string | null;
  lastModified: Date | null;
};

export class CaldavRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CaldavRequestError';
  }
}

export class CaldavConflictError extends Error {
  readonly remote: RemoteObject | null;

  constructor(remote: RemoteObject | null) {
    super('Der Kalendereintrag wurde zwischenzeitlich geändert.');
    this.name = 'CaldavConflictError';
    this.remote = remote;
  }
}

const PROPFIND = `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
  <d:prop>
    <d:displayname />
    <d:resourcetype />
  </d:prop>
</d:propfind>`;

export function eventHref(calendarUrl: string, uid: string): string {
  const base = new URL(calendarUrl.trim());
  const file = `${uid.replace(/[^A-Za-z0-9._-]/g, '_')}.ics`;
  const path = base.pathname.replace(/\/$/, '');
  base.pathname = `${path}/${file}`;
  return base.toString();
}

/** Vergleichsschlüssel für CalDAV-Pfade, unabhängig von Host, Kodierung und Schrägstrich. */
export function calendarHrefKey(href: string): string {
  const trimmed = href.trim();
  try {
    const url = new URL(trimmed, 'https://calendar.invalid');
    return decodeURIComponent(url.pathname).replace(/\/+$/, '').toLowerCase();
  } catch {
    return trimmed.replace(/\/+$/, '').toLowerCase();
  }
}

export class CaldavClient {
  async test(connection: CaldavConnection): Promise<{ displayName: string }> {
    const response = await this.request(connection, connection.calendarUrl, {
      method: 'PROPFIND',
      headers: { Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' },
      body: PROPFIND,
    });
    if (response.status === 401 || response.status === 403) {
      throw new CaldavRequestError('Die Anmeldung am Kalender wurde abgelehnt.');
    }
    if (response.status !== 207 && response.status !== 200) {
      throw new CaldavRequestError('Der Kalender ist nicht erreichbar.');
    }
    const text = await response.text();
    if (!/calendar/i.test(text)) {
      throw new CaldavRequestError('Die Adresse ist kein Kalender.');
    }
    const name = /<(?:[\w.-]+:)?displayname[^>]*>([^<]*)</i.exec(text)?.[1]?.trim() ?? '';
    return { displayName: decodeXml(name) || 'Kalender' };
  }

  async get(connection: CaldavConnection, href: string): Promise<RemoteObject | null> {
    const response = await this.request(connection, href, { method: 'GET' });
    if (response.status === 404 || response.status === 410) return null;
    if (!response.ok) throw new CaldavRequestError('Der Kalendereintrag ist nicht lesbar.');
    return {
      href,
      etag: response.headers.get('etag'),
      lastModified: modifiedAt(response.headers.get('last-modified')),
      body: await response.text(),
    };
  }

  async put(
    connection: CaldavConnection,
    href: string,
    body: string,
    ifMatch: string | null,
  ): Promise<RemoteWrite> {
    const headers: Record<string, string> = { 'Content-Type': 'text/calendar; charset=utf-8' };
    if (ifMatch) headers['If-Match'] = ifMatch;
    const response = await this.request(connection, href, { method: 'PUT', headers, body });
    if (response.status === 412) {
      const remote = await this.get(connection, href).catch(() => null);
      throw new CaldavConflictError(remote);
    }
    if (response.status !== 200 && response.status !== 201 && response.status !== 204) {
      throw new CaldavRequestError('Der Termin konnte nicht in den Kalender geschrieben werden.');
    }
    return {
      etag: response.headers.get('etag'),
      lastModified: modifiedAt(response.headers.get('last-modified')),
    };
  }

  /** Liest alle Termine ab `from`. Nur lesend. */
  async query(connection: CaldavConnection, from: Date): Promise<RemoteObject[]> {
    const body = calendarQuery(from);
    const response = await this.request(connection, connection.calendarUrl, {
      method: 'REPORT',
      headers: {
        Depth: '1',
        'Content-Type': 'application/xml; charset=utf-8',
      },
      body,
    });
    if (response.status === 401 || response.status === 403) {
      throw new CaldavRequestError('Die Anmeldung am Kalender wurde abgelehnt.');
    }
    if (response.status !== 207 && response.status !== 200) {
      throw new CaldavRequestError('Der Kalender ist nicht erreichbar.');
    }
    return calendarObjects(await response.text(), connection.calendarUrl);
  }

  async findByUid(connection: CaldavConnection, uid: string): Promise<RemoteObject | null> {
    const body = uidQuery(uid);
    const response = await this.request(connection, connection.calendarUrl, {
      method: 'REPORT',
      headers: {
        Depth: '1',
        'Content-Type': 'application/xml; charset=utf-8',
      },
      body,
    });
    if (response.status !== 207 && response.status !== 200) return null;
    const found = calendarObjects(await response.text(), connection.calendarUrl);
    return found[0] ?? null;
  }

  async remove(connection: CaldavConnection, href: string, ifMatch: string | null): Promise<void> {
    const headers: Record<string, string> = {};
    if (ifMatch) headers['If-Match'] = ifMatch;
    const response = await this.request(connection, href, { method: 'DELETE', headers });
    if (response.status === 404 || response.status === 410) return;
    if (response.status === 412) {
      const remote = await this.get(connection, href).catch(() => null);
      throw new CaldavConflictError(remote);
    }
    if (response.status !== 200 && response.status !== 204) {
      throw new CaldavRequestError('Der Termin konnte nicht aus dem Kalender entfernt werden.');
    }
  }

  private async request(
    connection: CaldavConnection,
    href: string,
    init: { method: string; headers?: Record<string, string>; body?: string },
  ): Promise<Response> {
    let response: Response;
    try {
      response = await fetch(href, {
        method: init.method,
        redirect: 'manual',
        signal: AbortSignal.timeout(15_000),
        headers: {
          Authorization: basic(connection.username, connection.password),
          'User-Agent': 'Praxisverwaltung',
          ...init.headers,
        },
        body: init.body,
      });
    } catch {
      throw new CaldavRequestError('Der Kalender ist nicht erreichbar.');
    }
    if (response.status >= 300 && response.status < 400) {
      throw new CaldavRequestError(
        'Der Kalender leitet weiter. Bitte die endgültige Kalenderadresse eintragen.',
      );
    }
    return response;
  }
}

function basic(username: string, password: string): string {
  return `Basic ${Buffer.from(`${username}:${password}`, 'utf8').toString('base64')}`;
}

function modifiedAt(value: string | null): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');
}

function calendarQuery(from: Date): string {
  const stamp = utcStamp(from);
  return `<?xml version="1.0" encoding="utf-8"?>
<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
  <d:prop>
    <d:getetag />
    <c:calendar-data />
  </d:prop>
  <c:filter>
    <c:comp-filter name="VCALENDAR">
      <c:comp-filter name="VEVENT">
        <c:time-range start="${stamp}" />
      </c:comp-filter>
    </c:comp-filter>
  </c:filter>
</c:calendar-query>`;
}

function uidQuery(uid: string): string {
  const safe = uid.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  return `<?xml version="1.0" encoding="utf-8"?>
<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
  <d:prop>
    <d:getetag />
    <c:calendar-data />
  </d:prop>
  <c:filter>
    <c:comp-filter name="VCALENDAR">
      <c:comp-filter name="VEVENT">
        <c:prop-filter name="UID">
          <c:text-match collation="i;octet">${safe}</c:text-match>
        </c:prop-filter>
      </c:comp-filter>
    </c:comp-filter>
  </c:filter>
</c:calendar-query>`;
}

function utcStamp(value: Date): string {
  const iso = value.toISOString().replace(/[-:]/g, '');
  return `${iso.slice(0, 15)}Z`;
}

function calendarObjects(xml: string, calendarUrl: string): RemoteObject[] {
  const blocks = xml.split(/<(?:[\w.-]+:)?response[\s>]/i).slice(1);
  const items: RemoteObject[] = [];
  for (const block of blocks) {
    const hrefRaw = /<(?:[\w.-]+:)?href[^>]*>([^<]*)</i.exec(block)?.[1]?.trim() ?? '';
    const dataRaw =
      /<(?:[\w.-]+:)?calendar-data[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?calendar-data>/i.exec(
        block,
      )?.[1] ?? '';
    if (!hrefRaw || !dataRaw.trim()) continue;
    const etag = /<(?:[\w.-]+:)?getetag[^>]*>([^<]*)</i.exec(block)?.[1]?.trim() ?? null;
    items.push({
      href: resolveHref(calendarUrl, decodeXml(hrefRaw)),
      etag: etag ? decodeXml(etag) : null,
      lastModified: null,
      body: decodeXml(dataRaw.trim()),
    });
  }
  return items;
}

function resolveHref(calendarUrl: string, href: string): string {
  try {
    return new URL(href, calendarUrl).toString();
  } catch {
    return href;
  }
}
