import type { ProSpeakerSpecs, BackgroundNoise, ProgramMaterial } from "../types";
import {
  FT_TO_M,
  getNoiseFloorDb,
  getTargetSplDb,
  MIN_RECOMMENDED_SNR_DB,
  IDEAL_SNR_DB,
} from "../constants";

/**
 * Calculate SPL at 1 meter for a given power and sensitivity
 * Formula: SPL(1m) = Sensitivity + 10 * log10(Power)
 * Capped at the speaker's rated maximum SPL
 */
export function calculateSpl1m(
  sensitivityDb: number,
  powerWatts: number,
  maxSplDb: number
): number {
  const calculatedSpl = sensitivityDb + 10 * Math.log10(powerWatts);
  return Math.min(calculatedSpl, maxSplDb);
}

/**
 * Calculate SPL at a given distance using inverse square law
 * Formula: SPL(d) = SPL(1m) - 20 * log10(d)
 * where d is distance in meters
 */
export function calculateSplAtDistance(spl1m: number, distanceMeters: number): number {
  if (distanceMeters <= 0) return spl1m;
  return spl1m - 20 * Math.log10(distanceMeters);
}

/**
 * Calculate SPL at listener position given speaker specs and geometry
 */
export function calculateSplAtListener(
  speaker: ProSpeakerSpecs,
  tapWatts: number,
  verticalDistanceFt: number
): { spl1m: number; splAtListener: number } {
  const spl1m = calculateSpl1m(speaker.sensitivityDb, tapWatts, speaker.ratedMaxSplDb);
  const distanceMeters = verticalDistanceFt * FT_TO_M;
  const splAtListener = calculateSplAtDistance(spl1m, distanceMeters);

  return { spl1m, splAtListener };
}

/**
 * Calculate SPL at the edge of coverage (midpoint between speakers)
 * This accounts for the longer path from speaker to the edge of coverage
 * Note: This is the SPL from a SINGLE speaker at the edge point
 */
export function calculateSplAtEdge(
  speaker: ProSpeakerSpecs,
  tapWatts: number,
  verticalDistanceFt: number,
  spacingFt: number
): number {
  const spl1m = calculateSpl1m(speaker.sensitivityDb, tapWatts, speaker.ratedMaxSplDb);

  // Distance to edge of coverage (diagonal from speaker to midpoint between speakers)
  const horizOffsetFt = spacingFt / 2;
  const edgeDistanceFt = Math.sqrt(verticalDistanceFt ** 2 + horizOffsetFt ** 2);
  const edgeDistanceMeters = edgeDistanceFt * FT_TO_M;

  return calculateSplAtDistance(spl1m, edgeDistanceMeters);
}

/**
 * Acoustic summation constant for incoherent sources (like music)
 * Two incoherent sources add approximately +3dB
 * (Coherent sources would add +6dB, but music is uncorrelated)
 */
export const INCOHERENT_SUMMATION_DB = 3;

/**
 * Calculate SPL at overlap point accounting for adjacent speaker summation
 * 
 * At the midpoint between two speakers, both contribute to the SPL.
 * For incoherent sources (music), the summation is +3dB above single speaker level.
 * 
 * @returns SPL at overlap point with summation from adjacent speakers
 */
export function calculateSplAtOverlap(
  speaker: ProSpeakerSpecs,
  tapWatts: number,
  verticalDistanceFt: number,
  spacingFt: number
): number {
  const splAtEdgeSingleSpeaker = calculateSplAtEdge(speaker, tapWatts, verticalDistanceFt, spacingFt);
  // Two incoherent sources sum to +3dB
  return splAtEdgeSingleSpeaker + INCOHERENT_SUMMATION_DB;
}

/**
 * Calculate coverage uniformity (peak-to-trough variance)
 * 
 * The actual uniformity accounts for:
 * - Maximum SPL: directly under a speaker
 * - Minimum SPL: at overlap points (with summation from adjacent speakers)
 * 
 * @returns Uniformity as ± dB value (half of peak-to-trough)
 */
export function calculateUniformityDb(
  splDirectDb: number,
  splAtOverlapDb: number
): number {
  const peakToTrough = Math.abs(splDirectDb - splAtOverlapDb);
  // Return as ± value (half the peak-to-trough)
  return peakToTrough / 2;
}

