import { type KeyboardEvent } from 'react';
import { PATIENT_TABS, type PatientTab } from './tabs';

/** Tab-Leiste der Patientenakte. Bei Platzmangel brechen die Tabs um. */
export function PatientTabBar({
  active,
  onSelect,
  onKeyDown,
}: {
  active: PatientTab;
  onSelect: (tab: PatientTab) => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
}) {
  return (
    <div className="tab-bar">
      <div className="patient-tabs" role="tablist" aria-label="Patientenakte" onKeyDown={onKeyDown}>
        {PATIENT_TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            id={`tab-${item.key}`}
            aria-selected={active === item.key}
            aria-controls={`panel-${item.key}`}
            onClick={() => onSelect(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
}
