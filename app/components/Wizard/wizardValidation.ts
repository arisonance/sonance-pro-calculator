import type { ProjectResults } from "@/lib/types";

export type WizardStepId = "room" | "defaults" | "zones" | "zoneTuning" | "review";

export interface StepStatus {
  id: WizardStepId;
  title: string;
  complete: boolean;
  issues: string[];
}

function isPositiveNumber(n: number) {
  return Number.isFinite(n) && n > 0;
}

export function getWizardStepStatuses(args: {
  state: {
    roomLength: number;
    roomWidth: number;
    speakerHeight: number;
    zones: { id: string; name: string; speakerId: string }[];
    activeZoneId: string | null;
  };
  results: ProjectResults | null;
}): StepStatus[] {
  const { state, results } = args;

  const roomIssues: string[] = [];
  if (!isPositiveNumber(state.roomLength)) roomIssues.push("Room length is missing.");
  if (!isPositiveNumber(state.roomWidth)) roomIssues.push("Room width is missing.");
  if (!isPositiveNumber(state.speakerHeight)) roomIssues.push("Speaker height is missing.");

  const defaultsIssues: string[] = [];
  // Defaults are always present in state; keep this step as informational for now.

  const zonesIssues: string[] = [];
  if (state.zones.length < 1) zonesIssues.push("Add at least one zone.");
  if (state.zones.some((z) => !z.name?.trim())) zonesIssues.push("One or more zones need a name.");

  const zoneTuningIssues: string[] = [];
  if (state.zones.some((z) => !z.speakerId)) zoneTuningIssues.push("Select a speaker model for each zone.");
  if (state.activeZoneId == null) zoneTuningIssues.push("Select a zone to tune.");

  const reviewIssues: string[] = [];
  if (!results) {
    reviewIssues.push("No results yet.");
  } else {
    const invalidZones = Object.values(results.zones).filter((z) => !z.valid);
    if (invalidZones.length > 0) reviewIssues.push(`${invalidZones.length} zone(s) have invalid configuration.`);
  }

  return [
    {
      id: "room",
      title: "Room",
      complete: roomIssues.length === 0,
      issues: roomIssues,
    },
    {
      id: "defaults",
      title: "Defaults",
      complete: defaultsIssues.length === 0,
      issues: defaultsIssues,
    },
    {
      id: "zones",
      title: "Zones",
      complete: zonesIssues.length === 0,
      issues: zonesIssues,
    },
    {
      id: "zoneTuning",
      title: "Tuning",
      complete: zoneTuningIssues.length === 0,
      issues: zoneTuningIssues,
    },
    {
      id: "review",
      title: "Review",
      complete: reviewIssues.length === 0,
      issues: reviewIssues,
    },
  ];
}


