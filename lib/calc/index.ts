// Re-export all calculation modules
export * from "./geometry";
export * from "./coverage";
export * from "./spl";
export * from "./amplifier";
export * from "./validation";
export * from "./subwoofer";

// Re-export types for convenience
export type {
  Units,
  ListenerPosture,
  Point2D,
  Rectangle,
  Zone,
  SpeakerPlacement,
  ProSpeakerSpecs,
  SubwooferSpecs,
  SubwooferType,
  SubwooferSeries,
  AmplifierType,
  BackgroundNoise,
  ProgramMaterial,
  ZoneResults,
  ProjectResults,
  ProjectWarning,
  CalculatorInputs,
  CalculatorResults,
  RecommendationResult,
} from "../types";

// Re-export constants
export {
  FT_TO_M,
  M_TO_FT,
  EAR_HEIGHT_STANDING_FT,
  EAR_HEIGHT_SEATED_FT,
  COVERAGE_HALF_ANGLE_DEG,
  DEFAULT_DISPERSION_ANGLE_DEG,
  dispersionToHalfAngleRad,
  AMP_LOAD_FACTOR,
  MIN_RECOMMENDED_SNR_DB,
  IDEAL_SNR_DB,
  NOISE_PRESETS,
  PROGRAM_PRESETS,
  ZONE_COLORS,
  getZoneColor,
  DEFAULT_BACKGROUND_NOISE,
  DEFAULT_PROGRAM_MATERIAL,
  getNoiseFloorDb,
  getTargetSplDb,
  getRecommendedMinSplDb,
  isSnrAdequate,
  getSnrStatus,
} from "../constants";

import type {
  CalculatorInputs,
  CalculatorResults,
  ProSpeakerSpecs,
  SubwooferSpecs,
  Zone,
  ZoneResults,
  ProjectResults,
  Rectangle,
  BackgroundNoise,
  ProgramMaterial,
  RecommendationResult,
} from "../types";

import {
  calculateSubwooferQuantity,
  calculateSubwooferAmpPower,
} from "./subwoofer";

import { toFeet, unitLabel as getUnitLabel, createRoomRectangle } from "./geometry";
import {
  getEarHeightFt,
  getVerticalDistanceFt,
  calculateGridLayout,
  generateSpeakerPlacements,
  getTotalSpeakers,
} from "./coverage";
import { analyzeSpl } from "./spl";
import { calculateAmpRequirements, calculateTotalAmpRequirements } from "./amplifier";
import {
  validatePositiveInputs,
  validateSpeakerHeight,
  generateProjectWarnings,
} from "./validation";
import {
  DEFAULT_BACKGROUND_NOISE,
  DEFAULT_PROGRAM_MATERIAL,
  getNoiseFloorDb,
  getTargetSplDb,
} from "../constants";

/**
 * Legacy calculateDesign function - maintains backward compatibility
 */
export function calculateDesign(
  inputs: CalculatorInputs,
  speaker: ProSpeakerSpecs
): CalculatorResults {
  const {
    units,
    roomLength,
    roomWidth,
    speakerHeight,
    listenerPosture,
    selectedTapWatts,
    backgroundNoise,
    programMaterial,
  } = inputs;

  // Convert to feet
  const roomLengthFt = toFeet(roomLength, units);
  const roomWidthFt = toFeet(roomWidth, units);
  const speakerHeightFt = toFeet(speakerHeight, units);

  const earHeightFt = getEarHeightFt(listenerPosture);
  const verticalDistanceFt = getVerticalDistanceFt(speakerHeightFt, listenerPosture);

  // Validate inputs
  const inputValidation = validatePositiveInputs(
    roomLengthFt,
    roomWidthFt,
    speakerHeightFt,
    selectedTapWatts
  );

  if (!inputValidation.valid) {
    return createInvalidResult(earHeightFt, verticalDistanceFt, inputValidation.error!);
  }

  const heightValidation = validateSpeakerHeight(speakerHeightFt, earHeightFt);
  if (!heightValidation.valid) {
    return createInvalidResult(earHeightFt, verticalDistanceFt, heightValidation.error!);
  }

  // Analyze SPL with environment settings
  const noise = backgroundNoise ?? DEFAULT_BACKGROUND_NOISE;
  const program = programMaterial ?? DEFAULT_PROGRAM_MATERIAL;

  // Calculate grid layout (use speaker-specific dispersion angle and program material for density)
  const layout = calculateGridLayout(
    roomLengthFt,
    roomWidthFt,
    verticalDistanceFt,
    speaker.dispersionAngleDeg,
    0.866, // default overlap factor
    program // pass program material for density-based minimum
  );
  const totalSpeakers = getTotalSpeakers(layout);

  // SPL analysis
  const splAnalysis = analyzeSpl(
    speaker,
    selectedTapWatts,
    verticalDistanceFt,
    layout.spacingFt,
    noise,
    program
  );

  // Calculate amplifier requirements
  const ampReqs = calculateAmpRequirements(
    totalSpeakers,
    selectedTapWatts,
    speaker.maxTapWatts
  );

  let subwoofersRequired = 0;
  if (speaker.type !== 'woofer') {
    // Recommendation: 1 sub per 4 speakers
    subwoofersRequired = Math.ceil(totalSpeakers / 4);
  }

  return {
    valid: true,
    earHeightFt,
    verticalDistanceFt,
    rows: layout.rows,
    columns: layout.columns,
    totalSpeakers,
    spacingFt: layout.spacingFt,
    edgeFromLengthFt: layout.edgeFromLengthFt,
    edgeFromWidthFt: layout.edgeFromWidthFt,
    splDirectSelectedTapDb: splAnalysis.splDirectSelectedTap,
    splDirectMaxTapDb: splAnalysis.splDirectMaxTap,
    varianceToEdgeDb: splAnalysis.varianceDb,
    ampPowerSelectedTapW: ampReqs.ampPowerSelectedTap,
    ampPowerMaxTapW: ampReqs.ampPowerMaxTap,
    // New SNR fields
    backgroundNoiseDb: splAnalysis.noiseFloorDb,
    targetSplDb: splAnalysis.targetSplDb,
    signalToNoiseRatio: splAnalysis.snrDb,
    headroomDb: splAnalysis.headroomDb,
    subwoofersRequired,
  };
}

