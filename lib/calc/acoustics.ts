// =============================================================================
// ROOM ACOUSTICS ENGINE
// Real SPL calculations based on Sonance speaker specifications
// =============================================================================

import type { ProSpeakerSpecs, Point2D, SpeakerPlacement, ListenerPosture } from "../types";
import { FT_TO_M, EAR_HEIGHT_STANDING_FT, EAR_HEIGHT_SEATED_FT } from "../constants";

// =============================================================================
// CONSTANTS
// =============================================================================

/** Speed of sound in air at 20°C (meters per second) */
export const SPEED_OF_SOUND_MPS = 343;

/** Reference distance for SPL measurements (1 meter) */
export const REFERENCE_DISTANCE_M = 1;

/** Minimum distance to prevent divide-by-zero (meters) */
export const MIN_DISTANCE_M = 0.1;

/**
 * Incoherent source summation constant
 * Two equal incoherent (random phase) sources add +3dB
 * Formula: 10 * log10(2) ≈ 3.01 dB
 */
export const INCOHERENT_SUM_DB = 3.01;

// =============================================================================
// CORE SPL CALCULATIONS
// =============================================================================

/**
 * Calculate SPL at 1 meter for a given power and sensitivity
 *
 * For 70V/100V systems with transformer taps:
 * SPL(1m) = Sensitivity + 10 * log10(Power)
 *
 * @param sensitivityDb - Speaker sensitivity at 1W/1m (or 2.83V/1m for 8Ω)
 * @param powerWatts - Applied power in watts
 * @param maxSplDb - Maximum rated SPL (caps the result)
 */
export function calculateSpl1m(
  sensitivityDb: number,
  powerWatts: number,
  maxSplDb: number
): number {
  if (powerWatts <= 0) return 0;
  const spl = sensitivityDb + 10 * Math.log10(powerWatts);
  return Math.min(spl, maxSplDb);
}

/**
 * Calculate SPL at a given distance using inverse square law
 *
 * Formula: SPL(d) = SPL(1m) - 20 * log10(d)
 *
 * This is for free-field conditions. In real rooms, the direct sound
 * follows this law, while reverberant field adds additional energy.
 *
 * @param spl1m - SPL at 1 meter reference distance
 * @param distanceMeters - Distance from source in meters
 */
export function calculateSplAtDistance(spl1m: number, distanceMeters: number): number {
  const distance = Math.max(distanceMeters, MIN_DISTANCE_M);
  return spl1m - 20 * Math.log10(distance / REFERENCE_DISTANCE_M);
}

/**
 * Calculate off-axis attenuation based on angle and speaker directivity
 *
 * Uses a smooth cosine-based roll-off model that approximates real speaker behavior:
 * - 0° (on-axis): 0 dB attenuation
 * - Coverage angle edge (e.g., ±60°): -6 dB attenuation
 * - 90°: Significant roll-off
 * - 180° (rear): Maximum attenuation
 *
 * @param angleFromAxisDeg - Angle from speaker axis in degrees (0 = on-axis)
 * @param coverageAngleDeg - Speaker's rated coverage angle (e.g., 120°)
 * @param directivityQ - Speaker's directivity factor (higher = more directional)
 */
export function calculateOffAxisAttenuation(
  angleFromAxisDeg: number,
  coverageAngleDeg: number,
  directivityQ: number = 6.5
): number {
  const absAngle = Math.abs(angleFromAxisDeg);

  // Convert to radians
  const angleRad = (absAngle * Math.PI) / 180;
  const halfCoverageRad = ((coverageAngleDeg / 2) * Math.PI) / 180;

  // For angles within the coverage cone, use smooth roll-off
  if (absAngle <= coverageAngleDeg / 2) {
    // At the edge of coverage, we want approximately -6dB
    // Use cosine-weighted attenuation
    const normalizedAngle = angleRad / halfCoverageRad;
    // Smooth roll-off: 0 dB at center, -6 dB at edge
    return -6 * Math.pow(normalizedAngle, 1.5);
  }

  // Beyond coverage angle, rapid roll-off based on directivity
  const beyondEdge = absAngle - (coverageAngleDeg / 2);
  const rolloffPerDegree = 0.15 + (directivityQ - 2) * 0.02;
  const additionalAttenuation = beyondEdge * rolloffPerDegree;

  // -6 dB at edge plus additional roll-off
  return -6 - additionalAttenuation;
}

