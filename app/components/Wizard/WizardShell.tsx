"use client";

import { useMemo } from "react";
import type { ProjectResults } from "@/lib/types";
import type { StepStatus, WizardStepId } from "./wizardValidation";
import { getWizardStepStatuses } from "./wizardValidation";

export interface WizardShellProps {
  step: WizardStepId;
  onStepChange: (step: WizardStepId) => void;
  state: {
    roomLength: number;
    roomWidth: number;
    speakerHeight: number;
    zones: { id: string; name: string; speakerId: string }[];
    activeZoneId: string | null;
  };
  results: ProjectResults | null;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}

const STEP_ORDER: WizardStepId[] = ["room", "defaults", "zones", "zoneTuning", "review"];

function getNextStep(current: WizardStepId): WizardStepId | null {
  const idx = STEP_ORDER.indexOf(current);
  if (idx < 0) return null;
  return STEP_ORDER[idx + 1] ?? null;
}

function getPrevStep(current: WizardStepId): WizardStepId | null {
  const idx = STEP_ORDER.indexOf(current);
  if (idx < 0) return null;
  return STEP_ORDER[idx - 1] ?? null;
}

export default function WizardShell(props: WizardShellProps) {
  const { step, onStepChange, state, results, headerRight, children } = props;

  const statuses: StepStatus[] = useMemo(() => {
    return getWizardStepStatuses({ state, results });
  }, [state, results]);

  const activeIdx = STEP_ORDER.indexOf(step);
  const activeStatus = statuses.find((s) => s.id === step);

  const prev = getPrevStep(step);
  const next = getNextStep(step);

  return (
    <div className="wizard-shell">
      <div className="wizard-topbar">
        <div className="wizard-stepper" role="navigation" aria-label="Wizard steps">
          {statuses.map((s, idx) => {
            const isActive = s.id === step;
            const isDone = s.complete;
            const isClickable = idx <= activeIdx + 1; // allow one-step forward jumps, unlimited backward
            return (
              <button
                key={s.id}
                type="button"
                className={[
                  "wizard-step",
                  isActive ? "active" : "",
                  isDone ? "done" : "",
                  s.issues.length > 0 && !isDone ? "needs-attention" : "",
                ].join(" ")}
                onClick={() => isClickable && onStepChange(s.id)}
                disabled={!isClickable}
                aria-current={isActive ? "step" : undefined}
                title={s.issues.length ? s.issues.join(" ") : s.title}
              >
                <span className="wizard-step-index">{idx + 1}</span>
                <span className="wizard-step-title">{s.title}</span>
              </button>
            );
          })}
        </div>

        <div className="wizard-topbar-right">{headerRight}</div>
      </div>

      {activeStatus && activeStatus.issues.length > 0 && (
        <div className="wizard-soft-validation">
          <div className="wizard-soft-validation-title">
            To improve accuracy, consider fixing:
          </div>
          <ul className="wizard-soft-validation-list">
            {activeStatus.issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="wizard-content">{children}</div>

      <div className="wizard-nav no-print" role="navigation" aria-label="Wizard navigation">
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => prev && onStepChange(prev)}
          disabled={!prev}
        >
          Back
        </button>

        <div className="wizard-nav-spacer" />

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => next && onStepChange(next)}
          disabled={!next}
        >
          Next
        </button>
      </div>
    </div>
  );
}


