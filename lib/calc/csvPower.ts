// =============================================================================
// CSV POWER & SPL CALCULATOR
// Implements the power/SPL formulas from Sonance_Spacing_Calculator_Consolidated.csv
// =============================================================================

import { FT_TO_M } from "../constants";

// =============================================================================
// CONSTANTS
// =============================================================================

/** Conversion factor: feet to meters (CSV uses 3.28084 ft/m) */
const FT_PER_M = 3.28084;

/** Headroom buffer multiplier (20% headroom = 1.25×) */
const HEADROOM_MULTIPLIER = 1.25;

/** Maximum tap as percentage of max power (50% cap per CSV) */
const MAX_TAP_PERCENTAGE = 0.5;

// =============================================================================
// CORE TYPES
// =============================================================================

export interface CsvPowerInput {
  /** Target SPL in dB */
  targetSplDb: number;
  /** Speaker sensitivity at 1W/1m in dB */
  sensitivityDb: number;
  /** Listener distance in feet */
  listenerDistanceFt: number;
  /** Number of speakers in the zone */
  speakerCount: number;
  /** Available tap settings for the speaker (watts) */
  availableTaps: number[];
  /** Maximum power rating for the speaker (watts) */
  maxPowerWatts: number;
}

export interface CsvPowerResult {
  /** Exact wattage needed to achieve target SPL */
  requiredTapWatts: number;
  /** Recommended tap with 20% headroom, capped at 50% of max */
  recommendedTapWatts: number;
  /** Whether the recommended tap is at the 50% max limit */
  atMaxLimit: boolean;
  /** Percentage of max power being used */
  powerPercentage: number;
  /** Power validation message */
  powerValidation: string;
}

export interface CsvSplInput {
  /** Speaker sensitivity at 1W/1m in dB */
  sensitivityDb: number;
  /** Tap setting in watts */
  tapWatts: number;
  /** Listener distance in feet */
  listenerDistanceFt: number;
  /** Number of speakers in the zone */
  speakerCount: number;
  /** Ambient noise level in dB */
  ambientNoiseDb: number;
  /** Target SPL in dB */
  targetSplDb: number;
}

export interface CsvSplResult {
  /** SPL from a single speaker at listener distance */
  splSingleSpeakerDb: number;
  /** Combined SPL from all speakers (total system output) */
  maxSplTotalDb: number;
  /** Signal-to-noise ratio (SPL above ambient) */
  snrDb: number;
  /** SPL headroom above target */
  splHeadroomDb: number;
}

// =============================================================================
// POWER CALCULATIONS
// =============================================================================

/**
 * Calculate required tap setting to achieve target SPL
 * CSV Formula: 10^((Target - Sensitivity + 20×LOG10(Distance/3.28084) - 10×LOG10(Count)) / 10)
 * 
 * This is the inverse SPL formula, solving for power:
 * Target = Sensitivity + 10*log10(Power) - 20*log10(Distance_m) + 10*log10(Count)
 * Power = 10^((Target - Sensitivity + 20*log10(Distance_m) - 10*log10(Count)) / 10)
 */
export function calculateRequiredTapWatts(
  targetSplDb: number,
  sensitivityDb: number,
  listenerDistanceFt: number,
  speakerCount: number
): number {
  if (listenerDistanceFt <= 0 || speakerCount <= 0) {
    return 0;
  }

  // Convert distance to meters (CSV uses 3.28084 ft/m)
  const distanceMeters = listenerDistanceFt / FT_PER_M;

  // Calculate required power using inverse SPL formula
  const exponent =
    (targetSplDb - sensitivityDb + 20 * Math.log10(distanceMeters) - 10 * Math.log10(speakerCount)) / 10;

  const requiredWatts = Math.pow(10, exponent);

  // Return with reasonable precision
  return Math.round(requiredWatts * 1000) / 1000;
}

/**
 * Find the next available tap setting >= target value
 * If no tap is available, returns the highest tap
 */
export function findNextAvailableTap(targetWatts: number, availableTaps: number[]): number {
  if (availableTaps.length === 0) return 0;

  // Sort taps ascending
  const sortedTaps = [...availableTaps].sort((a, b) => a - b);

  // Find first tap >= target
  for (const tap of sortedTaps) {
    if (tap >= targetWatts) {
      return tap;
    }
  }

  // If no tap is high enough, return the highest available
  return sortedTaps[sortedTaps.length - 1];
}