/**
 * Helper to create an invalid result
 */
function createInvalidResult(
  earHeightFt: number,
  verticalDistanceFt: number,
  error: string
): CalculatorResults {
  return {
    valid: false,
    error,
    earHeightFt,
    verticalDistanceFt: Math.max(verticalDistanceFt, 0),
    rows: 0,
    columns: 0,
    totalSpeakers: 0,
    spacingFt: 0,
    edgeFromLengthFt: 0,
    edgeFromWidthFt: 0,
    splDirectSelectedTapDb: 0,
    splDirectMaxTapDb: 0,
    varianceToEdgeDb: 0,
    ampPowerSelectedTapW: 0,
    ampPowerMaxTapW: 0,
  };
}

/**
 * Legacy unit label function
 */
export const unitLabel = getUnitLabel;

/**
 * Legacy unit conversion function
 */
export function convertFtToUnits(valueFt: number, units: "feet" | "meters"): number {
  return units === "feet" ? valueFt : valueFt * 0.3048;
}

/**
 * Calculate results for a single zone
 */
export function calculateZoneResults(
  zone: Zone,
  speaker: ProSpeakerSpecs,
  speakerHeightFt: number,
  listenerPosture: "standing" | "seated",
  defaultNoise: BackgroundNoise,
  defaultProgram: ProgramMaterial,
  subwoofer?: SubwooferSpecs,
  overlapFactor: number = 0.866 // Default to -6dB overlap
): ZoneResults {
  const earHeightFt = getEarHeightFt(listenerPosture);
  const verticalDistanceFt = speakerHeightFt - earHeightFt;

  if (verticalDistanceFt <= 0) {
    return createInvalidZoneResult("Speaker height must be above listener ear height.");
  }

  const noise = zone.backgroundNoise ?? defaultNoise;
  const program = zone.programMaterial ?? defaultProgram;

  // Calculate layout for zone (use speaker-specific dispersion angle, overlap factor, and program material)
  const layout = calculateGridLayout(
    zone.boundary.width,
    zone.boundary.height,
    verticalDistanceFt,
    speaker.dispersionAngleDeg,
    overlapFactor,
    program // pass program material for density-based minimum
  );

  const totalSpeakers = getTotalSpeakers(layout);
  const placements = generateSpeakerPlacements(
    zone.id,
    zone.boundary,
    verticalDistanceFt,
    speaker.dispersionAngleDeg,
    overlapFactor,
    program // pass program material for density-based minimum
  );

  // SPL analysis
  const splAnalysis = analyzeSpl(
    speaker,
    zone.tapWatts,
    verticalDistanceFt,
    layout.spacingFt,
    noise,
    program
  );

  // Amplifier requirements
  const ampReqs = calculateAmpRequirements(
    totalSpeakers,
    zone.tapWatts,
    speaker.maxTapWatts
  );

  // Subwoofer calculations
  let subwoofersRecommended = 0;
  let subwoofersSelected = 0;
  let subwooferAmpPowerW = 0;
  let subwooferModel: string | undefined;

  if (speaker.type !== 'woofer') {
    // Calculate recommended subwoofer quantity using hybrid approach
    // Use ceiling height estimate of speakerHeightFt + 2 (approximate)
    const ceilingHeightFt = speakerHeightFt + 2;
    
    const subQuantity = calculateSubwooferQuantity({
      roomLengthFt: zone.boundary.width,
      roomWidthFt: zone.boundary.height,
      ceilingHeightFt,
      mainSpeakerCount: totalSpeakers,
      programMaterial: program,
      backgroundNoise: noise,
    });
    
    subwoofersRecommended = subQuantity.recommended;
    
    // If a subwoofer is selected for this zone, calculate amp power
    if (subwoofer && zone.subwooferId && zone.subwooferId !== "none") {
      // Use manual quantity override if set, otherwise use recommended
      subwoofersSelected = zone.subwooferQuantity ?? subwoofersRecommended;
      subwooferModel = subwoofer.name;
      
      const subAmpResult = calculateSubwooferAmpPower(
        subwoofer,
        subwoofersSelected,
        zone.subwooferTapWatts
      );
      subwooferAmpPowerW = subAmpResult.totalPowerW;
    }
  }

  // Legacy field
  const subwoofersRequired = subwoofersRecommended;

  return {
    valid: true,
    rows: layout.rows,
    columns: layout.columns,
    totalSpeakers,
    speakerPlacements: placements,
    spacingFt: layout.spacingFt,
    edgeFromLengthFt: layout.edgeFromLengthFt,
    edgeFromWidthFt: layout.edgeFromWidthFt,
    splDirectDb: splAnalysis.splDirectSelectedTap,
    splAtEdgeDb: splAnalysis.splEdgeSelectedTap,
    splAtOverlapDb: splAnalysis.splAtOverlapDb,
    varianceDb: splAnalysis.varianceDb,
    uniformityDb: splAnalysis.uniformityDb,
    splMaxTapDb: splAnalysis.splDirectMaxTap,
    backgroundNoiseDb: splAnalysis.noiseFloorDb,
    targetSplDb: splAnalysis.targetSplDb,
    signalToNoiseRatio: splAnalysis.snrDb,
    headroomDb: splAnalysis.headroomDb,
    ampPowerSelectedTapW: ampReqs.ampPowerSelectedTap,
    ampPowerMaxTapW: ampReqs.ampPowerMaxTap,
    subwoofersRecommended,
    subwoofersSelected,
    subwooferAmpPowerW,
    subwooferModel,
    subwoofersRequired,
  };
}

