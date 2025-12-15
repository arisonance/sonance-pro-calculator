// Re-export all calculation modules
export * from "./geometry";
export * from "./coverage";
export * from "./spl";
export * from "./amplifier";
export * from "./validation";
export * from "./subwoofer";
// Note: acoustics.ts has conflicting exports with spl.ts - import directly if needed
// export * from "./acoustics";
export * from "./csvSpacing";
export * from "./csvPower";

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
  TapMode,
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
  SpeakerPlacement,
  ListenerPosture,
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
  getCoverageRadiusFt,
} from "./coverage";
import { analyzeSpl } from "./spl";
import { calculateAmpRequirements } from "./amplifier";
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

// CSV calculation imports
import {
  calculateCsvLayout,
  generateCsvSpeakerPlacements,
  getActualSpacing,
  type CsvLayoutResult,
} from "./csvSpacing";
import {
  calculateCsvFullAnalysis,
} from "./csvPower";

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

  // Calculate grid layout using CSV math
  const csvLayout = calculateCsvLayout({
    zoneLengthFt: roomLengthFt,
    zoneWidthFt: roomWidthFt,
    speakerHeightFt,
    listenerPosture,
    pendantOffsetFt: 0,
    dispersionAngleDeg: speaker.dispersionAngleDeg,
  });

  const totalSpeakers = csvLayout.speakerCount;

  // SPL analysis using CSV math
  const targetSplDb = getTargetSplDb(program);
  const noiseFloorDb = getNoiseFloorDb(noise);

  const csvAnalysis = calculateCsvFullAnalysis({
    targetSplDb,
    sensitivityDb: speaker.sensitivityDb,
    listenerDistanceFt: csvLayout.listenerDistanceFt,
    speakerCount: totalSpeakers,
    availableTaps: speaker.tapsWatts,
    maxPowerWatts: speaker.maxTapWatts,
    ambientNoiseDb: noiseFloorDb,
    manualTapWatts: selectedTapWatts,
  });

  // Calculate amplifier requirements
  const ampReqs = calculateAmpRequirements(
    totalSpeakers,
    csvAnalysis.selectedTapWatts,
    speaker.maxTapWatts
  );

  let subwoofersRequired = 0;
  if (speaker.type !== 'woofer') {
    subwoofersRequired = Math.ceil(totalSpeakers / 4);
  }

  return {
    valid: true,
    earHeightFt,
    verticalDistanceFt: csvLayout.listenerDistanceFt,
    rows: csvLayout.rows,
    columns: csvLayout.columns,
    totalSpeakers,
    spacingFt: csvLayout.spacingFt,
    edgeFromLengthFt: csvLayout.coverageDiameterFt / 2,
    edgeFromWidthFt: csvLayout.coverageDiameterFt / 2,
    splDirectSelectedTapDb: csvAnalysis.splSingleSpeakerDb,
    splDirectMaxTapDb: csvAnalysis.maxSplTotalDb,
    varianceToEdgeDb: 0, // CSV doesn't calculate variance the same way
    ampPowerSelectedTapW: ampReqs.ampPowerSelectedTap,
    ampPowerMaxTapW: ampReqs.ampPowerMaxTap,
    backgroundNoiseDb: noiseFloorDb,
    targetSplDb,
    signalToNoiseRatio: csvAnalysis.snrDb,
    headroomDb: csvAnalysis.splHeadroomDb,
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
 * Calculate results for a single zone using CSV math
 * 
 * This function implements the formulas from Sonance_Spacing_Calculator_Consolidated.csv
 * as the primary calculation engine.
 */
export function calculateZoneResults(
  zone: Zone,
  speaker: ProSpeakerSpecs,
  speakerHeightFt: number,
  listenerPosture: ListenerPosture,
  defaultNoise: BackgroundNoise,
  defaultProgram: ProgramMaterial,
  subwoofer?: SubwooferSpecs,
  _overlapFactor: number = 0.866 // Kept for API compatibility but not used in CSV mode
): ZoneResults {
  const noise = zone.backgroundNoise ?? defaultNoise;
  const program = zone.programMaterial ?? defaultProgram;
  
  // Get pendant offset (0 for ceiling speakers)
  const pendantOffsetFt = zone.pendantOffsetFt ?? 0;

  // =========================================================================
  // STEP 1: CSV Layout Calculation
  // =========================================================================
  const csvLayout = calculateCsvLayout({
    zoneLengthFt: zone.boundary.width,   // Note: boundary.width = length
    zoneWidthFt: zone.boundary.height,    // boundary.height = width
    speakerHeightFt,
    listenerPosture,
    pendantOffsetFt,
    dispersionAngleDeg: speaker.dispersionAngleDeg,
  });

  // Handle invalid layout (speaker below ear level)
  if (!csvLayout.layoutValid && csvLayout.listenerDistanceFt <= 0) {
    return createInvalidZoneResult("Speaker must be above listener ear level.");
  }

  const totalSpeakers = csvLayout.speakerCount;

  // =========================================================================
  // STEP 2: Generate Speaker Placements
  // =========================================================================
  const speakerPlacements = generateCsvSpeakerPlacements(
    zone.id,
    zone.boundary,
    csvLayout
  );

  // Get actual spacing values for the zone
  const actualSpacing = getActualSpacing(zone.boundary, csvLayout);

  // =========================================================================
  // STEP 3: CSV Power & SPL Calculation
  // =========================================================================
  const targetSplDb = getTargetSplDb(program);
  const noiseFloorDb = getNoiseFloorDb(noise);

  // Determine tap mode and manual tap value
  const tapMode = zone.tapMode ?? "auto";
  const manualTapWatts = tapMode === "manual" ? zone.tapWatts : undefined;

  const csvAnalysis = calculateCsvFullAnalysis({
    targetSplDb,
    sensitivityDb: speaker.sensitivityDb,
    listenerDistanceFt: csvLayout.listenerDistanceFt,
    speakerCount: totalSpeakers,
    availableTaps: speaker.tapsWatts,
    maxPowerWatts: speaker.maxTapWatts,
    ambientNoiseDb: noiseFloorDb,
    manualTapWatts,
  });

  // =========================================================================
  // STEP 4: Amplifier Requirements
  // =========================================================================
  const ampReqs = calculateAmpRequirements(
    totalSpeakers,
    csvAnalysis.selectedTapWatts,
    speaker.maxTapWatts
  );

  // =========================================================================
  // STEP 5: Subwoofer Calculations
  // =========================================================================
  let subwoofersRecommended = 0;
  let subwoofersSelected = 0;
  let subwooferAmpPowerW = 0;
  let subwooferModel: string | undefined;

  if (speaker.type !== 'woofer') {
    const subQuantity = calculateSubwooferQuantity({
      roomLengthFt: zone.boundary.width,
      roomWidthFt: zone.boundary.height,
      ceilingHeightFt: speakerHeightFt,
      mainSpeakerCount: totalSpeakers,
      programMaterial: program,
      backgroundNoise: noise,
    });
    
    subwoofersRecommended = subQuantity.recommended;
    
    if (subwoofer && zone.subwooferId && zone.subwooferId !== "none") {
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

  // =========================================================================
  // STEP 6: Build Complete Results
  // =========================================================================
  return {
    valid: true,
    
    // Layout (CSV)
    rows: csvLayout.rows,
    columns: csvLayout.columns,
    totalSpeakers,
    speakerPlacements,
    
    // Coverage (CSV)
    spacingFt: csvLayout.spacingFt,
    edgeFromLengthFt: actualSpacing.edgeFromLengthFt,
    edgeFromWidthFt: actualSpacing.edgeFromWidthFt,
    listenerDistanceFt: csvLayout.listenerDistanceFt,
    coverageDiameterFt: csvLayout.coverageDiameterFt,
    coverageAreaSqFt: csvLayout.coverageAreaSqFt,
    layoutValid: csvLayout.layoutValid,
    layoutValidationMessage: csvLayout.validationMessage,
    
    // SPL (CSV)
    splDirectDb: csvAnalysis.splSingleSpeakerDb,
    splAtEdgeDb: csvAnalysis.splSingleSpeakerDb - 3, // Approximate edge drop
    splAtOverlapDb: csvAnalysis.splSingleSpeakerDb,  // At overlap, speakers sum
    varianceDb: -3, // Approximate variance
    uniformityDb: 1.5, // Approximate uniformity
    splMaxTapDb: csvAnalysis.maxSplTotalDb,
    splSingleSpeakerDb: csvAnalysis.splSingleSpeakerDb,
    
    // Signal-to-noise (CSV)
    backgroundNoiseDb: noiseFloorDb,
    targetSplDb,
    signalToNoiseRatio: csvAnalysis.snrDb,
    headroomDb: csvAnalysis.splHeadroomDb,
    
    // Power (CSV)
    requiredTapWatts: csvAnalysis.requiredTapWatts,
    recommendedTapWatts: csvAnalysis.recommendedTapWatts,
    selectedTapWatts: csvAnalysis.selectedTapWatts,
    tapMode: csvAnalysis.tapMode,
    powerValidation: csvAnalysis.powerValidation,
    powerPercentage: csvAnalysis.powerPercentage,
    ampPowerSelectedTapW: ampReqs.ampPowerSelectedTap,
    ampPowerMaxTapW: ampReqs.ampPowerMaxTap,
    
    // Subwoofers
    subwoofersRecommended,
    subwoofersSelected,
    subwooferAmpPowerW,
    subwooferModel,
    subwoofersRequired: subwoofersRecommended,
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
    listenerDistanceFt: 0,
    coverageDiameterFt: 0,
    coverageAreaSqFt: 0,
    layoutValid: false,
    layoutValidationMessage: error,
    splDirectDb: 0,
    splAtEdgeDb: 0,
    splAtOverlapDb: 0,
    varianceDb: 0,
    uniformityDb: 0,
    splMaxTapDb: 0,
    splSingleSpeakerDb: 0,
    backgroundNoiseDb: 0,
    targetSplDb: 0,
    signalToNoiseRatio: 0,
    headroomDb: 0,
    requiredTapWatts: 0,
    recommendedTapWatts: 0,
    selectedTapWatts: 0,
    tapMode: "auto",
    powerValidation: "",
    powerPercentage: 0,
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
  listenerPosture: ListenerPosture,
  defaultNoise: BackgroundNoise,
  defaultProgram: ProgramMaterial,
  getSubwoofer?: (id: string) => SubwooferSpecs | undefined,
  overlapFactor: number = 0.866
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

  const totalSpeakers = Object.values(zoneResults).reduce(
    (sum, r) => sum + (r.valid ? r.totalSpeakers : 0),
    0
  );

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
      score = 100;
      score -= index * 10;
      score += (res.varianceToEdgeDb + 6) * 2;
      reason = "Meets performance targets.";
    }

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
      listenerDistanceFt: res.verticalDistanceFt,
      coverageDiameterFt: 0,
      coverageAreaSqFt: 0,
      layoutValid: res.valid,
      layoutValidationMessage: res.valid ? "✓ Valid" : (res.error ?? "Invalid"),
      splDirectDb: res.splDirectSelectedTapDb,
      splAtEdgeDb: res.splDirectSelectedTapDb + res.varianceToEdgeDb,
      splAtOverlapDb: res.splDirectSelectedTapDb + res.varianceToEdgeDb + 3,
      varianceDb: res.varianceToEdgeDb,
      uniformityDb: Math.abs(res.varianceToEdgeDb + 3) / 2,
      splMaxTapDb: res.splDirectMaxTapDb,
      splSingleSpeakerDb: res.splDirectSelectedTapDb,
      backgroundNoiseDb: res.backgroundNoiseDb ?? 0,
      targetSplDb: res.targetSplDb ?? 0,
      signalToNoiseRatio: res.signalToNoiseRatio ?? 0,
      headroomDb: res.headroomDb ?? 0,
      requiredTapWatts: 0,
      recommendedTapWatts: res.ampPowerSelectedTapW,
      selectedTapWatts: res.ampPowerSelectedTapW,
      tapMode: "manual",
      powerValidation: "✓ OK",
      powerPercentage: 0,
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
