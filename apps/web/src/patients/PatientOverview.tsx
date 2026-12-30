import { useState, type ReactNode } from 'react';
import {
  patientGenderLabel,
  type PatientAppointmentRef,
  type PatientDetail,
  type PatientWrite,
} from '@hp/shared';
import { Link } from 'react-router';
import { formatBerlinDateTime } from '../appointments/format';
import { useAuth } from '../auth/auth-context';
import { formatMoney } from '../invoices/format';
import { formatGermanDate } from './format';
import { inactiveHint, previousRange, quickActions, type QuickAction } from './overview';
import { PatientForm } from './PatientForm';
import { patientTabPath } from './tabs';

export function QuickActionButton({
  action,
  primary = false,
}: {
  action: QuickAction;
  primary?: boolean;
}) {
  const className = primary ? 'button' : 'button ghost';
  return action.disabled ? (
    <button type="button" className={className} disabled>
      {action.label}
    </button>
  ) : (
    <Link className={className} to={action.to}>
      {action.label}
    </Link>
  );
}

export function PatientOverview({
  patient,
  onSubmit,
}: {
  patient: PatientDetail;
  onSubmit: (value: PatientWrite) => Promise<void>;
}) {
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  const actions = quickActions(patient, user?.role);
  const hint = inactiveHint(actions);
  const { indicators } = patient;
  const moreAnamneses = indicators.openAnamneses - indicators.openAnamnesisItems.length;

  return (
    <div className="sections">
      {actions.length > 0 ? (
        <div className="stack">
          <div className="head-actions" role="group" aria-label="Schnellaktionen">
            {actions.map((action, index) => (
              <QuickActionButton key={action.label} action={action} primary={index === 0} />
            ))}
          </div>
          {hint ? <p className="muted">{hint}</p> : null}
        </div>
      ) : null}
      <div className="kpi-grid overview-cards" role="group" aria-label="Kennzahlen">
        <AppointmentCard
          title="Nächster Termin"
          appointment={indicators.upcomingAppointment}
          to={patientTabPath(patient.id, 'termine')}
        />
        <AppointmentCard
          title="Letzter Termin"
          appointment={indicators.previousAppointment}
          to={`${patientTabPath(patient.id, 'termine')}&range=${previousRange(indicators.previousAppointment?.startsAt)}`}
        />
        <Card title="Letzte Sitzung" to={patientTabPath(patient.id, 'sitzungen')}>
          {indicators.lastSession ? (
            <p className="overview-value">{formatGermanDate(indicators.lastSession)}</p>
          ) : (
            <p className="muted">Keine Sitzung</p>
          )}
        </Card>
        <Card
          title="Offene Rechnungen"
          to={`${patientTabPath(patient.id, 'rechnungen')}&payment=open`}
        >
          <p className="overview-value">{indicators.openInvoices}</p>
          {indicators.openInvoices > 0 ? <p>{formatMoney(indicators.openInvoiceAmount)}</p> : null}
        </Card>
        <Card title="Offene Anamnesen" to={patientTabPath(patient.id, 'anamnesen')}>
          <p className="overview-value">{indicators.openAnamneses}</p>
          {indicators.openAnamnesisItems.map((item) => (
            <p key={item.id}>
              <Link to={`/patienten/${patient.id}/anamnesen/${item.id}`}>{item.templateName}</Link>
            </p>
          ))}
          {moreAnamneses > 0 ? <p className="muted">und {moreAnamneses} weitere</p> : null}
        </Card>
      </div>
      <section className="panel stack">
        <div className="panel-head">
          <h2>Stammdaten</h2>
          {editing || patient.deletion ? null : (
            <button type="button" className="button ghost" onClick={() => setEditing(true)}>
              Bearbeiten
            </button>
          )}
        </div>
        {editing && !patient.deletion ? (
          <PatientForm
            initial={patient}
            submitLabel="Speichern"
            onSubmit={async (value) => {
              await onSubmit(value);
              setEditing(false);
            }}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <dl className="facts columns">
            <Fact label="Anrede">{patient.salutation}</Fact>
            <Fact label="Name">{patient.name}</Fact>
            <Fact label="Geburtsdatum">{formatGermanDate(patient.birthDate)}</Fact>
            <Fact label="Geschlecht">{patientGenderLabel(patient.gender)}</Fact>
            <Fact label="Adresse">
              <span className="pre">{`${patient.street} ${patient.houseNumber}\n${patient.postalCode} ${patient.city}`}</span>
            </Fact>
            <Fact label="E-Mail">{patient.email}</Fact>
            <Fact label="Telefon">{patient.phone}</Fact>
            <Fact label="Notizen" wide>
              {patient.notes ? <span className="pre">{patient.notes}</span> : ''}
            </Fact>
          </dl>
        )}
      </section>
    </div>
  );
}

function Fact({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? 'fact-wide' : undefined}>
      <dt>{label}</dt>
      <dd>{children || '—'}</dd>
    </div>
  );
}

function Card({ title, to, children }: { title: string; to: string; children: ReactNode }) {
  return (
    <article className="kpi">
      <h3>
        <Link to={to}>{title}</Link>
      </h3>
      {children}
    </article>
  );
}

function AppointmentCard({
  title,
  appointment,
  to,
}: {
  title: string;
  appointment: PatientAppointmentRef | null;
  to: string;
}) {
  return (
    <Card title={title} to={to}>
      {appointment ? (
        <>
          <p className="overview-value">{formatBerlinDateTime(appointment.startsAt)}</p>
          <p>
            <Link to={`/termine/${appointment.id}`}>{appointment.title}</Link>
          </p>
        </>
      ) : (
        <p className="muted">Kein Termin</p>
      )}
    </Card>
  );
}