function createInvalidZoneResult(error: string): ZoneResults {
  return {
    valid: false,
    error,
    rows: 0,
    columns: 0,
    totalSpeakers: 0,
    speakerPlacements: [],
    spacingFt: 0,
    edgeFromLengthFt: 0,
    edgeFromWidthFt: 0,
    splDirectDb: 0,
    splAtEdgeDb: 0,
    splAtOverlapDb: 0,
    varianceDb: 0,
    uniformityDb: 0,
    splMaxTapDb: 0,
    backgroundNoiseDb: 0,
    targetSplDb: 0,
    signalToNoiseRatio: 0,
    headroomDb: 0,
    ampPowerSelectedTapW: 0,
    ampPowerMaxTapW: 0,
    subwoofersRecommended: 0,
    subwoofersSelected: 0,
    subwooferAmpPowerW: 0,
    subwoofersRequired: 0,
  };
}

/**
 * Calculate results for all zones in a project
 */
export function calculateProjectResults(
  zones: Zone[],
  getSpeaker: (id: string) => ProSpeakerSpecs | undefined,
  roomLengthFt: number,
  roomWidthFt: number,
  speakerHeightFt: number,
  listenerPosture: "standing" | "seated",
  defaultNoise: BackgroundNoise,
  defaultProgram: ProgramMaterial,
  getSubwoofer?: (id: string) => SubwooferSpecs | undefined,
  overlapFactor: number = 0.866 // Default to -6dB overlap
): ProjectResults {
  const roomBounds = createRoomRectangle(roomLengthFt, roomWidthFt);
  const zoneResults: Record<string, ZoneResults> = {};

  let totalAmpPowerSelectedTap = 0;
  let totalAmpPowerMaxTap = 0;
  let totalSubwoofers = 0;
  let totalSubwooferAmpPower = 0;

  for (const zone of zones) {
    const speaker = getSpeaker(zone.speakerId);
    if (!speaker) {
      zoneResults[zone.id] = createInvalidZoneResult(`Speaker "${zone.speakerId}" not found.`);
      continue;
    }

    // Get subwoofer if selected
    const subwoofer = zone.subwooferId && zone.subwooferId !== "none" && getSubwoofer
      ? getSubwoofer(zone.subwooferId)
      : undefined;

    const results = calculateZoneResults(
      zone,
      speaker,
      speakerHeightFt,
      listenerPosture,
      defaultNoise,
      defaultProgram,
      subwoofer,
      overlapFactor
    );
    zoneResults[zone.id] = results;

    if (results.valid) {
      totalAmpPowerSelectedTap += results.ampPowerSelectedTapW;
      totalAmpPowerMaxTap += results.ampPowerMaxTapW;
      totalSubwoofers += results.subwoofersSelected;
      totalSubwooferAmpPower += results.subwooferAmpPowerW;
    }
  }

  // Calculate totals
  const totalSpeakers = Object.values(zoneResults).reduce(
    (sum, r) => sum + (r.valid ? r.totalSpeakers : 0),
    0
  );

  // Generate warnings
  const warnings = generateProjectWarnings(
    zones,
    roomBounds,
    Object.fromEntries(
      Object.entries(zoneResults).map(([id, r]) => [
        id,
        { splDirectDb: r.splDirectDb, snrDb: r.signalToNoiseRatio },
      ])
    )
  );

  return {
    zones: zoneResults,
    totalSpeakers,
    totalAmpPowerSelectedTap,
    totalAmpPowerMaxTap,
    totalSubwoofers,
    totalSubwooferAmpPower,
    warnings,
  };
}

