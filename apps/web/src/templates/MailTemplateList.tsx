import { useEffect, useState } from 'react';
import type { MailTemplateListItem } from '@hp/shared';
import { Link } from 'react-router';
import { ApiError, api } from '../api';
import { ListLoading } from '../components/list-controls';
import { mailTemplatePath, mailTemplateState } from './mail-template';

export function MailTemplateList() {
  const [items, setItems] = useState<MailTemplateListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api<MailTemplateListItem[]>('/api/admin/mail-templates', { signal: controller.signal })
      .then(setItems)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError
            ? caught.message
            : 'Die E-Mail-Vorlagen sind nicht erreichbar.',
        );
      });
    return () => controller.abort();
  }, []);

  return (
    <section className="panel stack">
      <h2>E-Mail-Vorlagen</h2>
      <p className="muted">
        Betreff und Text jeder ausgehenden E-Mail. Änderungen gelten für künftige Mails.
      </p>
      {error ? <p className="banner error">{error}</p> : null}
      {!items && !error ? <ListLoading>E-Mail-Vorlagen werden geladen …</ListLoading> : null}
      {items ? (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>E-Mail</th>
                <th className="wide-only">Betreff</th>
                <th>Stand</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const state = mailTemplateState(item.customized);
                return (
                  <tr key={item.kind}>
                    <td>
                      <Link className="row-link" to={mailTemplatePath(item.kind)}>
                        {item.label}
                      </Link>
                    </td>
                    <td className="wide-only">{item.subject}</td>
                    <td>
                      <span className={state.className}>{state.label}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