/**
 * Calculate recommended tap setting with headroom and power cap
 * CSV Formula: MIN of: (Required×1.25 rounded to tap) OR (Max_Power×0.5)
 */
export function calculateRecommendedTapWatts(
  requiredTapWatts: number,
  availableTaps: number[],
  maxPowerWatts: number
): { recommendedTap: number; atMaxLimit: boolean } {
  // Apply 20% headroom buffer
  const withHeadroom = requiredTapWatts * HEADROOM_MULTIPLIER;

  // Find next available tap
  const roundedToTap = findNextAvailableTap(withHeadroom, availableTaps);

  // Calculate 50% power cap
  const maxAllowedTap = maxPowerWatts * MAX_TAP_PERCENTAGE;

  // Find the highest tap that doesn't exceed 50% max
  const sortedTaps = [...availableTaps].sort((a, b) => a - b);
  let cappedTap = sortedTaps[0];
  for (const tap of sortedTaps) {
    if (tap <= maxAllowedTap) {
      cappedTap = tap;
    }
  }

  // Use the smaller of: rounded tap or capped tap
  if (roundedToTap <= cappedTap) {
    return { recommendedTap: roundedToTap, atMaxLimit: false };
  } else {
    return { recommendedTap: cappedTap, atMaxLimit: true };
  }
}

/**
 * Calculate complete power analysis
 */
export function calculateCsvPower(input: CsvPowerInput): CsvPowerResult {
  const {
    targetSplDb,
    sensitivityDb,
    listenerDistanceFt,
    speakerCount,
    availableTaps,
    maxPowerWatts,
  } = input;

  // Calculate required tap
  const requiredTapWatts = calculateRequiredTapWatts(
    targetSplDb,
    sensitivityDb,
    listenerDistanceFt,
    speakerCount
  );

  // Calculate recommended tap
  const { recommendedTap, atMaxLimit } = calculateRecommendedTapWatts(
    requiredTapWatts,
    availableTaps,
    maxPowerWatts
  );

  // Calculate power percentage
  const powerPercentage = Math.round((recommendedTap / maxPowerWatts) * 100);

  // Generate validation message
  let powerValidation: string;
  if (atMaxLimit) {
    powerValidation = `⚠ At 50% max limit`;
  } else {
    powerValidation = `✓ OK - ${powerPercentage}% of max`;
  }

  return {
    requiredTapWatts,
    recommendedTapWatts: recommendedTap,
    atMaxLimit,
    powerPercentage,
    powerValidation,
  };
}

// =============================================================================
// SPL CALCULATIONS
// =============================================================================

/**
 * Calculate SPL from a single speaker at listener distance
 * CSV Formula: ROUND(Sensitivity + 10×LOG10(Tap) - 20×LOG10(Distance/3.28084), 0)
 */
export function calculateSplSingleSpeaker(
  sensitivityDb: number,
  tapWatts: number,
  listenerDistanceFt: number
): number {
  if (tapWatts <= 0 || listenerDistanceFt <= 0) {
    return 0;
  }

  // Convert distance to meters
  const distanceMeters = listenerDistanceFt / FT_PER_M;

  // Calculate SPL
  const spl = sensitivityDb + 10 * Math.log10(tapWatts) - 20 * Math.log10(distanceMeters);

  return Math.round(spl);
}

/**
 * Calculate combined SPL from all speakers (total system output)
 * CSV Formula: ROUND(Sensitivity + 10×LOG10(Tap) - 20×LOG10(Distance/3.28) + 10×LOG10(Count), 0)
 * 
 * This uses the principle that N identical sources add 10*log10(N) dB
 */
export function calculateMaxSplTotal(
  sensitivityDb: number,
  tapWatts: number,
  listenerDistanceFt: number,
  speakerCount: number
): number {
  if (tapWatts <= 0 || listenerDistanceFt <= 0 || speakerCount <= 0) {
    return 0;
  }

  // Get single speaker SPL (not rounded)
  const distanceMeters = listenerDistanceFt / FT_PER_M;
  const splSingle = sensitivityDb + 10 * Math.log10(tapWatts) - 20 * Math.log10(distanceMeters);

  // Add contribution from multiple speakers
  const splTotal = splSingle + 10 * Math.log10(speakerCount);

  return Math.round(splTotal);
}

/**
 * Calculate Signal-to-Noise Ratio
 * CSV Formula: Max_SPL_Total - Ambient_Noise
 */
export function calculateSnrDb(maxSplTotalDb: number, ambientNoiseDb: number): number {
  return maxSplTotalDb - ambientNoiseDb;
}

