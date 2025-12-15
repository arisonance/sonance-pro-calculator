// ============================================================
// UNITS & BASIC TYPES
// ============================================================

export type Units = "feet" | "meters";
export type ListenerPosture = "standing" | "seated";

// ============================================================
// GEOMETRY TYPES
// ============================================================

export interface Point2D {
  x: number; // Always stored in feet internally
  y: number;
}

export interface Rectangle {
  x: number; // top-left corner x (feet)
  y: number; // top-left corner y (feet)
  width: number; // feet
  height: number; // feet
}

// ============================================================
// ENVIRONMENT TYPES
// ============================================================

export type NoisePreset =
  | "quiet-office"
  | "open-office"
  | "retail"
  | "restaurant"
  | "bar-club"
  | "custom";

export interface BackgroundNoise {
  preset: NoisePreset;
  customDb?: number; // Only used when preset is "custom"
}

export type ProgramMaterialPreset =
  | "background-music"
  | "foreground-music"
  | "paging"
  | "custom";

export interface ProgramMaterial {
  preset: ProgramMaterialPreset;
  customTargetDb?: number; // Only when preset is "custom"
}

// ============================================================
// SPEAKER TYPES
// ============================================================

export interface FrequencyRange {
  low3dB: number;      // -3dB low frequency (Hz)
  high3dB: number;     // -3dB high frequency (Hz)
  low10dB: number;     // -10dB low frequency (Hz)
  high10dB: number;    // -10dB high frequency (Hz)
}

export interface PowerCapacity {
  programWatts: number;   // Continuous program power
  pinkNoiseWatts: number; // Continuous pink noise power
}

export interface ProSpeakerSpecs {
  id: string;
  name: string;
  description?: string;
  sensitivityDb: number;       // 1W/1m (2.83V sensitivity)
  ratedMaxSplDb: number;       // max SPL at 1m (average)
  peakSplDb?: number;          // peak SPL at 1m
  maxTapWatts: number;
  tapsWatts: number[];
  dispersionAngleDeg: number;  // Nominal coverage angle in degrees
  directivityQ?: number;       // Directivity factor Q
  directivityDI?: number;      // Directivity index in dB
  frequencyRange?: FrequencyRange;
  powerCapacity?: PowerCapacity;
  type?: 'coaxial' | 'woofer' | 'pendant';  // Added pendant type
}

// ============================================================
// SUBWOOFER TYPES
// ============================================================

export type SubwooferType = 'bandpass' | 'in-ceiling' | 'in-wall';
export type SubwooferSeries = 'professional' | 'invisible';
export type AmplifierType = '70v-100v' | 'low-impedance';

export interface SubwooferSpecs {
  id: string;
  name: string;
  series: SubwooferSeries;
  type: SubwooferType;
  description?: string;
  
  // Acoustic specs
  sensitivityDb: number;
  ratedMaxSplDb: number;
  frequencyResponseHz: {
    low: number;
    high: number;
  };
  
  // Amplifier configuration
  amplifierType: AmplifierType;
  
  // For 70V/100V (professional series)
  tapsWatts?: number[];
  maxTapWatts?: number;
  
  // For low-impedance (residential)
  impedanceOhms?: number;
  powerHandlingWatts?: number;
  
  // Physical
  dimensions?: {
    widthIn: number;
    heightIn: number;
    depthIn: number;
  };
  weightLbs?: number;
}

// ============================================================
// POSITION OVERRIDES (Manual drag adjustments)
// ============================================================

export interface SpeakerPositionOverride {
  speakerIndex: number; // Index in the auto-calculated array
  position: Point2D;
}

export interface SubwooferPositionOverride {
  subwooferIndex: number;
  position: Point2D;
}

// ============================================================
// ZONE TYPES
// ============================================================

/** Tap selection mode: auto uses CSV-calculated recommended tap */
export type TapMode = "auto" | "manual";

export interface Zone {
  id: string;
  name: string;
  color: string; // Hex color for visual differentiation

  // Zone boundary (rectangle within room for MVP)
  boundary: Rectangle;

  // Zone-specific settings
  speakerId: string;
  tapWatts: number;               // Manual tap setting (used when tapMode="manual")
  tapMode?: TapMode;              // "auto" (default) or "manual" - controls whether to use recommended tap
  pendantOffsetFt?: number;       // Pendant drop distance in feet (0 for ceiling speakers)

  // Subwoofer settings (optional - "none" means no subwoofer)
  subwooferId?: string;           // undefined or "none" = no subwoofer
  subwooferTapWatts?: number;     // For 70V/100V subwoofers
  subwooferQuantity?: number;     // Manual override (undefined = use recommended)

  // Environment settings (optional - falls back to project defaults)
  programMaterial?: ProgramMaterial;
  backgroundNoise?: BackgroundNoise;

  // Manual position overrides (from drag-and-drop)
  speakerOverrides?: SpeakerPositionOverride[];
  subwooferOverrides?: SubwooferPositionOverride[];
}

// ============================================================
// PROJECT STATE
// ============================================================

// Coverage mode type (matches constants.ts)
export type CoverageMode = "edge-to-edge" | "overlap-6db" | "overlap-3db";

export interface ProjectState {
  // Display settings
  units: Units;
  listenerPosture: ListenerPosture;
  speakerHeight: number; // In current units

