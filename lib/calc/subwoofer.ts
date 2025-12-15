// ============================================================
// SUBWOOFER CALCULATION MODULE
// ============================================================

import type { SubwooferSpecs, ProgramMaterial, BackgroundNoise } from "../types";
import { getTargetSplDb } from "../constants";

// ============================================================
// CONSTANTS
// ============================================================

/**
 * Room volume (cubic feet) per subwoofer baseline
 * Larger rooms need more subs for even bass distribution
 */
export const ROOM_VOLUME_PER_SUB_CUFT = 3000;

/**
 * Main speakers per subwoofer baseline
 * More speakers = more bass augmentation needed
 */
export const SPEAKERS_PER_SUBWOOFER = 4;

/**
 * Target SPL threshold for high-output adjustment
 * Above this, we add extra subwoofers
 */
export const HIGH_SPL_THRESHOLD_DB = 85;

/**
 * Amp load factor for subwoofer power calculations (same as main speakers)
 */
export const SUB_AMP_LOAD_FACTOR = 0.8;

// ============================================================
// SUBWOOFER QUANTITY CALCULATION
// ============================================================

export interface SubwooferCalcInputs {
  roomLengthFt: number;
  roomWidthFt: number;
  ceilingHeightFt: number;
  mainSpeakerCount: number;
  programMaterial: ProgramMaterial;
  backgroundNoise: BackgroundNoise;
}

export interface SubwooferQuantityResult {
  recommended: number;
  volumeFactor: number;
  speakerFactor: number;
  splAdjustment: number;
  roomVolumeCuFt: number;
  reasoning: string;
}

/**
 * Calculate recommended subwoofer quantity using hybrid approach:
 * 1. Room volume factor - larger rooms need more subs
 * 2. Speaker ratio factor - more speakers need more bass support
 * 3. SPL adjustment - high-output scenarios need extra bass headroom
 */
export function calculateSubwooferQuantity(
  inputs: SubwooferCalcInputs
): SubwooferQuantityResult {
  const {
    roomLengthFt,
    roomWidthFt,
    ceilingHeightFt,
    mainSpeakerCount,
    programMaterial,
  } = inputs;

  // Calculate room volume
  const roomVolumeCuFt = roomLengthFt * roomWidthFt * ceilingHeightFt;

  // Factor 1: Room volume based calculation
  // 1 subwoofer per ~3000 cubic feet
  const volumeFactor = Math.ceil(roomVolumeCuFt / ROOM_VOLUME_PER_SUB_CUFT);

  // Factor 2: Speaker ratio based calculation
  // 1 subwoofer per 4 main speakers
  const speakerFactor = Math.ceil(mainSpeakerCount / SPEAKERS_PER_SUBWOOFER);

  // Factor 3: SPL-based adjustment
  // Add extra subwoofers for high-output scenarios
  const targetSpl = getTargetSplDb(programMaterial);
  let splAdjustment = 0;
  
  if (targetSpl >= HIGH_SPL_THRESHOLD_DB) {
    // For foreground music / bar-club: add 1 extra sub per 2000 cu ft
    splAdjustment = Math.ceil(roomVolumeCuFt / 2000) - volumeFactor;
    splAdjustment = Math.max(0, splAdjustment); // Don't go negative
  }

  // Final calculation: take the greater of volume and speaker factors, plus SPL adjustment
  const baseLine = Math.max(volumeFactor, speakerFactor);
  const recommended = Math.max(1, baseLine + splAdjustment);

  // Build reasoning string
  const reasonParts: string[] = [];
  if (volumeFactor >= speakerFactor) {
    reasonParts.push(`Room volume (${roomVolumeCuFt.toLocaleString()} cu ft) suggests ${volumeFactor} sub(s)`);
  } else {
    reasonParts.push(`${mainSpeakerCount} main speakers suggest ${speakerFactor} sub(s)`);
  }
  if (splAdjustment > 0) {
    reasonParts.push(`+${splAdjustment} for high-output (${targetSpl} dB target)`);
  }

  return {
    recommended,
    volumeFactor,
    speakerFactor,
    splAdjustment,
    roomVolumeCuFt,
    reasoning: reasonParts.join("; "),
  };
}

// ============================================================
// SUBWOOFER AMPLIFIER POWER CALCULATION
// ============================================================

export interface SubwooferAmpResult {
  totalPowerW: number;
  perSubPowerW: number;
  is70V100V: boolean;
}

