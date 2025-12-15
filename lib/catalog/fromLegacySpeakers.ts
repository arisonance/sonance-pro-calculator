// ============================================================
// MAPPER: Legacy ProInCeilingSpeaker -> CatalogSpeakerItem
// ============================================================
// Maps existing data/speakers.ts entries into the new JSON-friendly
// catalog schema while preserving all original data.

import type { ProInCeilingSpeaker } from "@/data/speakers";
import type {
  CatalogSpeakerItem,
  CatalogItemType,
  CatalogPowerSpecs,
  CatalogFrequencyResponse,
} from "./types";

/**
 * Map a legacy ProInCeilingSpeaker to the new CatalogSpeakerItem schema.
 * 
 * Mapping rules:
 * - id -> model_id
 * - name -> display_name
 * - type: "woofer" -> "woofer", otherwise -> "ceiling"
 * - sensitivityDb -> sensitivity_db_1w1m
 * - dispersionAngleDeg -> coverage_angle_deg (coverage-capable)
 * - All other fields preserved in appropriate locations
 */
export function mapLegacySpeaker(speaker: ProInCeilingSpeaker): CatalogSpeakerItem {
  // Determine catalog item type
  const catalogType: CatalogItemType = speaker.type === "woofer" ? "woofer" : "ceiling";
  
  // Build power specs
  const powerSpecs: CatalogPowerSpecs = {
    taps_watts: speaker.tapsWatts,
    max_tap_watts: speaker.maxTapWatts,
    program_watts: speaker.powerCapacity?.programWatts,
    pink_noise_watts: speaker.powerCapacity?.pinkNoiseWatts,
  };
  
  // Build frequency response if available
  let frequencyResponse: CatalogFrequencyResponse | undefined;
  if (speaker.frequencyRange) {
    frequencyResponse = {
      low_hz: speaker.frequencyRange.low3dB,
      high_hz: speaker.frequencyRange.high3dB,
      reference_db: -3, // These are -3dB points
    };
  }
  
  // Build the catalog item
  const catalogItem: CatalogSpeakerItem = {
    // Required fields
    model_id: speaker.id,
    display_name: speaker.name,
    type: catalogType,
    sensitivity_db_1w1m: speaker.sensitivityDb,
    
    // Coverage fields - only for coverage-capable types
    // Woofers are NOT coverage-capable (omnidirectional LF only)
    coverage_angle_deg: catalogType !== "woofer" ? speaker.dispersionAngleDeg : undefined,
    max_spl_db: speaker.ratedMaxSplDb,
    peak_spl_db: speaker.peakSplDb,
    
    // Power fields
    max_power_w: speaker.maxTapWatts,
    power_specs: powerSpecs,
    amplifier_type: "70v-100v", // All Pro series are 70V/100V
    
    // Acoustic details
    directivity_q: speaker.directivityQ,
    directivity_di_db: speaker.directivityDI,
    frequency_response: frequencyResponse,
    
    // Product metadata
    series: "professional",
    notes: speaker.description,
    image_url: speaker.imageUrl || undefined,
  };
  
  return catalogItem;
}

/**
 * Map all legacy speakers to the new catalog schema.
 * Returns an array of CatalogSpeakerItem with coverage-capable items
 * properly marked (woofers excluded from coverage calculations).
 */
export function mapLegacySpeakers(speakers: ProInCeilingSpeaker[]): CatalogSpeakerItem[] {
  return speakers.map(mapLegacySpeaker);
}
