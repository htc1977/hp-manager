import { useEffect, useState } from 'react';
import type { MailTemplateListItem } from '@hp/shared';
import { Link } from 'react-router';
import { ApiError, api } from '../api';
import { LinkRow, ListLoading } from '../components/list-controls';
import { mailTemplatePath, mailTemplateState } from './mail-template';
import { ListTable, OpenAction, Panel, RowActions } from '../components/page-layout';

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
    <Panel title="E-Mail-Vorlagen">
      <p className="muted">
        Betreff und Text jeder ausgehenden E-Mail. Änderungen gelten für künftige Mails.
      </p>
      {error ? <p className="banner error">{error}</p> : null}
      {!items && !error ? <ListLoading>E-Mail-Vorlagen werden geladen …</ListLoading> : null}
      {items ? (
        <ListTable columns={['E-Mail', 'Betreff', 'Stand']}>
          {items.map((item) => {
            const state = mailTemplateState(item.customized);
            return (
              <LinkRow key={item.kind} to={mailTemplatePath(item.kind)}>
                <td className="card-title">
                  <Link className="row-link" to={mailTemplatePath(item.kind)}>
                    {item.label}
                  </Link>
                </td>
                <td data-label="Betreff">{item.subject}</td>
                <td data-label="Stand">
                  <span className={state.className}>{state.label}</span>
                </td>
                <RowActions>
                  <OpenAction name={item.label} to={mailTemplatePath(item.kind)} />
                </RowActions>
              </LinkRow>
            );
          })}
        </ListTable>
      ) : null}
    </Panel>
  );
}
