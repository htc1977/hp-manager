import type { AnamnesisAnswers, AnamnesisField } from '@hp/shared';
import { formatGermanDate } from '../patients/format';

export function AnamnesisAnswersView({
  fields,
  answers,
}: {
  fields: AnamnesisField[];
  answers: AnamnesisAnswers;
}) {
  return (
    <dl className="facts">
      {fields.map((field) => (
        <div key={field.key}>
          <dt>{field.label}</dt>
          <dd className={field.type === 'text' || field.type === 'multiselect' ? 'pre' : undefined}>
            {show(field, answers)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function show(field: AnamnesisField, answers: AnamnesisAnswers): string {
  const value = answers[field.key];
  if (field.type === 'multiselect') {
    return Array.isArray(value) && value.length > 0 ? value.join('\n') : '—';
  }
  if (typeof value !== 'string' || value.length === 0) return '—';
  if (field.type === 'date') return formatGermanDate(value);
  return value;
}