/**
 * Calculate amplifier power requirements for subwoofers
 * 
 * For 70V/100V systems: Sum of tap settings
 * For low-impedance: Based on power handling (typically need amp rated at 1.5x RMS)
 */
export function calculateSubwooferAmpPower(
  subwoofer: SubwooferSpecs,
  quantity: number,
  selectedTapWatts?: number
): SubwooferAmpResult {
  if (subwoofer.amplifierType === "70v-100v") {
    // 70V/100V calculation - sum of tap settings
    const tapWatts = selectedTapWatts ?? subwoofer.maxTapWatts ?? 60;
    const totalPowerW = quantity * tapWatts;
    
    return {
      totalPowerW,
      perSubPowerW: tapWatts,
      is70V100V: true,
    };
  } else {
    // Low-impedance calculation
    // Each sub needs its own amp channel or dedicated amp
    // Recommend amp power at 1.5x the sub's power handling
    const powerHandling = subwoofer.powerHandlingWatts ?? 200;
    const recommendedAmpPower = Math.ceil(powerHandling * 1.5);
    
    return {
      totalPowerW: quantity * recommendedAmpPower,
      perSubPowerW: recommendedAmpPower,
      is70V100V: false,
    };
  }
}

// ============================================================
// SUBWOOFER PLACEMENT RECOMMENDATIONS
// ============================================================

export type SubwooferPlacementStrategy = 
  | "corners"           // Place in room corners for maximum bass coupling
  | "distributed"       // Distribute evenly across the room
  | "front-loaded"      // Concentrate near front/stage area
  | "rear-loaded"       // Concentrate near back/rear area
  | "mid-wall"          // Place along mid-wall positions
  | "under-seating";    // Under booths/banquettes (for PS-S210SUBT)

export interface PlacementRecommendation {
  strategy: SubwooferPlacementStrategy;
  description: string;
}

/**
 * Get placement recommendation based on subwoofer type and quantity
 */
export function getPlacementRecommendation(
  subwoofer: SubwooferSpecs,
  quantity: number
): PlacementRecommendation {
  // PS-S210SUBT is designed for under-seating installation
  if (subwoofer.id === "ps-s210subt") {
    return {
      strategy: "under-seating",
      description: "Mount under booths, banquettes, or stages for hidden bass. Position port toward listening area.",
    };
  }

  // In-ceiling woofers should be distributed
  if (subwoofer.type === "in-ceiling") {
    return {
      strategy: "distributed",
      description: "Distribute evenly across ceiling, typically one per zone or coverage area.",
    };
  }

  // In-wall woofers - corners for single, distributed for multiple
  if (subwoofer.type === "in-wall") {
    if (quantity <= 2) {
      return {
        strategy: "corners",
        description: "Place in opposing corners for maximum bass coupling and even coverage.",
      };
    }
    return {
      strategy: "distributed",
      description: "Distribute along walls for even bass coverage throughout the space.",
    };
  }

  // Default: bandpass/surface mount
  if (quantity === 1) {
    return {
      strategy: "front-loaded",
      description: "Position near the primary listening area or front of room.",
    };
  }
  
  if (quantity <= 4) {
    return {
      strategy: "corners",
      description: "Place in room corners for maximum bass output and coupling.",
    };
  }

  return {
    strategy: "distributed",
    description: "Distribute evenly around the room perimeter for consistent bass coverage.",
  };
}

// ============================================================
// FREQUENCY CROSSOVER RECOMMENDATION
// ============================================================

export interface CrossoverRecommendation {
  frequencyHz: number;
  description: string;
  driverSizeInches?: number;
}

/**
 * Extract driver size in inches from a speaker name
 * Examples: "PS-C43RT" → 4, "PS-C63RT" → 6.5, "PS-C83RT" → 8
 */