/**
 * Calculate signal-to-noise ratio
 */
export function calculateSnr(splDb: number, noiseFloorDb: number): number {
  return splDb - noiseFloorDb;
}

/**
 * Calculate headroom above target SPL
 */
export function calculateHeadroom(
  speaker: ProSpeakerSpecs,
  currentTapWatts: number,
  verticalDistanceFt: number,
  targetSplDb: number
): number {
  // Calculate max SPL possible at max tap
  const maxSpl1m = calculateSpl1m(
    speaker.sensitivityDb,
    speaker.maxTapWatts,
    speaker.ratedMaxSplDb
  );
  const distanceMeters = verticalDistanceFt * FT_TO_M;
  const maxSplAtListener = calculateSplAtDistance(maxSpl1m, distanceMeters);

  return maxSplAtListener - targetSplDb;
}

/**
 * Full SPL analysis for a zone
 */
export interface SplAnalysis {
  // At selected tap
  spl1mSelectedTap: number;
  splDirectSelectedTap: number;
  splEdgeSelectedTap: number;       // Single speaker at edge (no summation)
  splAtOverlapDb: number;           // At overlap point with speaker summation (+3dB)
  varianceDb: number;               // Difference between direct and edge (negative = drop at edge)
  uniformityDb: number;             // ± dB uniformity (accounts for summation)

  // At max tap
  spl1mMaxTap: number;
  splDirectMaxTap: number;

  // Environment
  noiseFloorDb: number;
  targetSplDb: number;
  snrDb: number;
  headroomDb: number;

  // Assessment
  meetsTarget: boolean;
  snrStatus: "good" | "marginal" | "poor";
}

export function analyzeSpl(
  speaker: ProSpeakerSpecs,
  tapWatts: number,
  verticalDistanceFt: number,
  spacingFt: number,
  backgroundNoise: BackgroundNoise,
  programMaterial: ProgramMaterial
): SplAnalysis {
  const noiseFloorDb = getNoiseFloorDb(backgroundNoise);
  const targetSplDb = getTargetSplDb(programMaterial);

  // Selected tap calculations
  const spl1mSelectedTap = calculateSpl1m(speaker.sensitivityDb, tapWatts, speaker.ratedMaxSplDb);
  const distanceMeters = verticalDistanceFt * FT_TO_M;
  const splDirectSelectedTap = calculateSplAtDistance(spl1mSelectedTap, distanceMeters);
  const splEdgeSelectedTap = calculateSplAtEdge(speaker, tapWatts, verticalDistanceFt, spacingFt);
  const varianceDb = splEdgeSelectedTap - splDirectSelectedTap;

  // Calculate SPL at overlap point with speaker summation
  const splAtOverlapDb = calculateSplAtOverlap(speaker, tapWatts, verticalDistanceFt, spacingFt);
  
  // Calculate true uniformity (±dB) accounting for summation
  const uniformityDb = calculateUniformityDb(splDirectSelectedTap, splAtOverlapDb);

  // Max tap calculations
  const spl1mMaxTap = calculateSpl1m(
    speaker.sensitivityDb,
    speaker.maxTapWatts,
    speaker.ratedMaxSplDb
  );
  const splDirectMaxTap = calculateSplAtDistance(spl1mMaxTap, distanceMeters);

  // Environment calculations
  const snrDb = calculateSnr(splDirectSelectedTap, noiseFloorDb);
  const headroomDb = splDirectMaxTap - targetSplDb;

  // Assessment
  const meetsTarget = splDirectSelectedTap >= targetSplDb;

  let snrStatus: "good" | "marginal" | "poor";
  if (snrDb >= IDEAL_SNR_DB) {
    snrStatus = "good";
  } else if (snrDb >= MIN_RECOMMENDED_SNR_DB) {
    snrStatus = "marginal";
  } else {
    snrStatus = "poor";
  }

  return {
    spl1mSelectedTap,
    splDirectSelectedTap,
    splEdgeSelectedTap,
    splAtOverlapDb,
    varianceDb,
    uniformityDb,
    spl1mMaxTap,
    splDirectMaxTap,
    noiseFloorDb,
    targetSplDb,
    snrDb,
    headroomDb,
    meetsTarget,
    snrStatus,
  };
}
