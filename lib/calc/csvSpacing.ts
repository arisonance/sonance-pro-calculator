// =============================================================================
// CSV SPACING CALCULATOR
// Implements the spacing/layout formulas from Sonance_Spacing_Calculator_Consolidated.csv
// =============================================================================

import { EAR_HEIGHT_STANDING_FT, EAR_HEIGHT_SEATED_FT } from "../constants";
import type { ListenerPosture, Point2D, Rectangle, SpeakerPlacement } from "../types";

// =============================================================================
// CORE TYPES
// =============================================================================

export interface CsvLayoutInput {
  /** Zone/room length in feet */
  zoneLengthFt: number;
  /** Zone/room width in feet */
  zoneWidthFt: number;
  /** Ceiling/speaker height in feet */
  speakerHeightFt: number;
  /** Listener posture (standing = 5.5ft, seated = 3.5ft ear height) */
  listenerPosture: ListenerPosture;
  /** Pendant offset in feet (0 for ceiling speakers) */
  pendantOffsetFt: number;
  /** Speaker dispersion/coverage angle in degrees */
  dispersionAngleDeg: number;
}

export interface CsvLayoutResult {
  /** Distance from speaker to listener ear (feet) */
  listenerDistanceFt: number;
  /** Coverage diameter at ear level (feet) */
  coverageDiameterFt: number;
  /** Coverage area of single speaker (sq ft) */
  coverageAreaSqFt: number;
  /** Speakers needed based on area (rounded estimate) */
  speakersNeeded: number;
  /** Number of speaker rows (across width) */
  rows: number;
  /** Number of speaker columns (along length) */
  columns: number;
  /** Actual speaker count (rows × columns) */
  speakerCount: number;
  /** Display spacing (center-to-center distance) */
  spacingFt: number;
  /** Is the layout valid per CSV rules? */
  layoutValid: boolean;
  /** Validation message */
  validationMessage: string;
}

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

/**
 * Get ear height based on listener posture (CSV values)
 * CSV: Standing = 5.5 ft, Seated = 3.5 ft
 */
function getCsvEarHeightFt(posture: ListenerPosture): number {
  return posture === "standing" ? EAR_HEIGHT_STANDING_FT : EAR_HEIGHT_SEATED_FT;
}

/**
 * Calculate listener distance from speaker to ear level
 * CSV Formula: IF(Position="Standing", Ceiling-5.5, Ceiling-3.5) - Pendant_Offset
 */
export function calculateListenerDistanceFt(
  speakerHeightFt: number,
  posture: ListenerPosture,
  pendantOffsetFt: number = 0
): number {
  const earHeightFt = getCsvEarHeightFt(posture);
  return speakerHeightFt - earHeightFt - pendantOffsetFt;
}

/**
 * Calculate coverage diameter at ear level
 * CSV Formula: ROUND(TAN(RADIANS(Angle)/2) × Distance × 2, 2)
 */
export function calculateCoverageDiameterFt(
  dispersionAngleDeg: number,
  listenerDistanceFt: number
): number {
  const halfAngleRad = (dispersionAngleDeg / 2) * (Math.PI / 180);
  const diameter = Math.tan(halfAngleRad) * listenerDistanceFt * 2;
  return Math.round(diameter * 100) / 100; // Round to 2 decimal places
}

/**
 * Calculate coverage area of a single speaker
 * CSV Formula: ROUND(PI() × (Diameter/2)², 2)
 */
export function calculateCoverageAreaSqFt(coverageDiameterFt: number): number {
  const radius = coverageDiameterFt / 2;
  const area = Math.PI * radius * radius;
  return Math.round(area * 100) / 100; // Round to 2 decimal places
}

/**
 * Calculate speakers needed based on room area
 * CSV Formula: MAX(1, ROUND((Length × Width) / Coverage_Area, 0))
 */
export function calculateSpeakersNeeded(
  zoneLengthFt: number,
  zoneWidthFt: number,
  coverageAreaSqFt: number
): number {
  if (coverageAreaSqFt <= 0) return 1;
  const needed = Math.round((zoneLengthFt * zoneWidthFt) / coverageAreaSqFt);
  return Math.max(1, needed);
}

/**
 * Calculate speaker rows (across width dimension)
 * CSV Formula: CEILING(Width / (Diameter × 0.9), 1)
 */
export function calculateRows(zoneWidthFt: number, coverageDiameterFt: number): number {
  if (coverageDiameterFt <= 0) return 1;
  const rows = Math.ceil(zoneWidthFt / (coverageDiameterFt * 0.9));
  return Math.max(1, rows);
}

/**
 * Calculate speaker columns (along length dimension)
 * CSV Formula: CEILING(Length / (Diameter × 0.9), 1)
 */
export function calculateColumns(zoneLengthFt: number, coverageDiameterFt: number): number {
  if (coverageDiameterFt <= 0) return 1;
  const columns = Math.ceil(zoneLengthFt / (coverageDiameterFt * 0.9));
  return Math.max(1, columns);
}

/**
 * Calculate display spacing (center-to-center)
 * CSV Formula: ROUND(Diameter × 0.8, 2)
 */
export function calculateSpacingFt(coverageDiameterFt: number): number {
  const spacing = coverageDiameterFt * 0.8;
  return Math.round(spacing * 100) / 100;
}

/**
 * Validate layout per CSV rules
 * CSV Formula: IF(Length/Cols ≤ Diam×0.9 AND Width/Rows ≤ Diam×0.9, "✓ Valid", "⚠ Spacing exceeds")
 */
