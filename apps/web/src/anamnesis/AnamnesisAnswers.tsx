import type { AnamnesisAnswers, AnamnesisField } from '@hp/shared';
import { answerText, isWideAnswer } from './view';

export function AnamnesisAnswersView({
  fields,
  answers,
}: {
  fields: AnamnesisField[];
  answers: AnamnesisAnswers;
}) {
  return (
    <dl className="facts columns two">
      {fields.map((field) => {
        const text = answerText(field, answers);
        return (
          <div key={field.key} className={isWideAnswer(text) ? 'fact-wide' : undefined}>
            <dt>{field.label}</dt>
            <dd
              className={field.type === 'text' || field.type === 'multiselect' ? 'pre' : undefined}
            >
              {text}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
