import { AMP_LOAD_FACTOR } from "../constants";

/**
 * Calculate total load in watts for a set of speakers
 */
export function calculateTotalLoad(speakerCount: number, tapWatts: number): number {
  return speakerCount * tapWatts;
}

/**
 * Calculate required amplifier power using the 80% load rule
 * Amplifier should be sized to handle the load at 80% capacity
 */
export function calculateRequiredAmpPower(totalLoadWatts: number): number {
  return Math.ceil(totalLoadWatts / AMP_LOAD_FACTOR);
}

/**
 * Calculate amplifier requirements for a zone
 */
export interface AmpRequirements {
  totalLoadSelectedTap: number;
  totalLoadMaxTap: number;
  ampPowerSelectedTap: number;
  ampPowerMaxTap: number;
}

export function calculateAmpRequirements(
  speakerCount: number,
  selectedTapWatts: number,
  maxTapWatts: number
): AmpRequirements {
  const totalLoadSelectedTap = calculateTotalLoad(speakerCount, selectedTapWatts);
  const totalLoadMaxTap = calculateTotalLoad(speakerCount, maxTapWatts);

  return {
    totalLoadSelectedTap,
    totalLoadMaxTap,
    ampPowerSelectedTap: calculateRequiredAmpPower(totalLoadSelectedTap),
    ampPowerMaxTap: calculateRequiredAmpPower(totalLoadMaxTap),
  };
}

/**
 * Calculate total amplifier requirements across multiple zones
 */
export function calculateTotalAmpRequirements(
  zoneRequirements: AmpRequirements[]
): {
  totalSelectedTap: number;
  totalMaxTap: number;
} {
  const totalSelectedTap = zoneRequirements.reduce(
    (sum, req) => sum + req.ampPowerSelectedTap,
    0
  );
  const totalMaxTap = zoneRequirements.reduce(
    (sum, req) => sum + req.ampPowerMaxTap,
    0
  );

  return { totalSelectedTap, totalMaxTap };
}

/**
 * Format power value for display
 */
export function formatPower(watts: number): string {
  return `${watts.toFixed(0)} W`;
}
