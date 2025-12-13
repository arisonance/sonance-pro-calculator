import { getPlacementRecommendation, SubwooferPlacementStrategy } from "@/lib/calc";
import type { Point2D, Zone, ZoneResults, SpeakerPlacement, SubwooferSpecs } from "@/lib/types";

export interface EnrichedSpeakerPlacement {
  placement: SpeakerPlacement;
  zone: Zone;
  speakerIndex: number;
  hasOverride: boolean;
}

export interface EnrichedSubwooferPlacement {
  id: string;
  zone: Zone;
  zoneId: string;
  subwooferIndex: number;
  position: Point2D;
  subwoofer: SubwooferSpecs;
  strategy: SubwooferPlacementStrategy;
  hasOverride: boolean;
}

export function calculateSubwooferPositions(
  zone: Zone,
  subwoofer: SubwooferSpecs,
  quantity: number,
  strategy: SubwooferPlacementStrategy
): Point2D[] {
  const positions: Point2D[] = [];
  const { boundary } = zone;
  const padding = 2;

  switch (strategy) {
    case "corners": {
      const corners = [
        { x: boundary.x + padding, y: boundary.y + padding },
        { x: boundary.x + boundary.width - padding, y: boundary.y + padding },
        { x: boundary.x + padding, y: boundary.y + boundary.height - padding },
        { x: boundary.x + boundary.width - padding, y: boundary.y + boundary.height - padding },
      ];
      for (let i = 0; i < Math.min(quantity, corners.length); i++) {
        positions.push(corners[i]);
      }
      break;
    }

    case "distributed": {
      if (quantity === 1) {
        positions.push({ x: boundary.x + boundary.width / 2, y: boundary.y + padding });
      } else {
        const perSide = Math.ceil(quantity / 2);
        for (let i = 0; i < perSide && positions.length < quantity; i++) {
          const x = boundary.x + padding + (i + 0.5) * (boundary.width - 2 * padding) / perSide;
          positions.push({ x, y: boundary.y + padding });
        }
        for (let i = 0; i < perSide && positions.length < quantity; i++) {
          const x = boundary.x + padding + (i + 0.5) * (boundary.width - 2 * padding) / perSide;
          positions.push({ x, y: boundary.y + boundary.height - padding });
        }
      }
      break;
    }

    case "front-loaded": {
      if (quantity === 1) {
        positions.push({ x: boundary.x + boundary.width / 2, y: boundary.y + padding });
      } else {
        const spacing = (boundary.width - 2 * padding) / (quantity + 1);
        for (let i = 0; i < quantity; i++) {
          positions.push({
            x: boundary.x + padding + spacing * (i + 1),
            y: boundary.y + padding,
          });
        }
      }
      break;
    }

    case "rear-loaded": {
      if (quantity === 1) {
        positions.push({ x: boundary.x + boundary.width / 2, y: boundary.y + boundary.height - padding });
      } else {
        const spacing = (boundary.width - 2 * padding) / (quantity + 1);
        for (let i = 0; i < quantity; i++) {
          positions.push({
            x: boundary.x + padding + spacing * (i + 1),
            y: boundary.y + boundary.height - padding,
          });
        }
      }
      break;
    }

    case "mid-wall": {
      if (quantity === 1) {
        positions.push({ x: boundary.x + boundary.width / 2, y: boundary.y + boundary.height / 2 });
      } else if (quantity === 2) {
        positions.push(
          { x: boundary.x + padding, y: boundary.y + boundary.height / 2 },
          { x: boundary.x + boundary.width - padding, y: boundary.y + boundary.height / 2 },
        );
      } else {
        const spacing = (boundary.width - 2 * padding) / (quantity - 1);
        for (let i = 0; i < quantity; i++) {
          positions.push({
            x: boundary.x + padding + spacing * i,
            y: boundary.y + boundary.height / 2,
          });
        }
      }
      break;
    }

    case "under-seating": {
      if (quantity === 1) {
        positions.push({ x: boundary.x + boundary.width / 2, y: boundary.y + boundary.height - padding });
      } else {
        const spacing = (boundary.width - 2 * padding) / (quantity + 1);
        for (let i = 0; i < quantity; i++) {
          positions.push({
            x: boundary.x + padding + spacing * (i + 1),
            y: boundary.y + boundary.height - padding,
          });
        }
      }
      break;
    }

    default:
      positions.push({ x: boundary.x + padding, y: boundary.y + padding });
      break;
  }

  return positions;
}

export function getSpeakerPlacementsWithOverrides(
  zones: Zone[],
  zoneResults?: Record<string, ZoneResults>
): EnrichedSpeakerPlacement[] {
  const placements: EnrichedSpeakerPlacement[] = [];

  zones.forEach((zone) => {
    const results = zoneResults?.[zone.id];
    if (!results?.valid || !results.speakerPlacements) return;

    results.speakerPlacements.forEach((placement, idx) => {
      const override = zone.speakerOverrides?.find((o) => o.speakerIndex === idx);
      const resolvedPosition = override?.position ?? placement.position;

      placements.push({
        placement: {
          ...placement,
          position: resolvedPosition,
        },
        zone,
        speakerIndex: idx,
        hasOverride: Boolean(override),
      });
    });
  });

  return placements;
}

export function getSubwooferPlacementsWithOverrides(
  zones: Zone[],
  zoneResults: Record<string, ZoneResults> | undefined,
  getSubwoofer?: (id: string) => SubwooferSpecs | undefined
): EnrichedSubwooferPlacement[] {
  if (!getSubwoofer) return [];

  const placements: EnrichedSubwooferPlacement[] = [];

  zones.forEach((zone) => {
    const results = zoneResults?.[zone.id];
    if (!results?.valid || !zone.subwooferId || zone.subwooferId === "none") return;

    const subwoofer = getSubwoofer(zone.subwooferId);
    if (!subwoofer) return;

    const quantity = results.subwoofersSelected || results.subwoofersRecommended || 1;
    const { strategy } = getPlacementRecommendation(subwoofer, quantity);
    const basePositions = calculateSubwooferPositions(zone, subwoofer, quantity, strategy);

    basePositions.forEach((pos, idx) => {
      const override = zone.subwooferOverrides?.find((o) => o.subwooferIndex === idx);
      placements.push({
        id: `${zone.id}-sub-${idx}`,
        zone,
        zoneId: zone.id,
        subwooferIndex: idx,
        position: override?.position ?? pos,
        subwoofer,
        strategy,
        hasOverride: Boolean(override),
      });
    });
  });

  return placements;
}

