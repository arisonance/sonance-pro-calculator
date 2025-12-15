// ============================================================
// JSON-FRIENDLY CATALOG SCHEMA
// ============================================================
// These types are designed for JSON storage/export and match
// the spec from section 2.9 (Speaker catalog schema).

/**
 * Catalog item types - determines usage and coverage capability
 */
export type CatalogItemType = "ceiling" | "pendant" | "sub" | "woofer";

/**
 * Amplifier type for the product
 */
export type CatalogAmplifierType = "70v-100v" | "low-impedance";

/**
 * Series/product line classification
 */
export type CatalogSeries = "professional" | "invisible" | "residential";

/**
 * Frequency response specification
 */
export interface CatalogFrequencyResponse {
  low_hz: number;        // Low frequency cutoff (typically -3dB or -10dB)
  high_hz: number;       // High frequency cutoff
  reference_db?: number; // Reference point (e.g., -3 or -10)
}

/**
 * Physical dimensions (optional)
 */
export interface CatalogDimensions {
  width_in?: number;
  height_in?: number;
  depth_in?: number;
  diameter_in?: number;
}

/**
 * Power handling specifications
 */
export interface CatalogPowerSpecs {
  /** Available transformer tap settings (70V/100V systems) */
  taps_watts?: number[];
  /** Maximum tap setting */
  max_tap_watts?: number;
  /** Program power handling (continuous) */
  program_watts?: number;
  /** Pink noise power handling */
  pink_noise_watts?: number;
  /** Nominal impedance for low-impedance systems */
  impedance_ohms?: number;
  /** Power handling for low-impedance systems */
  power_handling_watts?: number;
}

/**
 * Main catalog item schema - JSON-friendly speaker/subwoofer entry
 * 
 * This schema is designed to:
 * - Be serializable to/from JSON
 * - Support all Sonance Professional and Invisible series products
 * - Enable filtering by coverage capability
 * - Match the spec: model_id, display_name, type, sensitivity_db_1w1m, etc.
 */
export interface CatalogSpeakerItem {
  // ---- Required fields (from spec 2.9) ----
  
  /** Stable unique identifier (e.g., "ps-c63rt") */
  model_id: string;
  
  /** Human-readable display name */
  display_name: string;
  
  /** Product type - determines usage and coverage capability */
  type: CatalogItemType;
  
  /** Sensitivity in dB at 1W/1m (or 2.83V/1m) */
  sensitivity_db_1w1m: number;
  
  // ---- Coverage fields (optional for non-coverage-capable items) ----
  
  /**
   * Coverage/dispersion angle in degrees.
   * Only present for coverage-capable speakers (ceiling, pendant).
   * Items WITHOUT this field should be filtered out of coverage calculations.
   */
  coverage_angle_deg?: number;
  
  /**
   * Maximum SPL at 1m (rated average)
   */
  max_spl_db?: number;
  
  /**
   * Peak SPL at 1m
   */
  peak_spl_db?: number;
  
  // ---- Power fields ----
  
  /**
   * Maximum power in watts.
   * For 70V/100V: highest tap setting.
   * For low-impedance: power handling capacity.
   */
  max_power_w?: number;
  
  /** Detailed power specifications */
  power_specs?: CatalogPowerSpecs;
  
  /** Amplifier type */
  amplifier_type?: CatalogAmplifierType;
  
  // ---- Acoustic details ----
  
  /** Directivity factor Q */
  directivity_q?: number;
  
  /** Directivity index in dB */
  directivity_di_db?: number;
  
  /** Frequency response */
  frequency_response?: CatalogFrequencyResponse;
  
  // ---- Product metadata ----
  
  /** Product series */
  series?: CatalogSeries;
  
  /** Description/notes */
  notes?: string;
  
  /** Image URL for UI display */
  image_url?: string;
  
  /** Mounting depth (for in-ceiling/in-wall) */
  mounting_depth_in?: number;
  
  /** Physical dimensions */
  dimensions?: CatalogDimensions;
  
  /** Weight in pounds */
  weight_lbs?: number;
  
  /** SKU number */
  sku?: string;
}

// ============================================================
// CATALOG FILTERING HELPERS
// ============================================================

/**
 * Check if a catalog item is coverage-capable (can be used in coverage calculations).
 * Items without coverage_angle_deg are NOT coverage-capable (e.g., subwoofers).
 */
export function isCoverageCapable(item: CatalogSpeakerItem): boolean {
  return (
    item.coverage_angle_deg !== undefined &&
    item.coverage_angle_deg > 0 &&
    (item.type === "ceiling" || item.type === "pendant")
  );
}

/**
 * Check if a catalog item is a subwoofer/woofer (bass-only, no coverage)
 */
export function isSubwoofer(item: CatalogSpeakerItem): boolean {
  return item.type === "sub" || item.type === "woofer";
}

/**
 * Check if a catalog item uses 70V/100V transformer taps
 */
export function is70V100V(item: CatalogSpeakerItem): boolean {
  return item.amplifier_type === "70v-100v";
}

/**
 * Check if a catalog item is low-impedance (residential)
 */
export function isLowImpedance(item: CatalogSpeakerItem): boolean {
  return item.amplifier_type === "low-impedance";
}

/**
 * Filter catalog to only coverage-capable items
 */
export function filterCoverageCapable(items: CatalogSpeakerItem[]): CatalogSpeakerItem[] {
  return items.filter(isCoverageCapable);
}

/**
 * Filter catalog to only subwoofers
 */
export function filterSubwoofers(items: CatalogSpeakerItem[]): CatalogSpeakerItem[] {
  return items.filter(isSubwoofer);
}

/**
 * Filter catalog by amplifier type
 */
export function filterByAmplifierType(
  items: CatalogSpeakerItem[],
  amplifierType: CatalogAmplifierType
): CatalogSpeakerItem[] {
  return items.filter((item) => item.amplifier_type === amplifierType);
}

/**
 * Filter catalog by series
 */
export function filterBySeries(
  items: CatalogSpeakerItem[],
  series: CatalogSeries
): CatalogSpeakerItem[] {
  return items.filter((item) => item.series === series);
}

/**
 * Get a catalog item by model_id
 */
export function getCatalogItemById(
  items: CatalogSpeakerItem[],
  modelId: string
): CatalogSpeakerItem | undefined {
  return items.find((item) => item.model_id === modelId);
}