export function validateLayout(
  zoneLengthFt: number,
  zoneWidthFt: number,
  rows: number,
  columns: number,
  coverageDiameterFt: number
): { valid: boolean; message: string } {
  const maxSpacing = coverageDiameterFt * 0.9;
  const actualLengthSpacing = zoneLengthFt / columns;
  const actualWidthSpacing = zoneWidthFt / rows;

  if (actualLengthSpacing <= maxSpacing && actualWidthSpacing <= maxSpacing) {
    return { valid: true, message: "✓ Valid" };
  }

  return { valid: false, message: "⚠ Spacing exceeds coverage" };
}

// =============================================================================
// MAIN LAYOUT CALCULATOR
// =============================================================================

/**
 * Calculate complete CSV-based layout for a zone
 * Implements all formulas from the CSV Spacing Calculator section
 */
export function calculateCsvLayout(input: CsvLayoutInput): CsvLayoutResult {
  const {
    zoneLengthFt,
    zoneWidthFt,
    speakerHeightFt,
    listenerPosture,
    pendantOffsetFt,
    dispersionAngleDeg,
  } = input;

  // Step 1: Calculate listener distance
  const listenerDistanceFt = calculateListenerDistanceFt(
    speakerHeightFt,
    listenerPosture,
    pendantOffsetFt
  );

  // Handle invalid distance (speaker below ear level)
  if (listenerDistanceFt <= 0) {
    return {
      listenerDistanceFt: 0,
      coverageDiameterFt: 0,
      coverageAreaSqFt: 0,
      speakersNeeded: 0,
      rows: 0,
      columns: 0,
      speakerCount: 0,
      spacingFt: 0,
      layoutValid: false,
      validationMessage: "Speaker must be above listener ear level",
    };
  }

  // Step 2: Calculate coverage diameter
  const coverageDiameterFt = calculateCoverageDiameterFt(dispersionAngleDeg, listenerDistanceFt);

  // Step 3: Calculate coverage area
  const coverageAreaSqFt = calculateCoverageAreaSqFt(coverageDiameterFt);

  // Step 4: Calculate speakers needed (estimate)
  const speakersNeeded = calculateSpeakersNeeded(zoneLengthFt, zoneWidthFt, coverageAreaSqFt);

  // Step 5: Calculate grid layout
  const rows = calculateRows(zoneWidthFt, coverageDiameterFt);
  const columns = calculateColumns(zoneLengthFt, coverageDiameterFt);
  const speakerCount = rows * columns;

  // Step 6: Calculate display spacing
  const spacingFt = calculateSpacingFt(coverageDiameterFt);

  // Step 7: Validate layout
  const validation = validateLayout(zoneLengthFt, zoneWidthFt, rows, columns, coverageDiameterFt);

  return {
    listenerDistanceFt,
    coverageDiameterFt,
    coverageAreaSqFt,
    speakersNeeded,
    rows,
    columns,
    speakerCount,
    spacingFt,
    layoutValid: validation.valid,
    validationMessage: validation.message,
  };
}

// =============================================================================
// SPEAKER PLACEMENT GENERATION
// =============================================================================

/**
 * Generate speaker placement positions for a zone based on CSV layout
 * Uses cell-centered approach: speakers evenly distributed with equal margins
 */
export function generateCsvSpeakerPlacements(
  zoneId: string,
  zoneBoundary: Rectangle,
  layout: CsvLayoutResult
): SpeakerPlacement[] {
  const { rows, columns, coverageDiameterFt } = layout;
  const placements: SpeakerPlacement[] = [];

  if (rows <= 0 || columns <= 0) {
    return placements;
  }

  // Calculate actual spacing in each dimension based on zone size and grid
  // This ensures speakers are evenly distributed within the zone
  const spacingLengthFt = zoneBoundary.width / columns;
  const spacingWidthFt = zoneBoundary.height / rows;

  // Edge offset = half the spacing (centers speakers in their cells)
  const edgeFromLengthFt = spacingLengthFt / 2;
  const edgeFromWidthFt = spacingWidthFt / 2;

  // Coverage radius for display
  const coverageRadiusFt = coverageDiameterFt / 2;

  let speakerIndex = 0;

  for (let col = 0; col < columns; col++) {
    const x = zoneBoundary.x + edgeFromLengthFt + col * spacingLengthFt;

    for (let row = 0; row < rows; row++) {
      const y = zoneBoundary.y + edgeFromWidthFt + row * spacingWidthFt;

      placements.push({
        id: `${zoneId}-speaker-${speakerIndex}`,
        zoneId,
        position: { x, y },
        coverageRadius: coverageRadiusFt,
      });

      speakerIndex++;
    }
  }

  return placements;
}

/**
 * Get actual spacing between speakers in each dimension
 * Returns the spacing values used for placement generation
 */
export function getActualSpacing(
  zoneBoundary: Rectangle,
  layout: CsvLayoutResult
): { spacingLengthFt: number; spacingWidthFt: number; edgeFromLengthFt: number; edgeFromWidthFt: number } {
  const { rows, columns } = layout;

  if (rows <= 0 || columns <= 0) {
    return {
      spacingLengthFt: 0,
      spacingWidthFt: 0,
      edgeFromLengthFt: 0,
      edgeFromWidthFt: 0,
    };
  }

  const spacingLengthFt = zoneBoundary.width / columns;
  const spacingWidthFt = zoneBoundary.height / rows;

  return {
    spacingLengthFt,
    spacingWidthFt,
    edgeFromLengthFt: spacingLengthFt / 2,
    edgeFromWidthFt: spacingWidthFt / 2,
  };
}