  // Coverage calculation settings
  coverageMode: CoverageMode; // Controls speaker spacing overlap

  // Room dimensions (rectangular for MVP)
  roomLength: number; // In current units
  roomWidth: number; // In current units

  // Default environment settings (used when zone doesn't specify)
  defaultProgramMaterial: ProgramMaterial;
  defaultBackgroundNoise: BackgroundNoise;

  // Zones (at least 1 - whole room is default zone if none specified)
  zones: Zone[];

  // Active selection state (UI only)
  activeZoneId: string | null;
}

// ============================================================
// SPEAKER PLACEMENT
// ============================================================

export interface SpeakerPlacement {
  id: string;
  zoneId: string;
  position: Point2D; // Center position in feet
  coverageRadius: number; // feet
}

// ============================================================
// CALCULATION RESULTS
// ============================================================

export interface ZoneResults {
  valid: boolean;
  error?: string;

  // Layout
  rows: number;
  columns: number;
  totalSpeakers: number;
  speakerPlacements: SpeakerPlacement[];

  // Coverage (CSV fields)
  spacingFt: number;
  edgeFromLengthFt: number;
  edgeFromWidthFt: number;
  listenerDistanceFt: number;         // CSV: distance from speaker to ear
  coverageDiameterFt: number;         // CSV: coverage width at ear level
  coverageAreaSqFt: number;           // CSV: floor area covered by one speaker
  layoutValid: boolean;               // CSV: layout validation result
  layoutValidationMessage: string;    // CSV: validation message

  // SPL (CSV fields)
  splDirectDb: number;                // CSV: SPL Single Speaker
  splAtEdgeDb: number;
  splAtOverlapDb: number;             // SPL at overlap point (with speaker summation)
  varianceDb: number;
  uniformityDb: number;               // ± dB uniformity (accounts for summation)
  splMaxTapDb: number;                // CSV: Max SPL Total
  splSingleSpeakerDb: number;         // CSV: SPL from single speaker at distance

  // Signal-to-noise (CSV fields)
  backgroundNoiseDb: number;          // CSV: Ambient Noise
  targetSplDb: number;                // CSV: Target SPL
  signalToNoiseRatio: number;         // CSV: Signal-to-Noise Ratio
  headroomDb: number;                 // CSV: SPL Headroom

  // Power (CSV fields)
  requiredTapWatts: number;           // CSV: Required Tap Setting (exact)
  recommendedTapWatts: number;        // CSV: Recommended Tap (with headroom + cap)
  selectedTapWatts: number;           // Actual tap used (auto or manual)
  tapMode: "auto" | "manual";         // Which mode is active
  powerValidation: string;            // CSV: Power Validation message
  powerPercentage: number;            // Percentage of max power
  ampPowerSelectedTapW: number;
  ampPowerMaxTapW: number;

  // Subwoofer results
  subwoofersRecommended: number;      // Calculated recommended quantity
  subwoofersSelected: number;         // User-selected or calculated
  subwooferAmpPowerW: number;         // Total subwoofer amp power (for 70V/100V)
  subwooferModel?: string;            // Name of selected subwoofer
  
  // Legacy field (kept for compatibility)
  subwoofersRequired: number;
}

export interface ProjectResults {
  zones: Record<string, ZoneResults>;

  // Totals
  totalSpeakers: number;
  totalAmpPowerSelectedTap: number;
  totalAmpPowerMaxTap: number;

  // Subwoofer totals
  totalSubwoofers: number;
  totalSubwooferAmpPower: number;

  // Warnings
  warnings: ProjectWarning[];
}

export interface ProjectWarning {
  type: "low-snr" | "insufficient-spl" | "zone-overlap" | "zone-gap";
  zoneId?: string;
  message: string;
  severity: "info" | "warning" | "error";
}

// ============================================================
// RECOMMENDATION TYPES
// ============================================================

export interface RecommendationResult {
  speakerId: string;
  results: ZoneResults;
  isRecommended: boolean;
  score: number;
  reason: string;
}

// ============================================================
// CALCULATOR INPUTS (Legacy compatibility)
// ============================================================

export interface CalculatorInputs {
  units: Units;
  roomLength: number;
  roomWidth: number;
  speakerHeight: number;
  listenerPosture: ListenerPosture;
  selectedTapWatts: number;
  // New environment fields
  backgroundNoise?: BackgroundNoise;
  programMaterial?: ProgramMaterial;
}

// ============================================================
// CALCULATOR RESULTS (Legacy compatibility)
// ============================================================

export interface CalculatorResults {
  valid: boolean;
  error?: string;

  earHeightFt: number;
  verticalDistanceFt: number;

  rows: number;
  columns: number;
  totalSpeakers: number;

  spacingFt: number;
  edgeFromLengthFt: number;
  edgeFromWidthFt: number;

  splDirectSelectedTapDb: number;
  splDirectMaxTapDb: number;
  varianceToEdgeDb: number;

  ampPowerSelectedTapW: number;
  ampPowerMaxTapW: number;

  // New SNR fields
  backgroundNoiseDb?: number;
  targetSplDb?: number;
  signalToNoiseRatio?: number;
  headroomDb?: number;

  subwoofersRequired?: number;
}