export function extractDriverSizeInches(speakerName?: string): number | undefined {
  if (!speakerName) return undefined;
  
  // Match patterns like "C43", "C63", "C83" or explicit inch notation "4\"", "6.5\""
  const patterns = [
    /C(\d)(\d)R/i,                    // PS-C43RT → 4, PS-C63RT → 6, PS-C83RT → 8
    /(\d+(?:\.\d+)?)\s*["''″]/,       // 4", 6.5"
    /(\d+(?:\.\d+)?)\s*(?:in|inch)/i, // 4 inch, 6.5in
  ];
  
  for (const pattern of patterns) {
    const match = speakerName.match(pattern);
    if (match) {
      // For C43/C63/C83 pattern, first digit is the size
      if (pattern === patterns[0] && match[1]) {
        const firstDigit = parseInt(match[1], 10);
        // C63 = 6.5", C43 = 4"
        if (match[2] === '3') {
          return firstDigit === 6 ? 6.5 : firstDigit;
        }
        return firstDigit;
      }
      return parseFloat(match[1]);
    }
  }
  
  return undefined;
}

/**
 * Get recommended crossover frequency based on subwoofer AND main speaker specs
 * 
 * The crossover frequency should be based on:
 * 1. Main speaker driver size (smaller drivers need higher crossover)
 * 2. Subwoofer's high frequency limit (don't exceed 80% of sub's HF)
 * 
 * Industry guidelines:
 * - 4" drivers: 100-120 Hz crossover
 * - 6.5" drivers: 80-100 Hz crossover  
 * - 8"+ drivers: 60-80 Hz crossover
 */
export function getCrossoverRecommendation(
  subwoofer: SubwooferSpecs,
  mainSpeakerName?: string
): CrossoverRecommendation {
  const subHighFreq = subwoofer.frequencyResponseHz.high;
  const maxSubCrossover = Math.round((subHighFreq * 0.8) / 10) * 10; // 80% of sub's HF limit
  
  // Extract driver size from main speaker name
  const driverSizeInches = extractDriverSizeInches(mainSpeakerName) ?? 6.5; // Default to 6.5"
  
  // Determine recommended crossover based on main speaker driver size
  let recommendedHz: number;
  let sizeDescription: string;
  
  if (driverSizeInches <= 4) {
    // Small 4" drivers need higher crossover - they can't reproduce low bass
    recommendedHz = 120;
    sizeDescription = `4" main speakers need higher crossover to avoid distortion`;
  } else if (driverSizeInches <= 5) {
    // 5" drivers
    recommendedHz = 100;
    sizeDescription = `5" main speakers - balanced crossover point`;
  } else if (driverSizeInches <= 6.5) {
    // 6-6.5" drivers - most common
    recommendedHz = 90;
    sizeDescription = `6.5" main speakers - standard commercial crossover`;
  } else if (driverSizeInches <= 8) {
    // 8" drivers can go lower
    recommendedHz = 80;
    sizeDescription = `8" main speakers can handle lower frequencies`;
  } else {
    // 10"+ drivers
    recommendedHz = 60;
    sizeDescription = `Large main speakers - low crossover for seamless blend`;
  }
  
  // Don't exceed subwoofer's capability
  const finalFrequencyHz = Math.min(recommendedHz, maxSubCrossover);
  
  // Build description
  let description = sizeDescription;
  if (finalFrequencyHz < recommendedHz) {
    description += `. Limited by subwoofer response (${subHighFreq}Hz max)`;
  }
  
  return {
    frequencyHz: finalFrequencyHz,
    description,
    driverSizeInches,
  };
}

// ============================================================
// COMPLETE SUBWOOFER ANALYSIS
// ============================================================

export interface SubwooferAnalysis {
  subwoofer: SubwooferSpecs;
  quantity: SubwooferQuantityResult;
  ampPower: SubwooferAmpResult;
  placement: PlacementRecommendation;
  crossover: CrossoverRecommendation;
}

/**
 * Perform complete subwoofer analysis for a zone
 */
export function analyzeSubwooferRequirements(
  subwoofer: SubwooferSpecs,
  roomLengthFt: number,
  roomWidthFt: number,
  ceilingHeightFt: number,
  mainSpeakerCount: number,
  programMaterial: ProgramMaterial,
  backgroundNoise: BackgroundNoise,
  selectedTapWatts?: number,
  mainSpeakerName?: string
): SubwooferAnalysis {
  const quantity = calculateSubwooferQuantity({
    roomLengthFt,
    roomWidthFt,
    ceilingHeightFt,
    mainSpeakerCount,
    programMaterial,
    backgroundNoise,
  });

  const ampPower = calculateSubwooferAmpPower(
    subwoofer,
    quantity.recommended,
    selectedTapWatts
  );

  const placement = getPlacementRecommendation(subwoofer, quantity.recommended);
  const crossover = getCrossoverRecommendation(subwoofer, mainSpeakerName);

  return {
    subwoofer,
    quantity,
    ampPower,
    placement,
    crossover,
  };
}