/**
 * Calculate SPL Headroom
 * CSV Formula: Max_SPL_Total - Target_SPL
 */
export function calculateSplHeadroomDb(maxSplTotalDb: number, targetSplDb: number): number {
  return maxSplTotalDb - targetSplDb;
}

/**
 * Calculate complete SPL analysis
 */
export function calculateCsvSpl(input: CsvSplInput): CsvSplResult {
  const {
    sensitivityDb,
    tapWatts,
    listenerDistanceFt,
    speakerCount,
    ambientNoiseDb,
    targetSplDb,
  } = input;

  const splSingleSpeakerDb = calculateSplSingleSpeaker(
    sensitivityDb,
    tapWatts,
    listenerDistanceFt
  );

  const maxSplTotalDb = calculateMaxSplTotal(
    sensitivityDb,
    tapWatts,
    listenerDistanceFt,
    speakerCount
  );

  const snrDb = calculateSnrDb(maxSplTotalDb, ambientNoiseDb);
  const splHeadroomDb = calculateSplHeadroomDb(maxSplTotalDb, targetSplDb);

  return {
    splSingleSpeakerDb,
    maxSplTotalDb,
    snrDb,
    splHeadroomDb,
  };
}

// =============================================================================
// COMBINED CALCULATION
// =============================================================================

export interface CsvFullAnalysisInput {
  /** Target SPL in dB */
  targetSplDb: number;
  /** Speaker sensitivity at 1W/1m in dB */
  sensitivityDb: number;
  /** Listener distance in feet */
  listenerDistanceFt: number;
  /** Number of speakers in the zone */
  speakerCount: number;
  /** Available tap settings for the speaker (watts) */
  availableTaps: number[];
  /** Maximum power rating for the speaker (watts) */
  maxPowerWatts: number;
  /** Ambient noise level in dB */
  ambientNoiseDb: number;
  /** Manual tap override (if user selected a specific tap) */
  manualTapWatts?: number;
}

export interface CsvFullAnalysisResult {
  // Power calculations
  requiredTapWatts: number;
  recommendedTapWatts: number;
  selectedTapWatts: number;    // Either recommended or manual override
  atMaxLimit: boolean;
  powerPercentage: number;
  powerValidation: string;
  tapMode: "auto" | "manual";
  
  // SPL calculations (using selected tap)
  splSingleSpeakerDb: number;
  maxSplTotalDb: number;
  snrDb: number;
  splHeadroomDb: number;
}

/**
 * Perform complete CSV-based power and SPL analysis
 */
export function calculateCsvFullAnalysis(input: CsvFullAnalysisInput): CsvFullAnalysisResult {
  const {
    targetSplDb,
    sensitivityDb,
    listenerDistanceFt,
    speakerCount,
    availableTaps,
    maxPowerWatts,
    ambientNoiseDb,
    manualTapWatts,
  } = input;

  // Calculate power requirements
  const powerResult = calculateCsvPower({
    targetSplDb,
    sensitivityDb,
    listenerDistanceFt,
    speakerCount,
    availableTaps,
    maxPowerWatts,
  });

  // Determine which tap to use for SPL calculations
  const tapMode: "auto" | "manual" = manualTapWatts !== undefined ? "manual" : "auto";
  const selectedTapWatts = manualTapWatts ?? powerResult.recommendedTapWatts;

  // Recalculate power percentage for selected tap
  const actualPowerPercentage = Math.round((selectedTapWatts / maxPowerWatts) * 100);
  const actualAtMaxLimit = selectedTapWatts >= maxPowerWatts * MAX_TAP_PERCENTAGE;
  const actualPowerValidation = actualAtMaxLimit
    ? `⚠ At ${actualPowerPercentage}% of max`
    : `✓ OK - ${actualPowerPercentage}% of max`;

  // Calculate SPL with selected tap
  const splResult = calculateCsvSpl({
    sensitivityDb,
    tapWatts: selectedTapWatts,
    listenerDistanceFt,
    speakerCount,
    ambientNoiseDb,
    targetSplDb,
  });

  return {
    // Power results
    requiredTapWatts: powerResult.requiredTapWatts,
    recommendedTapWatts: powerResult.recommendedTapWatts,
    selectedTapWatts,
    atMaxLimit: actualAtMaxLimit,
    powerPercentage: actualPowerPercentage,
    powerValidation: actualPowerValidation,
    tapMode,
    
    // SPL results
    ...splResult,
  };
}

