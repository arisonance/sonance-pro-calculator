import type { Zone, Rectangle, ProjectWarning, BackgroundNoise, ProgramMaterial } from "../types";
import { rectanglesOverlap, rectangleContains } from "./geometry";
import { getNoiseFloorDb, getTargetSplDb, MIN_RECOMMENDED_SNR_DB } from "../constants";

/**
 * Validate that all inputs are positive
 */
export function validatePositiveInputs(
  roomLengthFt: number,
  roomWidthFt: number,
  speakerHeightFt: number,
  tapWatts: number
): { valid: boolean; error?: string } {
  if (roomLengthFt <= 0 || roomWidthFt <= 0) {
    return { valid: false, error: "Room dimensions must be greater than zero." };
  }
  if (speakerHeightFt <= 0) {
    return { valid: false, error: "Speaker height must be greater than zero." };
  }
  if (tapWatts <= 0) {
    return { valid: false, error: "Tap power must be greater than zero." };
  }
  return { valid: true };
}

/**
 * Validate that speaker height is above listener ear height
 */
export function validateSpeakerHeight(
  speakerHeightFt: number,
  earHeightFt: number
): { valid: boolean; error?: string } {
  if (speakerHeightFt <= earHeightFt) {
    return {
      valid: false,
      error: "Speaker height must be above listener ear height.",
    };
  }
  return { valid: true };
}

/**
 * Validate that a zone fits within the room
 */
export function validateZoneInRoom(
  zone: Zone,
  roomBounds: Rectangle
): { valid: boolean; error?: string } {
  if (!rectangleContains(roomBounds, zone.boundary)) {
    return {
      valid: false,
      error: `Zone "${zone.name}" extends outside room boundaries.`,
    };
  }
  return { valid: true };
}

/**
 * Check for overlapping zones
 */
export function findOverlappingZones(zones: Zone[]): [string, string][] {
  const overlaps: [string, string][] = [];

  for (let i = 0; i < zones.length; i++) {
    for (let j = i + 1; j < zones.length; j++) {
      if (rectanglesOverlap(zones[i].boundary, zones[j].boundary)) {
        overlaps.push([zones[i].id, zones[j].id]);
      }
    }
  }

  return overlaps;
}

/**
 * Validate SNR is adequate
 */
export function validateSnr(
  splDb: number,
  backgroundNoise: BackgroundNoise
): { valid: boolean; warning?: string } {
  const noiseFloorDb = getNoiseFloorDb(backgroundNoise);
  const snr = splDb - noiseFloorDb;

  if (snr < MIN_RECOMMENDED_SNR_DB) {
    return {
      valid: false,
      warning: `Signal-to-noise ratio (${snr.toFixed(0)} dB) is below recommended minimum (${MIN_RECOMMENDED_SNR_DB} dB). Audio may be masked by background noise.`,
    };
  }

  return { valid: true };
}

/**
 * Validate that SPL meets target
 */
export function validateSplTarget(
  splDb: number,
  programMaterial: ProgramMaterial
): { valid: boolean; warning?: string } {
  const targetDb = getTargetSplDb(programMaterial);

  if (splDb < targetDb) {
    return {
      valid: false,
      warning: `SPL (${splDb.toFixed(0)} dB) is below target (${targetDb.toFixed(0)} dB). Consider using a higher tap setting or different speaker.`,
    };
  }

  return { valid: true };
}

/**
 * Generate all project warnings
 */
export function generateProjectWarnings(
  zones: Zone[],
  roomBounds: Rectangle,
  zoneResults: Record<string, { splDirectDb: number; snrDb: number }>
): ProjectWarning[] {
  const warnings: ProjectWarning[] = [];

  // Check for zone overlaps
  const overlaps = findOverlappingZones(zones);
  for (const [zoneId1, zoneId2] of overlaps) {
    const zone1 = zones.find((z) => z.id === zoneId1);
    const zone2 = zones.find((z) => z.id === zoneId2);
    warnings.push({
      type: "zone-overlap",
      zoneId: zoneId1,
      message: `Zones "${zone1?.name}" and "${zone2?.name}" overlap. This may cause uneven coverage.`,
      severity: "warning",
    });
  }

  // Check each zone
  for (const zone of zones) {
    // Check if zone is within room bounds
    const roomValidation = validateZoneInRoom(zone, roomBounds);
    if (!roomValidation.valid) {
      warnings.push({
        type: "zone-gap",
        zoneId: zone.id,
        message: roomValidation.error!,
        severity: "error",
      });
    }

    // Check SNR for each zone
    const results = zoneResults[zone.id];
    if (results && results.snrDb < MIN_RECOMMENDED_SNR_DB) {
      warnings.push({
        type: "low-snr",
        zoneId: zone.id,
        message: `Zone "${zone.name}" has low signal-to-noise ratio (${results.snrDb.toFixed(0)} dB). Audio may be hard to hear above background noise.`,
        severity: "warning",
      });
    }
  }

  return warnings;
}

/**
 * Validate zone name is unique
 */
export function isZoneNameUnique(name: string, zones: Zone[], excludeId?: string): boolean {
  return !zones.some(
    (z) => z.name.toLowerCase() === name.toLowerCase() && z.id !== excludeId
  );
}

/**
 * Generate a unique zone name
 */
export function generateUniqueZoneName(zones: Zone[]): string {
  const baseName = "Zone";
  let counter = zones.length + 1;

  while (!isZoneNameUnique(`${baseName} ${counter}`, zones)) {
    counter++;
  }

  return `${baseName} ${counter}`;
}
