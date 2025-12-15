import type { Point2D, Rectangle, SpeakerPlacement, ListenerPosture, ProgramMaterial } from "../types";
import {
  COVERAGE_HALF_ANGLE_RAD,
  EAR_HEIGHT_STANDING_FT,
  EAR_HEIGHT_SEATED_FT,
  DEFAULT_DISPERSION_ANGLE_DEG,
  DEFAULT_COVERAGE_MODE,
  dispersionToHalfAngleRad,
  getOverlapFactor,
  MAX_EFFECTIVE_COVERAGE_RADIUS_FT,
  getMinSpeakersByDensity,
  type CoverageMode,
} from "../constants";

/**
 * Get ear height based on listener posture
 */
export function getEarHeightFt(posture: ListenerPosture): number {
  return posture === "standing" ? EAR_HEIGHT_STANDING_FT : EAR_HEIGHT_SEATED_FT;
}

/**
 * Calculate vertical distance from speaker to listener ear
 */
export function getVerticalDistanceFt(
  speakerHeightFt: number,
  posture: ListenerPosture
): number {
  const earHeightFt = getEarHeightFt(posture);
  return speakerHeightFt - earHeightFt;
}

/**
 * Calculate coverage radius based on vertical distance and coverage angle
 * @param verticalDistanceFt - Distance from speaker to listener ear height
 * @param dispersionAngleDeg - Total dispersion cone angle in degrees (optional, defaults to 90°)
 */
export function getCoverageRadiusFt(
  verticalDistanceFt: number,
  dispersionAngleDeg: number = DEFAULT_DISPERSION_ANGLE_DEG
): number {
  const halfAngleRad = dispersionToHalfAngleRad(dispersionAngleDeg);
  return verticalDistanceFt * Math.tan(halfAngleRad);
}

/**
 * Calculate optimal speaker spacing based on coverage and overlap factor
 * 
 * Base formula: Spacing = 2 × Height × tan(θ/2)
 * With overlap:  Spacing = 2 × Height × tan(θ/2) × overlapFactor
 * 
 * @param verticalDistanceFt - Distance from speaker to listener ear height
 * @param dispersionAngleDeg - Total dispersion cone angle in degrees
 * @param overlapFactor - Spacing multiplier (1.0 = edge-to-edge, 0.866 = -6dB overlap)
 */
export function getOptimalSpacingFt(
  verticalDistanceFt: number,
  dispersionAngleDeg: number = DEFAULT_DISPERSION_ANGLE_DEG,
  overlapFactor: number = 0.866 // Default to -6dB overlap (industry standard)
): number {
  const edgeToEdgeSpacing = 2 * getCoverageRadiusFt(verticalDistanceFt, dispersionAngleDeg);
  return edgeToEdgeSpacing * overlapFactor;
}

/**
 * Calculate speaker grid layout for a rectangular zone
 */
export interface GridLayout {
  rows: number;
  columns: number;
  spacingFt: number;           // Primary spacing (for backward compatibility, uses length)
  spacingLengthFt: number;     // Actual spacing between rows (along length dimension)
  spacingWidthFt: number;      // Actual spacing between columns (along width dimension)
  edgeFromLengthFt: number;
  edgeFromWidthFt: number;
  coverageRadiusFt: number;
  dispersionAngleDeg: number;
  overlapFactor: number;
}

/**
 * Calculate speaker grid layout for a rectangular zone
 * 
 * Uses a multi-constraint approach that considers:
 * 1. Geometric coverage based on speaker dispersion and height
 * 2. Maximum practical coverage radius (industry limit ~12ft)
 * 3. Minimum speaker density based on program material
 * 
 * The final speaker count is the MAXIMUM of these constraints to ensure
 * adequate coverage quality for the application.
 * 
 * @param zoneLengthFt - Zone length in feet
 * @param zoneWidthFt - Zone width in feet
 * @param verticalDistanceFt - Distance from speaker to ear level
 * @param dispersionAngleDeg - Speaker dispersion angle
 * @param overlapFactor - Coverage overlap factor (1.0 = edge-to-edge, 0.866 = -6dB overlap)
 * @param programMaterial - Optional program material for density-based minimum
 */