/**
 * Legacy getRecommendations function - maintains backward compatibility
 */
export function getRecommendations(
  inputs: CalculatorInputs,
  allSpeakers: ProSpeakerSpecs[]
): RecommendationResult[] {
  const TARGET_SPL_DB = 90;

  const recommendations = allSpeakers.map((speaker, index) => {
    // Calculate using the speaker's Max Tap to see full potential
    const testInputs = { ...inputs, selectedTapWatts: speaker.maxTapWatts };
    const res = calculateDesign(testInputs, speaker);

    let score = 0;
    let reason = "";
    let isViable = true;

    if (!res.valid) {
      isViable = false;
      reason = "Invalid configuration.";
    } else if (res.splDirectMaxTapDb < TARGET_SPL_DB) {
      isViable = false;
      reason = `Max SPL (${res.splDirectMaxTapDb.toFixed(0)}dB) is below target (${TARGET_SPL_DB}dB).`;
    } else {
      // Base score: 100
      score = 100;

      // Penalty for larger size (index 0 is smallest/best)
      score -= index * 10;

      // Bonus for coverage uniformity (less variance is better)
      score += (res.varianceToEdgeDb + 6) * 2;

      reason = "Meets performance targets.";
    }

    // Create a mock ZoneResults for compatibility
    const zoneResults: ZoneResults = {
      valid: res.valid,
      error: res.error,
      rows: res.rows,
      columns: res.columns,
      totalSpeakers: res.totalSpeakers,
      speakerPlacements: [],
      spacingFt: res.spacingFt,
      edgeFromLengthFt: res.edgeFromLengthFt,
      edgeFromWidthFt: res.edgeFromWidthFt,
      splDirectDb: res.splDirectSelectedTapDb,
      splAtEdgeDb: res.splDirectSelectedTapDb + res.varianceToEdgeDb,
      splAtOverlapDb: res.splDirectSelectedTapDb + res.varianceToEdgeDb + 3, // +3dB for summation
      varianceDb: res.varianceToEdgeDb,
      uniformityDb: Math.abs(res.varianceToEdgeDb + 3) / 2, // Approximate
      splMaxTapDb: res.splDirectMaxTapDb,
      backgroundNoiseDb: res.backgroundNoiseDb ?? 0,
      targetSplDb: res.targetSplDb ?? 0,
      signalToNoiseRatio: res.signalToNoiseRatio ?? 0,
      headroomDb: res.headroomDb ?? 0,
      ampPowerSelectedTapW: res.ampPowerSelectedTapW,
      ampPowerMaxTapW: res.ampPowerMaxTapW,
      subwoofersRecommended: res.subwoofersRequired ?? 0,
      subwoofersSelected: 0,
      subwooferAmpPowerW: 0,
      subwoofersRequired: res.subwoofersRequired ?? 0,
    };

    return {
      speakerId: speaker.id,
      results: zoneResults,
      isRecommended: false,
      score: isViable ? score : -1,
      reason,
    };
  });

  // Find best score
  const validRecs = recommendations.filter((r) => r.score > 0);
  if (validRecs.length > 0) {
    validRecs.sort((a, b) => b.score - a.score);
    const bestId = validRecs[0].speakerId;

    recommendations.forEach((r) => {
      if (r.speakerId === bestId) {
        r.isRecommended = true;
        r.reason = "Best balance of size and performance.";
      }
    });
  }

  return recommendations;
}
