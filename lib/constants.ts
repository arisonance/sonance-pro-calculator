import type { NoisePreset, ProgramMaterialPreset, BackgroundNoise, ProgramMaterial } from "./types";

// ============================================================
// UNIT CONVERSION CONSTANTS
// ============================================================

export const FT_TO_M = 0.3048;
export const M_TO_FT = 1 / FT_TO_M;

// ============================================================
// LISTENER HEIGHT CONSTANTS (CSV values)
// ============================================================

export const EAR_HEIGHT_STANDING_FT = 5.5; // CSV: 5.5 ft standing ear height
export const EAR_HEIGHT_SEATED_FT = 3.5;   // CSV: 3.5 ft seated ear height

// ============================================================
// COVERAGE CONSTANTS
// ============================================================

// Default fallback dispersion angle (used when speaker-specific angle not available)
export const DEFAULT_DISPERSION_ANGLE_DEG = 90; // Total cone angle
export const DEFAULT_HALF_ANGLE_DEG = DEFAULT_DISPERSION_ANGLE_DEG / 2;
export const DEFAULT_HALF_ANGLE_RAD = (DEFAULT_HALF_ANGLE_DEG * Math.PI) / 180;

// Legacy constants (kept for backward compatibility)
export const COVERAGE_HALF_ANGLE_DEG = 45;
export const COVERAGE_HALF_ANGLE_RAD = (COVERAGE_HALF_ANGLE_DEG * Math.PI) / 180;

/**
 * Convert dispersion angle in degrees to half-angle in radians
 */
export function dispersionToHalfAngleRad(dispersionAngleDeg: number): number {
  return ((dispersionAngleDeg / 2) * Math.PI) / 180;
}

// ============================================================
// COVERAGE OVERLAP FACTORS
// ============================================================

/**
 * Coverage overlap factors control speaker spacing tightness.
 * 
 * - edge-to-edge (1.0): Coverage circles just touch. Maximum spacing, 
 *   poorest uniformity at overlap points. Use for budget-conscious designs.
 * 
 * - overlap-6db (0.866 = √3/2): Adjacent speakers overlap at their -6dB points.
 *   Provides ±3dB uniformity - industry standard for quality installations.
 * 
 * - overlap-3db (0.707 = 1/√2): Tighter overlap at -3dB points.
 *   Premium uniformity for critical listening environments.
 */
export const OVERLAP_FACTORS = {
  "edge-to-edge": {
    factor: 1.0,
    label: "Edge-to-Edge",
    description: "Coverage circles just touch (maximum spacing)",
    uniformity: "±6 dB typical",
  },
  "overlap-6db": {
    factor: 0.866,
    label: "-6dB Overlap",
    description: "Industry standard for quality installations",
    uniformity: "±3 dB typical",
  },
  "overlap-3db": {
    factor: 0.707,
    label: "-3dB Overlap",
    description: "Premium uniformity for critical listening",
    uniformity: "±1.5 dB typical",
  },
} as const;

export type CoverageMode = keyof typeof OVERLAP_FACTORS;
export const DEFAULT_COVERAGE_MODE: CoverageMode = "overlap-6db";

/**
 * Get the overlap factor value for a given coverage mode
 */
export function getOverlapFactor(mode: CoverageMode): number {
  return OVERLAP_FACTORS[mode].factor;
}

// ============================================================
// SPEAKER DENSITY & COVERAGE LIMITS
// ============================================================

/**
 * Maximum effective coverage radius in feet.
 * 
 * Even with high ceilings and wide-dispersion speakers, there's a practical
 * limit to how far a single speaker can deliver consistent SPL. Beyond this
 * radius, SPL drop-off becomes too significant for quality audio reproduction.
 * 
 * Industry practice suggests 10-15 ft as practical maximum depending on
 * application. We use 12 ft as a balanced default.
 */
export const MAX_EFFECTIVE_COVERAGE_RADIUS_FT = 12;

/**
 * Minimum speaker density by program material type.
 * 
 * Defines the maximum square footage a single speaker should cover for
 * each application type. These values ensure adequate SPL and uniformity
 * regardless of geometric calculations.
 * 
 * Values are based on industry standards:
 * - Background music: Can tolerate more variance, wider spacing acceptable
 * - Foreground music: Requires tight spacing for dance-floor quality SPL
 * - Paging: Speech intelligibility requires moderate density
 * - Custom: Uses foreground values as safe default
 */
export const MIN_SPEAKER_DENSITY: Record<ProgramMaterialPreset, number> = {
  "background-music": 150, // sq ft per speaker (relaxed)
  "foreground-music": 64,  // sq ft per speaker (tight - dance floor quality)
  paging: 100,             // sq ft per speaker (speech intelligibility)
  custom: 80,              // sq ft per speaker (moderate default)
};

/**
 * Get minimum speaker count based on room area and program material
 */
export function getMinSpeakersByDensity(
  areaSqFt: number,
  programMaterial: ProgramMaterial
): number {
  const densitySqFt = MIN_SPEAKER_DENSITY[programMaterial.preset];
  return Math.ceil(areaSqFt / densitySqFt);
}

// ============================================================
// AMPLIFIER SIZING
// ============================================================

export const AMP_LOAD_FACTOR = 0.8; // 80% rule for amplifier sizing

// ============================================================
// SNR THRESHOLDS
// ============================================================

export const MIN_RECOMMENDED_SNR_DB = 10; // Minimum signal-to-noise ratio
export const IDEAL_SNR_DB = 15; // Ideal signal-to-noise ratio

