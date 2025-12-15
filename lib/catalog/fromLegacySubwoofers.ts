// ============================================================
// MAPPER: Legacy SubwooferSpecs -> CatalogSpeakerItem
// ============================================================
// Maps existing data/subwoofers.ts entries into the new JSON-friendly
// catalog schema. Subwoofers are explicitly marked as NOT coverage-capable.

import type { SubwooferSpecs } from "@/data/subwoofers";
import type {
  CatalogSpeakerItem,
  CatalogItemType,
  CatalogAmplifierType,
  CatalogSeries,
  CatalogPowerSpecs,
  CatalogFrequencyResponse,
  CatalogDimensions,
} from "./types";

/**
 * Map a legacy SubwooferSpecs to the new CatalogSpeakerItem schema.
 * 
 * IMPORTANT: Subwoofers are NOT coverage-capable. They do NOT have
 * coverage_angle_deg set, which means they will be filtered out of
 * coverage calculations (mitigates the sub-breaks-coverage-math risk).
 * 
 * Mapping rules:
 * - id -> model_id
 * - name -> display_name
 * - type: always "sub" (unified subwoofer type)
 * - sensitivityDb -> sensitivity_db_1w1m
 * - NO coverage_angle_deg (subwoofers are not coverage-capable)
 */
export function mapLegacySubwoofer(subwoofer: SubwooferSpecs): CatalogSpeakerItem {
  // All subwoofers map to "sub" type regardless of original type
  const catalogType: CatalogItemType = "sub";
  
  // Map amplifier type
  const amplifierType: CatalogAmplifierType =
    subwoofer.amplifierType === "70v-100v" ? "70v-100v" : "low-impedance";
  
  // Map series
  const series: CatalogSeries =
    subwoofer.series === "professional" ? "professional" : "residential";
  
  // Build power specs based on amplifier type
  const powerSpecs: CatalogPowerSpecs = {
    taps_watts: subwoofer.tapsWatts,
    max_tap_watts: subwoofer.maxTapWatts,
    impedance_ohms: subwoofer.impedanceOhms,
    power_handling_watts: subwoofer.powerHandlingWatts,
  };
  
  // Build frequency response
  const frequencyResponse: CatalogFrequencyResponse = {
    low_hz: subwoofer.frequencyResponseHz.low,
    high_hz: subwoofer.frequencyResponseHz.high,
  };
  
  // Build dimensions if available
  let dimensions: CatalogDimensions | undefined;
  if (subwoofer.dimensions) {
    dimensions = {
      width_in: subwoofer.dimensions.widthIn,
      height_in: subwoofer.dimensions.heightIn,
      depth_in: subwoofer.dimensions.depthIn,
    };
  }
  
  // Build the catalog item
  // NOTE: coverage_angle_deg is intentionally NOT set for subwoofers
  const catalogItem: CatalogSpeakerItem = {
    // Required fields
    model_id: subwoofer.id,
    display_name: subwoofer.name,
    type: catalogType,
    sensitivity_db_1w1m: subwoofer.sensitivityDb,
    
    // Coverage fields - INTENTIONALLY OMITTED for subwoofers
    // Subwoofers are NOT coverage-capable and should be filtered
    // out of any coverage/spacing calculations
    // coverage_angle_deg: undefined (not set)
    
    max_spl_db: subwoofer.ratedMaxSplDb,
    
    // Power fields
    max_power_w: subwoofer.maxTapWatts ?? subwoofer.powerHandlingWatts,
    power_specs: powerSpecs,
    amplifier_type: amplifierType,
    
    // Frequency response
    frequency_response: frequencyResponse,
    
    // Product metadata
    series: series,
    notes: subwoofer.description,
    dimensions: dimensions,
    weight_lbs: subwoofer.weightLbs,
  };
  
  return catalogItem;
}

/**
 * Map all legacy subwoofers to the new catalog schema.
 * All items are marked as NOT coverage-capable (no coverage_angle_deg).
 */
export function mapLegacySubwoofers(subwoofers: SubwooferSpecs[]): CatalogSpeakerItem[] {
  return subwoofers.map(mapLegacySubwoofer);
}

/**
 * Get a combined catalog from both speakers and subwoofers.
 * Useful for building a unified product catalog.
 */
export function buildCombinedCatalog(
  speakerItems: CatalogSpeakerItem[],
  subwooferItems: CatalogSpeakerItem[]
): CatalogSpeakerItem[] {
  return [...speakerItems, ...subwooferItems];
}