/**
 * Calculate 3D distance between speaker and listener position
 *
 * @param speakerPos - Speaker X,Y position in feet
 * @param speakerHeightFt - Speaker height (ceiling) in feet
 * @param listenerPos - Listener X,Y position in feet
 * @param listenerHeightFt - Listener ear height in feet
 */
export function calculate3DDistance(
  speakerPos: Point2D,
  speakerHeightFt: number,
  listenerPos: Point2D,
  listenerHeightFt: number
): number {
  const dx = listenerPos.x - speakerPos.x;
  const dy = listenerPos.y - speakerPos.y;
  const dz = speakerHeightFt - listenerHeightFt;

  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/**
 * Calculate angle from speaker axis to listener
 *
 * For in-ceiling speakers pointing downward, the axis is vertical.
 * The angle is measured from straight down (0°) to horizontal (90°).
 *
 * @param speakerPos - Speaker X,Y position in feet
 * @param speakerHeightFt - Speaker height in feet
 * @param listenerPos - Listener X,Y position in feet
 * @param listenerHeightFt - Listener ear height in feet
 */
export function calculateAngleFromAxis(
  speakerPos: Point2D,
  speakerHeightFt: number,
  listenerPos: Point2D,
  listenerHeightFt: number
): number {
  const dx = listenerPos.x - speakerPos.x;
  const dy = listenerPos.y - speakerPos.y;
  const horizontalDistance = Math.sqrt(dx * dx + dy * dy);
  const verticalDistance = speakerHeightFt - listenerHeightFt;

  // Angle from vertical (0° = directly below speaker)
  const angleRad = Math.atan2(horizontalDistance, verticalDistance);
  return (angleRad * 180) / Math.PI;
}

// =============================================================================
// SPEAKER SPL CONTRIBUTION
// =============================================================================

export interface SpeakerContribution {
  speakerId: string;
  distanceFt: number;
  distanceM: number;
  angleFromAxisDeg: number;
  spl1m: number;
  splAtDistance: number;
  offAxisAttenuation: number;
  finalSpl: number;
}

/**
 * Calculate SPL contribution from a single speaker at a listener position
 */
export function calculateSpeakerContribution(
  speaker: ProSpeakerSpecs,
  speakerPos: Point2D,
  speakerHeightFt: number,
  tapWatts: number,
  listenerPos: Point2D,
  listenerHeightFt: number
): SpeakerContribution {
  // Calculate 3D distance
  const distanceFt = calculate3DDistance(
    speakerPos,
    speakerHeightFt,
    listenerPos,
    listenerHeightFt
  );
  const distanceM = distanceFt * FT_TO_M;

  // Calculate angle from speaker axis
  const angleFromAxisDeg = calculateAngleFromAxis(
    speakerPos,
    speakerHeightFt,
    listenerPos,
    listenerHeightFt
  );

  // Calculate SPL at 1 meter for this power tap
  const spl1m = calculateSpl1m(
    speaker.sensitivityDb,
    tapWatts,
    speaker.ratedMaxSplDb
  );

  // Apply inverse square law
  const splAtDistance = calculateSplAtDistance(spl1m, distanceM);

  // Apply off-axis attenuation
  const offAxisAttenuation = calculateOffAxisAttenuation(
    angleFromAxisDeg,
    speaker.dispersionAngleDeg,
    speaker.directivityQ ?? 6.5
  );

  const finalSpl = splAtDistance + offAxisAttenuation;

  return {
    speakerId: speaker.id,
    distanceFt,
    distanceM,
    angleFromAxisDeg,
    spl1m,
    splAtDistance,
    offAxisAttenuation,
    finalSpl,
  };
}

// =============================================================================
// MULTIPLE SPEAKER SUMMATION
// =============================================================================

/**
 * Sum multiple incoherent sound sources
 *
 * For incoherent (random phase) sources like music from multiple speakers,
 * the power adds, not the pressure. This gives:
 *
 * SPL_total = 10 * log10(Σ 10^(SPL_i/10))
 *
 * @param splValues - Array of SPL values in dB
 */
export function sumIncoherentSources(splValues: number[]): number {
  if (splValues.length === 0) return 0;
  if (splValues.length === 1) return splValues[0];

  // Filter out very low SPL values that won't contribute meaningfully
  const significantSpls = splValues.filter(spl => spl > 0);
  if (significantSpls.length === 0) return 0;

  // Sum power (intensity)
  const totalPower = significantSpls.reduce((sum, spl) => {
    return sum + Math.pow(10, spl / 10);
  }, 0);

  return 10 * Math.log10(totalPower);
}

// =============================================================================
// LISTENER POSITION ANALYSIS
// =============================================================================

export interface ListenerAnalysis {
  position: Point2D;
  listenerHeightFt: number;
  posture: ListenerPosture;
  contributions: SpeakerContribution[];
  combinedSpl: number;
  dominantSpeakerId: string | null;
  uniformityMetric: number; // Difference between max and min contribution
}

/**
 * Get listener ear height based on posture
 */
export function getListenerHeight(posture: ListenerPosture): number {
  return posture === "standing" ? EAR_HEIGHT_STANDING_FT : EAR_HEIGHT_SEATED_FT;
}

/**
 * Analyze SPL at a specific listener position from all speakers
 */
export function analyzeListenerPosition(
  listenerPos: Point2D,
  posture: ListenerPosture,
  speakers: Array<{
    speaker: ProSpeakerSpecs;
    position: Point2D;
    tapWatts: number;
  }>,
  speakerHeightFt: number
): ListenerAnalysis {
  const listenerHeightFt = getListenerHeight(posture);

  // Calculate contribution from each speaker
  const contributions = speakers.map(({ speaker, position, tapWatts }) =>
    calculateSpeakerContribution(
      speaker,
      position,
      speakerHeightFt,
      tapWatts,
      listenerPos,
      listenerHeightFt
    )
  );

  // Sum all contributions
  const splValues = contributions.map(c => c.finalSpl);
  const combinedSpl = sumIncoherentSources(splValues);

  // Find dominant speaker
  let dominantSpeakerId: string | null = null;
  let maxSpl = -Infinity;
  for (const c of contributions) {
    if (c.finalSpl > maxSpl) {
      maxSpl = c.finalSpl;
      dominantSpeakerId = c.speakerId;
    }
  }

  // Calculate uniformity (difference between strongest and weakest contribution)
  const minSpl = Math.min(...splValues);
  const uniformityMetric = maxSpl - minSpl;

  return {
    position: listenerPos,
    listenerHeightFt,
    posture,
    contributions,
    combinedSpl,
    dominantSpeakerId,
    uniformityMetric,
  };
}

// =============================================================================
// ROOM SPL HEATMAP
// =============================================================================

export interface SplHeatmapPoint {
  x: number;
  y: number;
  spl: number;
}

export interface SplHeatmap {
  points: SplHeatmapPoint[];
  minSpl: number;
  maxSpl: number;
  averageSpl: number;
  uniformityDb: number; // Peak-to-trough / 2
  resolution: number;   // Grid spacing in feet
}

/**
 * Generate an SPL heatmap across a room
 *
 * @param roomLengthFt - Room length in feet
 * @param roomWidthFt - Room width in feet
 * @param speakerHeightFt - Speaker/ceiling height in feet
 * @param posture - Listener posture (standing/seated)
 * @param speakers - Array of speaker configurations
 * @param resolution - Grid resolution in feet (smaller = more detail, slower)
 */
export function generateSplHeatmap(
  roomLengthFt: number,
  roomWidthFt: number,
  speakerHeightFt: number,
  posture: ListenerPosture,
  speakers: Array<{
    speaker: ProSpeakerSpecs;
    position: Point2D;
    tapWatts: number;
  }>,
  resolution: number = 1.0
): SplHeatmap {
  const points: SplHeatmapPoint[] = [];
  let minSpl = Infinity;
  let maxSpl = -Infinity;
  let totalSpl = 0;
  let count = 0;

  // Generate grid of measurement points
  for (let x = resolution / 2; x < roomLengthFt; x += resolution) {
    for (let y = resolution / 2; y < roomWidthFt; y += resolution) {
      const analysis = analyzeListenerPosition(
        { x, y },
        posture,
        speakers,
        speakerHeightFt
      );

      const spl = analysis.combinedSpl;
      points.push({ x, y, spl });

      if (spl < minSpl) minSpl = spl;
      if (spl > maxSpl) maxSpl = spl;
      totalSpl += spl;
      count++;
    }
  }

  const averageSpl = count > 0 ? totalSpl / count : 0;
  const uniformityDb = (maxSpl - minSpl) / 2;

  return {
    points,
    minSpl,
    maxSpl,
    averageSpl,
    uniformityDb,
    resolution,
  };
}

// =============================================================================
// ZONE ANALYSIS
// =============================================================================

export interface ZoneAcousticAnalysis {
  // SPL statistics
  minSpl: number;
  maxSpl: number;
  averageSpl: number;
  uniformityDb: number;

  // Position-specific readings
  splAtCenter: number;
  splAtCorners: number[];  // [topLeft, topRight, bottomLeft, bottomRight]
  splAtEdgeCenters: number[]; // [top, right, bottom, left]

  // Quality assessment
  meetsTarget: boolean;
  targetSplDb: number;
  percentageAboveTarget: number;

  // Full heatmap (optional, for visualization)
  heatmap?: SplHeatmap;
}

/**
 * Perform comprehensive acoustic analysis of a zone
 */
export function analyzeZoneAcoustics(
  zoneBoundary: { x: number; y: number; width: number; height: number },
  speakerHeightFt: number,
  posture: ListenerPosture,
  speakers: Array<{
    speaker: ProSpeakerSpecs;
    position: Point2D;
    tapWatts: number;
  }>,
  targetSplDb: number,
  includeHeatmap: boolean = false,
  heatmapResolution: number = 1.0
): ZoneAcousticAnalysis {
  const { x: zoneX, y: zoneY, width, height } = zoneBoundary;

  // Key measurement positions
  const center: Point2D = {
    x: zoneX + width / 2,
    y: zoneY + height / 2
  };

  const corners: Point2D[] = [
    { x: zoneX + 0.5, y: zoneY + 0.5 },                     // Top-left (offset from wall)
    { x: zoneX + width - 0.5, y: zoneY + 0.5 },             // Top-right
    { x: zoneX + 0.5, y: zoneY + height - 0.5 },            // Bottom-left
    { x: zoneX + width - 0.5, y: zoneY + height - 0.5 },    // Bottom-right
  ];

  const edgeCenters: Point2D[] = [
    { x: zoneX + width / 2, y: zoneY + 0.5 },               // Top
    { x: zoneX + width - 0.5, y: zoneY + height / 2 },      // Right
    { x: zoneX + width / 2, y: zoneY + height - 0.5 },      // Bottom
    { x: zoneX + 0.5, y: zoneY + height / 2 },              // Left
  ];

  // Analyze key positions
  const centerAnalysis = analyzeListenerPosition(center, posture, speakers, speakerHeightFt);
  const splAtCenter = centerAnalysis.combinedSpl;

  const splAtCorners = corners.map(pos =>
    analyzeListenerPosition(pos, posture, speakers, speakerHeightFt).combinedSpl
  );

  const splAtEdgeCenters = edgeCenters.map(pos =>
    analyzeListenerPosition(pos, posture, speakers, speakerHeightFt).combinedSpl
  );

  // Generate heatmap if requested
  let heatmap: SplHeatmap | undefined;
  if (includeHeatmap) {
    heatmap = generateSplHeatmap(
      width,
      height,
      speakerHeightFt,
      posture,
      // Offset speaker positions relative to zone
      speakers.map(s => ({
        ...s,
        position: { x: s.position.x - zoneX, y: s.position.y - zoneY }
      })),
      heatmapResolution
    );
  }

  // Calculate statistics from all key points
  const allSplValues = [splAtCenter, ...splAtCorners, ...splAtEdgeCenters];
  const minSpl = Math.min(...allSplValues);
  const maxSpl = Math.max(...allSplValues);
  const averageSpl = allSplValues.reduce((a, b) => a + b, 0) / allSplValues.length;
  const uniformityDb = (maxSpl - minSpl) / 2;

  // Quality assessment
  const meetsTarget = minSpl >= targetSplDb;
  const aboveTargetCount = allSplValues.filter(spl => spl >= targetSplDb).length;
  const percentageAboveTarget = (aboveTargetCount / allSplValues.length) * 100;

  return {
    minSpl,
    maxSpl,
    averageSpl,
    uniformityDb,
    splAtCenter,
    splAtCorners,
    splAtEdgeCenters,
    meetsTarget,
    targetSplDb,
    percentageAboveTarget,
    heatmap,
  };
}