// ============================================================
// BACKGROUND NOISE PRESETS
// ============================================================

export interface NoisePresetConfig {
  label: string;
  db: number;
  description: string;
}

export const NOISE_PRESETS: Record<NoisePreset, NoisePresetConfig> = {
  "quiet-office": {
    label: "Quiet Office",
    db: 40,
    description: "Private offices, libraries, recording studios",
  },
  "open-office": {
    label: "Open Office",
    db: 50,
    description: "Open floor plans, co-working spaces",
  },
  retail: {
    label: "Retail Store",
    db: 55,
    description: "Clothing stores, showrooms, galleries",
  },
  restaurant: {
    label: "Restaurant",
    db: 65,
    description: "Casual dining, cafes, food courts",
  },
  "bar-club": {
    label: "Bar / Club",
    db: 75,
    description: "Bars, nightclubs, event venues",
  },
  custom: {
    label: "Custom",
    db: 0,
    description: "Enter a custom noise level",
  },
};

// ============================================================
// PROGRAM MATERIAL PRESETS
// ============================================================

export interface ProgramPresetConfig {
  label: string;
  targetDb: number;
  rangeMin: number;
  rangeMax: number;
  description: string;
}

// CSV Use Case Reference values:
// Background Music: 75 dB - Soft ambient music, easy conversation (3-6 dB above ambient)
// Foreground Music: 85 dB - Music is primary focus, louder atmosphere
// Paging/Speech: 80 dB - Clear voice intelligibility (10-15 dB above ambient)
export const PROGRAM_PRESETS: Record<ProgramMaterialPreset, ProgramPresetConfig> = {
  "background-music": {
    label: "Background Music",
    targetDb: 75,            // CSV: 75 dB
    rangeMin: 72,
    rangeMax: 78,
    description: "Soft ambient music, easy conversation (3-6 dB above ambient)",
  },
  "foreground-music": {
    label: "Foreground Music",
    targetDb: 85,            // CSV: 85 dB
    rangeMin: 82,
    rangeMax: 90,
    description: "Music is primary focus, louder atmosphere",
  },
  paging: {
    label: "Paging / Speech",
    targetDb: 80,            // CSV: 80 dB
    rangeMin: 78,
    rangeMax: 85,
    description: "Clear voice intelligibility (10-15 dB above ambient)",
  },
  custom: {
    label: "Custom Target",
    targetDb: 80,
    rangeMin: 60,
    rangeMax: 100,
    description: "Enter a custom SPL target",
  },
};

// ============================================================
// ZONE COLOR PALETTE
// ============================================================

export const ZONE_COLORS = [
  "#00A3E1", // Sonance Blue (default/first zone)
  "#10B981", // Emerald
  "#F59E0B", // Amber
  "#8B5CF6", // Violet
  "#EC4899", // Pink
  "#06B6D4", // Cyan
  "#F97316", // Orange
  "#6366F1", // Indigo
];

export const getZoneColor = (index: number): string => {
  return ZONE_COLORS[index % ZONE_COLORS.length];
};

// ============================================================
// DEFAULT VALUES
// ============================================================

export const DEFAULT_BACKGROUND_NOISE: BackgroundNoise = {
  preset: "restaurant",
  customDb: 65,
};

export const DEFAULT_PROGRAM_MATERIAL: ProgramMaterial = {
  preset: "background-music",
  customTargetDb: 75,  // CSV: Background Music = 75 dB
};

export const DEFAULT_ROOM_LENGTH_FT = 20;
export const DEFAULT_ROOM_WIDTH_FT = 15;
export const DEFAULT_SPEAKER_HEIGHT_FT = 10;

// ============================================================
// HELPER FUNCTIONS
// ============================================================

/**
 * Get the noise floor in dB from a BackgroundNoise object
 */
export function getNoiseFloorDb(noise: BackgroundNoise): number {
  if (noise.preset === "custom") {
    return noise.customDb ?? 50;
  }
  return NOISE_PRESETS[noise.preset].db;
}

/**
 * Get the target SPL in dB from a ProgramMaterial object
 */
export function getTargetSplDb(material: ProgramMaterial): number {
  if (material.preset === "custom") {
    return material.customTargetDb ?? 80;
  }
  return PROGRAM_PRESETS[material.preset].targetDb;
}

/**
 * Calculate recommended minimum SPL based on noise floor
 * Rule of thumb: Target SPL should be 10-15dB above noise floor
 */
export function getRecommendedMinSplDb(noiseFloorDb: number): number {
  return noiseFloorDb + MIN_RECOMMENDED_SNR_DB;
}

/**
 * Check if SNR is adequate
 */
export function isSnrAdequate(splDb: number, noiseFloorDb: number): boolean {
  return splDb - noiseFloorDb >= MIN_RECOMMENDED_SNR_DB;
}

/**
 * Get SNR status for display
 */
export function getSnrStatus(
  splDb: number,
  noiseFloorDb: number
): { status: "good" | "marginal" | "poor"; message: string } {
  const snr = splDb - noiseFloorDb;

  if (snr >= IDEAL_SNR_DB) {
    return {
      status: "good",
      message: `Excellent clarity (${snr.toFixed(0)} dB above noise)`,
    };
  } else if (snr >= MIN_RECOMMENDED_SNR_DB) {
    return {
      status: "marginal",
      message: `Acceptable clarity (${snr.toFixed(0)} dB above noise)`,
    };
  } else {
    return {
      status: "poor",
      message: `May be masked by noise (only ${snr.toFixed(0)} dB above noise)`,
    };
  }
}