export function calculateGridLayout(
  zoneLengthFt: number,
  zoneWidthFt: number,
  verticalDistanceFt: number,
  dispersionAngleDeg: number = DEFAULT_DISPERSION_ANGLE_DEG,
  overlapFactor: number = 0.866, // Default to -6dB overlap
  programMaterial?: ProgramMaterial
): GridLayout {
  // Calculate raw geometric coverage radius
  const rawCoverageRadiusFt = getCoverageRadiusFt(verticalDistanceFt, dispersionAngleDeg);
  
  // Cap coverage radius at practical maximum (high ceilings shouldn't mean fewer speakers)
  const coverageRadiusFt = Math.min(rawCoverageRadiusFt, MAX_EFFECTIVE_COVERAGE_RADIUS_FT);
  
  // Apply overlap factor to spacing calculation
  const spacingFt = 2 * coverageRadiusFt * overlapFactor;

  // Calculate rows (along length) and columns (along width)
  // Use Math.ceil to ensure full coverage (more conservative than Math.round)
  const rowsFloat = zoneLengthFt / spacingFt;
  const columnsFloat = zoneWidthFt / spacingFt;

  let rows = Math.max(1, Math.ceil(rowsFloat - 0.1)); // -0.1 to avoid ceiling 1.01 to 2
  let columns = Math.max(1, Math.ceil(columnsFloat - 0.1));

  // Apply minimum speaker density constraint if program material is provided
  if (programMaterial) {
    const areaSqFt = zoneLengthFt * zoneWidthFt;
    const minSpeakersByDensity = getMinSpeakersByDensity(areaSqFt, programMaterial);
    const currentTotal = rows * columns;
    
    // If density requires more speakers, adjust the grid
    if (minSpeakersByDensity > currentTotal) {
      // Distribute the additional speakers proportionally to room aspect ratio
      const aspectRatio = zoneLengthFt / zoneWidthFt;
      const targetTotal = minSpeakersByDensity;
      
      // Find best grid that meets or exceeds minimum
      // Try to match aspect ratio while meeting minimum count
      const idealColumns = Math.sqrt(targetTotal / aspectRatio);
      const idealRows = targetTotal / idealColumns;
      
      columns = Math.max(columns, Math.ceil(idealColumns));
      rows = Math.max(rows, Math.ceil(idealRows));
      
      // Ensure we meet minimum (might slightly exceed due to grid constraints)
      while (rows * columns < minSpeakersByDensity) {
        if (zoneLengthFt >= zoneWidthFt) {
          rows++;
        } else {
          columns++;
        }
      }
    }
  }

  // Calculate actual spacing for each dimension based on final grid
  // For N speakers in a dimension D, the spacing between them is D / (N) if we want
  // equal margins on both ends (cell-centered approach)
  // But for proper centering: spacing = D / (N-1) when N > 1, with edge = (D - (N-1)*spacing) / 2
  
  // Calculate spacing between speakers (distance from one speaker to the next)
  let spacingLengthFt: number;
  let spacingWidthFt: number;
  
  if (rows > 1) {
    // Distribute speakers evenly: edge + (rows-1)*spacing + edge = zoneLengthFt
    // For uniform distribution: spacing = zoneLengthFt / rows, edge = spacing/2
    spacingLengthFt = zoneLengthFt / rows;
  } else {
    spacingLengthFt = zoneLengthFt; // Single speaker, spacing is zone length
  }
  
  if (columns > 1) {
    spacingWidthFt = zoneWidthFt / columns;
  } else {
    spacingWidthFt = zoneWidthFt; // Single speaker, spacing is zone width
  }

  // Calculate edge distances for centering (half the spacing from edge to first speaker)
  const edgeFromLengthFt = rows === 1 ? zoneLengthFt / 2 : spacingLengthFt / 2;
  const edgeFromWidthFt = columns === 1 ? zoneWidthFt / 2 : spacingWidthFt / 2;

  return {
    rows,
    columns,
    spacingFt: spacingLengthFt, // Primary spacing for backward compatibility
    spacingLengthFt,
    spacingWidthFt,
    edgeFromLengthFt,
    edgeFromWidthFt,
    coverageRadiusFt,
    dispersionAngleDeg,
    overlapFactor,
  };
}

/**
 * Generate speaker placement positions for a rectangular zone
 */
export function generateSpeakerPlacements(
  zoneId: string,
  zoneBoundary: Rectangle,
  verticalDistanceFt: number,
  dispersionAngleDeg: number = DEFAULT_DISPERSION_ANGLE_DEG,
  overlapFactor: number = 0.866, // Default to -6dB overlap
  programMaterial?: ProgramMaterial
): SpeakerPlacement[] {
  const layout = calculateGridLayout(
    zoneBoundary.width,
    zoneBoundary.height,
    verticalDistanceFt,
    dispersionAngleDeg,
    overlapFactor,
    programMaterial
  );

  const placements: SpeakerPlacement[] = [];
  let speakerIndex = 0;

  for (let r = 0; r < layout.rows; r++) {
    // Use spacingLengthFt for row increments (along length/x dimension)
    const x = zoneBoundary.x + layout.edgeFromLengthFt + r * layout.spacingLengthFt;

    for (let c = 0; c < layout.columns; c++) {
      // Use spacingWidthFt for column increments (along width/y dimension)
      const y = zoneBoundary.y + layout.edgeFromWidthFt + c * layout.spacingWidthFt;

      placements.push({
        id: `${zoneId}-speaker-${speakerIndex}`,
        zoneId,
        position: { x, y },
        coverageRadius: layout.coverageRadiusFt,
      });

      speakerIndex++;
    }
  }

  return placements;
}

/**
 * Calculate total speaker count for a grid layout
 */
export function getTotalSpeakers(layout: GridLayout): number {
  return layout.rows * layout.columns;
}

/**
 * Check if a zone is large enough to have at least one speaker
 */
export function isZoneViable(
  zoneLengthFt: number,
  zoneWidthFt: number,
  minDimensionFt: number = 2
): boolean {
  return zoneLengthFt >= minDimensionFt && zoneWidthFt >= minDimensionFt;
}
