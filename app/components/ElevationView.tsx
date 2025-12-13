"use client";

import { useMemo, useState, useEffect, useRef, useCallback, MouseEvent } from "react";
import type { Units, Zone, ZoneResults, SpeakerPlacement, SubwooferSpecs, Point2D } from "@/lib/types";
import { unitLabel, toFeet, EAR_HEIGHT_STANDING_FT, EAR_HEIGHT_SEATED_FT, dispersionToHalfAngleRad, SubwooferPlacementStrategy } from "@/lib/calc";
import { getSpeakerById } from "@/data/speakers";
import {
  getSpeakerPlacementsWithOverrides,
  getSubwooferPlacementsWithOverrides,
  type EnrichedSpeakerPlacement,
} from "@/lib/calc/placements";

interface ElevationViewProps {
  units: Units;
  roomLength: number;
  roomWidth: number;
  speakerHeight: number;
  listenerPosture: "standing" | "seated";
  zones: Zone[];
  zoneResults?: Record<string, ZoneResults>;
  slicePosition: number;
  sliceDirection: "lengthwise" | "widthwise";
  getSubwoofer?: (id: string) => SubwooferSpecs | undefined;
  // Drag-and-drop callbacks
  onSpeakerPositionChange?: (zoneId: string, speakerIndex: number, position: Point2D) => void;
  onSubwooferPositionChange?: (zoneId: string, subwooferIndex: number, position: Point2D) => void;
  onResetPlacements?: (zoneId: string) => void;
}

interface SpeakerOnSlice {
  placement: SpeakerPlacement;
  zone: Zone;
  speakerIndex: number;
  dispersionAngleDeg: number;
  positionAlongSlice: number;
  hasOverride: boolean;
}

// Premium color palette
const COLORS = {
  // Deep architectural dark
  bgPrimary: "#0a0f14",
  bgSecondary: "#111820",
  bgTertiary: "#1a232e",

  // Accent colors
  accentCyan: "#00d4ff",
  accentCopper: "#B87333", // Sonance copper
  accentGold: "#f0b429",
  accentGreen: "#10b981",
  accentAmber: "#fbbf24",

  // Structural lines
  gridLine: "#1e2a38",
  gridLineFine: "#151d27",
  structuralLine: "#3a4a5e",
  dimensionLine: "#4a5a6e",

  // Text
  textPrimary: "#e8eef4",
  textSecondary: "#8a9bae",
  textMuted: "#5a6b7e",

  // Glow effects
  glowCyan: "rgba(0, 212, 255, 0.6)",
  glowCopper: "rgba(184, 115, 51, 0.5)",
  glowGold: "rgba(240, 180, 41, 0.5)",
};

interface SubwooferOnSlice {
  id: string;
  zone: Zone;
  subwoofer: SubwooferSpecs;
  positionAlongSlice: number;
  isOnWall: boolean;  // true if in-wall type
  hasOverride: boolean;
}

const shouldDisplaySubwooferOnSlice = (
  strategy: SubwooferPlacementStrategy,
  sliceDirection: "lengthwise" | "widthwise",
  slicePosition: number
) => {
  const nearEdge = slicePosition < 0.15 || slicePosition > 0.85;
  const middleSlice = slicePosition > 0.35 && slicePosition < 0.65;
  const frontSlice = slicePosition < 0.4;
  const rearSlice = slicePosition > 0.6;

  switch (strategy) {
    case "corners":
      return nearEdge;
    case "distributed":
      return middleSlice;
    case "front-loaded":
      return sliceDirection === "lengthwise" ? frontSlice : nearEdge;
    case "under-seating":
      return rearSlice;
    default:
      return true;
  }
};

export default function ElevationView({
  units,
  roomLength,
  roomWidth,
  speakerHeight,
  listenerPosture,
  zones,
  zoneResults,
  slicePosition,
  sliceDirection,
  getSubwoofer,
  onSpeakerPositionChange,
  onSubwooferPositionChange,
  onResetPlacements,
}: ElevationViewProps) {
  const [isAnimated, setIsAnimated] = useState(false);
  const [hoveredSpeaker, setHoveredSpeaker] = useState<string | null>(null);
  const [hoveredSubwoofer, setHoveredSubwoofer] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [cursorPos, setCursorPos] = useState({ x: 0, y: 0 });
  
  // Drag state for speakers
  const [draggingSpeaker, setDraggingSpeaker] = useState<{
    zoneId: string;
    speakerIndex: number;
    originalPosition: Point2D;
  } | null>(null);
  const [dragCurrentPosAlongSlice, setDragCurrentPosAlongSlice] = useState<number | null>(null);

  // Trigger entrance animation
  useEffect(() => {
    const timer = setTimeout(() => setIsAnimated(true), 100);
    return () => clearTimeout(timer);
  }, []);

  const roomLengthFt = toFeet(roomLength, units);
  const roomWidthFt = toFeet(roomWidth, units);
  const speakerHeightFt = toFeet(speakerHeight, units);
  const earHeightFt = listenerPosture === "standing" ? EAR_HEIGHT_STANDING_FT : EAR_HEIGHT_SEATED_FT;
  const sliceLength = sliceDirection === "lengthwise" ? roomLengthFt : roomWidthFt;
  const slicePositionFt = slicePosition * (sliceDirection === "lengthwise" ? roomWidthFt : roomLengthFt);

  const speakerPlacements = useMemo(
    () => getSpeakerPlacementsWithOverrides(zones, zoneResults),
    [zones, zoneResults]
  );

  const subwooferPlacements = useMemo(
    () => getSubwooferPlacementsWithOverrides(zones, zoneResults, getSubwoofer),
    [zones, zoneResults, getSubwoofer]
  );

  // SVG dimensions
  const svgWidth = 900;
  const svgHeight = 480;
  const margin = { top: 60, right: 90, bottom: 70, left: 70 };
  const chartWidth = svgWidth - margin.left - margin.right;
  const chartHeight = svgHeight - margin.top - margin.bottom;

  // Scale functions
  const maxHeight = Math.max(speakerHeightFt + 2, 14);
  const xScale = (ft: number) => margin.left + (ft / sliceLength) * chartWidth;
  const yScale = (ft: number) => margin.top + chartHeight - (ft / maxHeight) * chartHeight;

  // Convert screen coordinates to position along slice (in feet)
  const screenToSlicePosition = useCallback((clientX: number, clientY: number): { posAlongSlice: number; height: number } | null => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return null;

    // We need to account for the SVG being scaled to fit the container
    // with preserveAspectRatio="xMidYMid meet"
    const containerWidth = rect.width;
    const containerHeight = rect.height;
    
    const viewBoxAspect = svgWidth / svgHeight;
    const containerAspect = containerWidth / containerHeight;
    
    let renderedWidth: number;
    let renderedHeight: number;
    let offsetX: number;
    let offsetY: number;
    
    if (containerAspect > viewBoxAspect) {
      // Container is wider - content constrained by height
      renderedHeight = containerHeight;
      renderedWidth = containerHeight * viewBoxAspect;
      offsetX = (containerWidth - renderedWidth) / 2;
      offsetY = 0;
    } else {
      // Container is taller - content constrained by width
      renderedWidth = containerWidth;
      renderedHeight = containerWidth / viewBoxAspect;
      offsetX = 0;
      offsetY = (containerHeight - renderedHeight) / 2;
    }
    
    // Mouse position relative to container
    const mouseX = clientX - rect.left;
    const mouseY = clientY - rect.top;
    
    // Convert to viewBox coordinates
    const svgAreaX = mouseX - offsetX;
    const svgAreaY = mouseY - offsetY;
    
    const viewBoxX = (svgAreaX / renderedWidth) * svgWidth;
    const viewBoxY = (svgAreaY / renderedHeight) * svgHeight;
    
    // Convert from viewBox to room coordinates
    const posAlongSlice = ((viewBoxX - margin.left) / chartWidth) * sliceLength;
    const height = ((margin.top + chartHeight - viewBoxY) / chartHeight) * maxHeight;

    return {
      posAlongSlice: Math.max(0, Math.min(sliceLength, posAlongSlice)),
      height: Math.max(0, Math.min(maxHeight, height))
    };
  }, [margin.left, margin.top, chartWidth, chartHeight, sliceLength, maxHeight, svgWidth, svgHeight]);

  // Clamp position to zone boundaries along the slice axis
  const clampToZoneAlongSlice = useCallback((posAlongSlice: number, zone: Zone): number => {
    const padding = 0.5; // feet from zone edges
    
    if (sliceDirection === "lengthwise") {
      // posAlongSlice corresponds to x in room coords
      return Math.max(
        zone.boundary.x + padding,
        Math.min(zone.boundary.x + zone.boundary.width - padding, posAlongSlice)
      );
    } else {
      // posAlongSlice corresponds to y in room coords  
      return Math.max(
        zone.boundary.y + padding,
        Math.min(zone.boundary.y + zone.boundary.height - padding, posAlongSlice)
      );
    }
  }, [sliceDirection]);

  const handleMouseMove = (e: React.MouseEvent) => {
    const result = screenToSlicePosition(e.clientX, e.clientY);
    if (result) {
      setCursorPos({
        x: result.posAlongSlice,
        y: result.height
      });
      
      // Update drag position if dragging a speaker
      if (draggingSpeaker) {
        const zone = zones.find(z => z.id === draggingSpeaker.zoneId);
        if (zone) {
          const clampedPos = clampToZoneAlongSlice(result.posAlongSlice, zone);
          setDragCurrentPosAlongSlice(clampedPos);
        }
      }
    }
  };

  // Handle mouse up - commit the drag
  const handleMouseUp = useCallback(() => {
    if (draggingSpeaker && dragCurrentPosAlongSlice !== null && onSpeakerPositionChange) {
      // Build the new 2D position
      // For lengthwise: posAlongSlice is x, slicePositionFt is y
      // For widthwise: posAlongSlice is y, slicePositionFt is x
      const newPosition: Point2D = sliceDirection === "lengthwise"
        ? { x: dragCurrentPosAlongSlice, y: slicePositionFt }
        : { x: slicePositionFt, y: dragCurrentPosAlongSlice };
      
      onSpeakerPositionChange(draggingSpeaker.zoneId, draggingSpeaker.speakerIndex, newPosition);
    }
    
    setDraggingSpeaker(null);
    setDragCurrentPosAlongSlice(null);
  }, [draggingSpeaker, dragCurrentPosAlongSlice, onSpeakerPositionChange, sliceDirection, slicePositionFt]);

  // Start dragging a speaker
  const handleSpeakerDragStart = useCallback((
    e: MouseEvent,
    zoneId: string,
    speakerIndex: number,
    originalPosition: Point2D,
    currentPosAlongSlice: number
  ) => {
    if (e.button !== 0) return; // Only primary button
    if (!onSpeakerPositionChange) return;
    
    e.preventDefault();
    e.stopPropagation();
    
    setDraggingSpeaker({ zoneId, speakerIndex, originalPosition });
    setDragCurrentPosAlongSlice(currentPosAlongSlice);
  }, [onSpeakerPositionChange]);

  // Global mouse up handler for when mouse leaves the component
  useEffect(() => {
    if (!draggingSpeaker) return;
    
    const handleWindowUp = () => {
      handleMouseUp();
    };
    
    window.addEventListener("mouseup", handleWindowUp);
    return () => {
      window.removeEventListener("mouseup", handleWindowUp);
    };
  }, [draggingSpeaker, handleMouseUp]);

  // Find speakers on slice (includes drag state override for position)
  const speakersOnSlice = useMemo<SpeakerOnSlice[]>(() => {
    const result: SpeakerOnSlice[] = [];
    const tolerance = 0.5;

    speakerPlacements.forEach((placementInfo) => {
      // Check if this speaker is being dragged
      const isBeingDragged = 
        draggingSpeaker?.zoneId === placementInfo.zone.id &&
        draggingSpeaker?.speakerIndex === placementInfo.speakerIndex;
      
      // Use drag position if actively dragging, otherwise use stored position
      let effectivePosition = placementInfo.placement.position;
      if (isBeingDragged && dragCurrentPosAlongSlice !== null) {
        // Update the position along slice axis while keeping perpendicular fixed
        effectivePosition = sliceDirection === "lengthwise"
          ? { x: dragCurrentPosAlongSlice, y: effectivePosition.y }
          : { x: effectivePosition.x, y: dragCurrentPosAlongSlice };
      }
      
      const relevantCoord = sliceDirection === "lengthwise"
        ? effectivePosition.y
        : effectivePosition.x;

      const distanceFromSlice = Math.abs(relevantCoord - slicePositionFt);
      if (distanceFromSlice > placementInfo.placement.coverageRadius + tolerance) return;

      const positionAlongSlice = sliceDirection === "lengthwise"
        ? effectivePosition.x
        : effectivePosition.y;

      const speaker = getSpeakerById(placementInfo.zone.speakerId);
      const dispersionAngleDeg = speaker?.dispersionAngleDeg ?? 90;

      result.push({
        placement: {
          ...placementInfo.placement,
          position: effectivePosition,
        },
        zone: placementInfo.zone,
        speakerIndex: placementInfo.speakerIndex,
        dispersionAngleDeg,
        positionAlongSlice,
        hasOverride: placementInfo.hasOverride || isBeingDragged,
      });
    });

    return result.sort((a, b) => a.positionAlongSlice - b.positionAlongSlice);
  }, [speakerPlacements, sliceDirection, slicePositionFt, draggingSpeaker, dragCurrentPosAlongSlice]);

  // Find subwoofers on slice using resolved positions
  const subwoofersOnSlice = useMemo<SubwooferOnSlice[]>(() => {
    const result: SubwooferOnSlice[] = [];
    const tolerance = 1.2;

    subwooferPlacements.forEach((placementInfo) => {
      if (!shouldDisplaySubwooferOnSlice(placementInfo.strategy, sliceDirection, slicePosition)) {
        return;
      }

      const relevantCoord = sliceDirection === "lengthwise"
        ? placementInfo.position.y
        : placementInfo.position.x;

      const distanceFromSlice = Math.abs(relevantCoord - slicePositionFt);
      if (distanceFromSlice > tolerance) return;

      const positionAlongSlice = sliceDirection === "lengthwise"
        ? placementInfo.position.x
        : placementInfo.position.y;

      result.push({
        id: placementInfo.id,
        zone: placementInfo.zone,
        subwoofer: placementInfo.subwoofer,
        positionAlongSlice,
        isOnWall: placementInfo.subwoofer.type === "in-wall",
        hasOverride: placementInfo.hasOverride,
      });
    });

    return result.sort((a, b) => a.positionAlongSlice - b.positionAlongSlice);
  }, [subwooferPlacements, sliceDirection, slicePositionFt]);

  // Calculate dispersion cone paths
  const getConePoints = (speaker: SpeakerOnSlice): string => {
    const halfAngleRad = dispersionToHalfAngleRad(speaker.dispersionAngleDeg);
    const speakerX = xScale(speaker.positionAlongSlice);
    const yTop = yScale(speakerHeightFt);
    const yFloor = yScale(0);
    const spreadAtFloor = speakerHeightFt * Math.tan(halfAngleRad);
    const pixelsPerFoot = chartWidth / sliceLength;
    const spreadPixels = spreadAtFloor * pixelsPerFoot;

    return `${speakerX},${yTop} ${speakerX - spreadPixels},${yFloor} ${speakerX + spreadPixels},${yFloor}`;
  };

  // Calculate overlap zones
  const overlapZones = (() => {
    const overlaps: { x1: number; x2: number; yTop: number; color: string }[] = [];

    for (let i = 0; i < speakersOnSlice.length - 1; i++) {
      const curr = speakersOnSlice[i];
      const next = speakersOnSlice[i + 1];

      const currHalfAngleRad = dispersionToHalfAngleRad(curr.dispersionAngleDeg);
      const nextHalfAngleRad = dispersionToHalfAngleRad(next.dispersionAngleDeg);

      const heightFromCeiling = speakerHeightFt - earHeightFt;
      const currSpreadAtEar = heightFromCeiling * Math.tan(currHalfAngleRad);
      const nextSpreadAtEar = heightFromCeiling * Math.tan(nextHalfAngleRad);

      const currRightEdge = curr.positionAlongSlice + currSpreadAtEar;
      const nextLeftEdge = next.positionAlongSlice - nextSpreadAtEar;

      if (currRightEdge > nextLeftEdge) {
        overlaps.push({
          x1: xScale(nextLeftEdge),
          x2: xScale(currRightEdge),
          yTop: yScale(earHeightFt),
          color: curr.zone.color,
        });
      }
    }

    return overlaps;
  })();

  // Generate grid lines
  const heightGridLines = [];
  for (let h = 0; h <= maxHeight; h += 2) {
    heightGridLines.push(h);
  }

  const positionGridLines = [];
  const gridSpacing = sliceLength > 30 ? 10 : sliceLength > 15 ? 5 : 2;
  for (let p = 0; p <= sliceLength; p += gridSpacing) {
    positionGridLines.push(p);
  }

  if (roomLengthFt <= 0 || roomWidthFt <= 0) {
    return (
      <div style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: `linear-gradient(180deg, ${COLORS.bgPrimary} 0%, ${COLORS.bgSecondary} 100%)`,
        borderRadius: "12px",
        padding: "2rem",
      }}>
        <div style={{
          textAlign: "center",
          color: COLORS.textSecondary,
          fontFamily: "'JetBrains Mono', 'SF Mono', 'Fira Code', monospace",
          fontSize: "0.85rem",
          letterSpacing: "0.05em",
        }}>
          <div style={{
            width: "48px",
            height: "48px",
            margin: "0 auto 1rem",
            border: `2px solid ${COLORS.structuralLine}`,
            borderRadius: "8px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            opacity: 0.5,
          }}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <path d="M3 21h18M9 8h10M9 12h10M9 16h6" stroke={COLORS.textSecondary} strokeWidth="1.5" strokeLinecap="round" />
              <rect x="4" y="4" width="4" height="16" rx="1" stroke={COLORS.textSecondary} strokeWidth="1.5" />
            </svg>
          </div>
          ENTER ROOM DIMENSIONS<br />
          <span style={{ color: COLORS.textMuted, fontSize: "0.75rem" }}>to visualize elevation profile</span>
        </div>
      </div>
    );
  }

  // Check if any zone has overrides
  const hasAnyOverrides = zones.some(z => 
    (z.speakerOverrides && z.speakerOverrides.length > 0) || 
    (z.subwooferOverrides && z.subwooferOverrides.length > 0)
  );

  // Determine cursor based on drag state
  const getCursor = () => {
    if (draggingSpeaker) return "grabbing";
    return "crosshair";
  };

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={() => {
        if (!draggingSpeaker) {
          // Don't cancel drag on mouse leave - let window event handle it
        }
      }}
      style={{
        width: "100%",
        height: "100%",
        position: "relative",
        background: `linear-gradient(180deg, ${COLORS.bgPrimary} 0%, ${COLORS.bgSecondary} 100%)`,
        borderRadius: "12px",
        overflow: "hidden",
        cursor: getCursor(),
      }}
    >
      {/* Noise texture overlay */}
      <div style={{
        position: "absolute",
        inset: 0,
        opacity: 0.03,
        backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)'/%3E%3C/svg%3E")`,
        pointerEvents: "none",
      }} />

      {/* HUD Overlay - Top Right (Reset Button) */}
      {hasAnyOverrides && onResetPlacements && (
        <div
          style={{
            position: "absolute",
            top: "10px",
            right: "10px",
            zIndex: 10,
          }}
          className="no-print"
        >
          <button
            onClick={() => {
              // Reset all zones with overrides
              zones.forEach(zone => {
                if ((zone.speakerOverrides && zone.speakerOverrides.length > 0) ||
                    (zone.subwooferOverrides && zone.subwooferOverrides.length > 0)) {
                  onResetPlacements(zone.id);
                }
              });
            }}
            style={{
              background: COLORS.accentAmber + "22",
              border: `1px solid ${COLORS.accentAmber}66`,
              color: COLORS.accentAmber,
              borderRadius: "4px",
              padding: "4px 8px",
              fontSize: "0.75rem",
              cursor: "pointer",
              boxShadow: "0 1px 2px rgba(0,0,0,0.2)",
              fontFamily: "'JetBrains Mono', monospace",
            }}
          >
            RESET LAYOUT
          </button>
        </div>
      )}

      {/* HUD Overlay - Bottom Right (Cursor Stats) */}
      <div
        style={{
          position: "absolute",
          bottom: "10px",
          right: "10px",
          zIndex: 10,
          background: "rgba(10, 15, 20, 0.8)",
          border: `1px solid ${COLORS.structuralLine}`,
          borderRadius: "4px",
          padding: "6px 10px",
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: "0.7rem",
          color: COLORS.accentCyan,
          pointerEvents: "none",
          backdropFilter: "blur(4px)",
        }}
      >
        <div style={{ display: "flex", gap: "12px" }}>
          <span>POS: {cursorPos.x.toFixed(1)} {unitLabel(units)}</span>
          <span>H: {cursorPos.y.toFixed(1)} {unitLabel(units)}</span>
        </div>
      </div>

      <svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        preserveAspectRatio="xMidYMid meet"
        style={{
          opacity: isAnimated ? 1 : 0,
          transition: "opacity 0.6s ease-out",
        }}
      >
        <defs>
          {/* Glow filters */}
          <filter id="glow-cyan" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3" result="coloredBlur" />
            <feMerge>
              <feMergeNode in="coloredBlur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          <filter id="glow-strong" x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="6" result="coloredBlur" />
            <feMerge>
              <feMergeNode in="coloredBlur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          <filter id="speaker-glow" x="-200%" y="-200%" width="500%" height="500%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          {/* Cone gradients for each zone */}
          {zones.map((zone) => (
            <linearGradient
              key={`cone-gradient-${zone.id}`}
              id={`coneGradient-${zone.id}`}
              x1="0%"
              y1="0%"
              x2="0%"
              y2="100%"
            >
              <stop offset="0%" stopColor={zone.color} stopOpacity="0.5" />
              <stop offset="50%" stopColor={zone.color} stopOpacity="0.25" />
              <stop offset="100%" stopColor={zone.color} stopOpacity="0.05" />
            </linearGradient>
          ))}

          {/* Overlap gradient */}
          <linearGradient id="overlapGradient" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={COLORS.accentGold} stopOpacity="0.4" />
            <stop offset="100%" stopColor={COLORS.accentGold} stopOpacity="0.1" />
          </linearGradient>

          {/* Ear height gradient line */}
          <linearGradient id="earLineGradient" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={COLORS.accentGreen} stopOpacity="0" />
            <stop offset="10%" stopColor={COLORS.accentGreen} stopOpacity="1" />
            <stop offset="90%" stopColor={COLORS.accentGreen} stopOpacity="1" />
            <stop offset="100%" stopColor={COLORS.accentGreen} stopOpacity="0" />
          </linearGradient>

          {/* Background pattern */}
          <pattern id="grid-fine" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke={COLORS.gridLineFine} strokeWidth="0.5" />
          </pattern>

          <pattern id="grid-major" width="100" height="100" patternUnits="userSpaceOnUse">
            <path d="M 100 0 L 0 0 0 100" fill="none" stroke={COLORS.gridLine} strokeWidth="0.5" />
          </pattern>

          {/* Animated dash pattern for ear height */}
          <style>{`
            @keyframes dashMove {
              from { stroke-dashoffset: 24; }
              to { stroke-dashoffset: 0; }
            }
            @keyframes pulseGlow {
              0%, 100% { opacity: 0.6; }
              50% { opacity: 1; }
            }
            @keyframes speakerPulse {
              0%, 100% { transform: scale(1); opacity: 1; }
              50% { transform: scale(1.1); opacity: 0.8; }
            }
            @keyframes wave-expand {
              0% { r: 0; opacity: 0.8; stroke-width: 2; }
              100% { r: 100; opacity: 0; stroke-width: 0; }
            }
          `}</style>
        </defs>

        {/* Chart background with grid */}
        <rect
          x={margin.left}
          y={margin.top}
          width={chartWidth}
          height={chartHeight}
          fill={COLORS.bgTertiary}
          rx="4"
        />
        <rect
          x={margin.left}
          y={margin.top}
          width={chartWidth}
          height={chartHeight}
          fill="url(#grid-fine)"
          rx="4"
        />

        {/* Height grid lines */}
        {heightGridLines.map((h) => (
          <g key={`hgrid-${h}`}>
            <line
              x1={margin.left}
              y1={yScale(h)}
              x2={margin.left + chartWidth}
              y2={yScale(h)}
              stroke={COLORS.gridLine}
              strokeWidth="0.5"
              opacity={h % 4 === 0 ? 0.6 : 0.3}
            />
          </g>
        ))}

        {/* Position grid lines */}
        {positionGridLines.map((p) => (
          <line
            key={`pgrid-${p}`}
            x1={xScale(p)}
            y1={margin.top}
            x2={xScale(p)}
            y2={margin.top + chartHeight}
            stroke={COLORS.gridLine}
            strokeWidth="0.5"
            opacity={0.3}
          />
        ))}

        {/* Ceiling structural line */}
        <g>
          <line
            x1={margin.left}
            y1={yScale(speakerHeightFt)}
            x2={margin.left + chartWidth}
            y2={yScale(speakerHeightFt)}
            stroke={COLORS.structuralLine}
            strokeWidth="3"
          />
          {/* Ceiling cap ends */}
          <line
            x1={margin.left}
            y1={yScale(speakerHeightFt) - 8}
            x2={margin.left}
            y2={yScale(speakerHeightFt) + 8}
            stroke={COLORS.structuralLine}
            strokeWidth="2"
          />
          <line
            x1={margin.left + chartWidth}
            y1={yScale(speakerHeightFt) - 8}
            x2={margin.left + chartWidth}
            y2={yScale(speakerHeightFt) + 8}
            stroke={COLORS.structuralLine}
            strokeWidth="2"
          />
          {/* Label */}
          <text
            x={margin.left + chartWidth + 12}
            y={yScale(speakerHeightFt)}
            fill={COLORS.textSecondary}
            fontSize="11"
            fontFamily="'JetBrains Mono', monospace"
            dominantBaseline="middle"
            letterSpacing="0.03em"
          >
            CEILING
          </text>
          <text
            x={margin.left + chartWidth + 12}
            y={yScale(speakerHeightFt) + 14}
            fill={COLORS.textMuted}
            fontSize="10"
            fontFamily="'JetBrains Mono', monospace"
            dominantBaseline="middle"
          >
            {speakerHeight.toFixed(1)} {unitLabel(units)}
          </text>
        </g>

        {/* Floor structural line */}
        <g>
          <line
            x1={margin.left}
            y1={yScale(0)}
            x2={margin.left + chartWidth}
            y2={yScale(0)}
            stroke={COLORS.structuralLine}
            strokeWidth="3"
          />
          {/* Floor texture */}
          <rect
            x={margin.left}
            y={yScale(0)}
            width={chartWidth}
            height={8}
            fill={COLORS.bgPrimary}
          />
          {/* Label */}
          <text
            x={margin.left + chartWidth + 12}
            y={yScale(0)}
            fill={COLORS.textSecondary}
            fontSize="11"
            fontFamily="'JetBrains Mono', monospace"
            dominantBaseline="middle"
            letterSpacing="0.03em"
          >
            FLOOR
          </text>
        </g>

        {/* Dispersion cones */}
        {speakersOnSlice.map((speaker, idx) => {
          const isHovered = hoveredSpeaker === speaker.placement.id;
          return (
            <g
              key={`cone-${speaker.placement.id}`}
              style={{
                opacity: isAnimated ? 1 : 0,
                transition: `opacity 0.5s ease-out ${idx * 0.1}s`,
              }}
            >
              <polygon
                points={getConePoints(speaker)}
                fill={`url(#coneGradient-${speaker.zone.id})`}
                stroke={speaker.zone.color}
                strokeWidth={isHovered ? "2" : "1"}
                strokeOpacity="0.6"
                style={{
                  filter: isHovered ? "url(#glow-strong)" : undefined,
                  transition: "all 0.2s ease",
                }}
              />
              {/* Cone edge glow lines */}
              <polygon
                points={getConePoints(speaker)}
                fill="none"
                stroke={speaker.zone.color}
                strokeWidth="0.5"
                strokeOpacity="0.3"
                style={{ filter: "url(#glow-cyan)" }}
              />
            </g>
          );
        })}

        {/* Wave Animations */}
        {speakersOnSlice.map((speaker, idx) => {
          const x = xScale(speaker.positionAlongSlice);
          const y = yScale(speakerHeightFt);

          return (
            <g key={`wave-${speaker.placement.id}`}>
              <circle cx={x} cy={y} fill="none" stroke={speaker.zone.color}
                style={{
                  animation: `wave-expand 3s infinite linear ${idx * 0.5}s`,
                  transformOrigin: `${x}px ${y}px`,
                }}
              />
              <circle cx={x} cy={y} fill="none" stroke={speaker.zone.color}
                style={{
                  animation: `wave-expand 3s infinite linear ${idx * 0.5 + 1.5}s`,
                  transformOrigin: `${x}px ${y}px`,
                }}
              />
            </g>
          );
        })}

        {/* Reflection Rays */}
        {speakersOnSlice.map((speaker) => {
          const x = xScale(speaker.positionAlongSlice);
          const yFloor = yScale(0);

          return (
            <g key={`reflection-${speaker.placement.id}`} style={{ opacity: 0.2 }}>
              <line
                x1={x} y1={yFloor}
                x2={x - 40} y2={yFloor - 40}
                stroke={speaker.zone.color}
                strokeWidth="1"
                strokeDasharray="4 4"
              />
              <line
                x1={x} y1={yFloor}
                x2={x + 40} y2={yFloor - 40}
                stroke={speaker.zone.color}
                strokeWidth="1"
                strokeDasharray="4 4"
              />
            </g>
          );
        })}

        {/* Overlap highlight zones */}
        {overlapZones.map((overlap, idx) => (
          <g key={`overlap-${idx}`}>
            <rect
              x={overlap.x1}
              y={overlap.yTop}
              width={overlap.x2 - overlap.x1}
              height={yScale(0) - overlap.yTop}
              fill="url(#overlapGradient)"
            />
            <line
              x1={overlap.x1}
              y1={overlap.yTop}
              x2={overlap.x1}
              y2={yScale(0)}
              stroke={COLORS.accentGold}
              strokeWidth="1"
              strokeDasharray="4 4"
              opacity="0.5"
            />
            <line
              x1={overlap.x2}
              y1={overlap.yTop}
              x2={overlap.x2}
              y2={yScale(0)}
              stroke={COLORS.accentGold}
              strokeWidth="1"
              strokeDasharray="4 4"
              opacity="0.5"
            />
          </g>
        ))}

        {/* Ear height reference line - animated */}
        <g>
          <line
            x1={margin.left}
            y1={yScale(earHeightFt)}
            x2={margin.left + chartWidth}
            y2={yScale(earHeightFt)}
            stroke="url(#earLineGradient)"
            strokeWidth="2"
            strokeDasharray="8 4"
            style={{
              animation: "dashMove 1s linear infinite",
            }}
          />
          {/* Ear icon */}
          <circle
            cx={margin.left - 20}
            cy={yScale(earHeightFt)}
            r="12"
            fill={COLORS.bgSecondary}
            stroke={COLORS.accentGreen}
            strokeWidth="1.5"
          />
          <text
            x={margin.left - 20}
            y={yScale(earHeightFt) + 1}
            fill={COLORS.accentGreen}
            fontSize="10"
            textAnchor="middle"
            dominantBaseline="middle"
          >
            👂
          </text>
          {/* Label */}
          <text
            x={margin.left + chartWidth + 12}
            y={yScale(earHeightFt)}
            fill={COLORS.accentGreen}
            fontSize="10"
            fontFamily="'JetBrains Mono', monospace"
            dominantBaseline="middle"
            fontWeight="500"
          >
            EAR LEVEL
          </text>
          <text
            x={margin.left + chartWidth + 12}
            y={yScale(earHeightFt) + 12}
            fill={COLORS.textMuted}
            fontSize="9"
            fontFamily="'JetBrains Mono', monospace"
            dominantBaseline="middle"
          >
            {(earHeightFt * (units === "meters" ? 0.3048 : 1)).toFixed(1)} {unitLabel(units)} ({listenerPosture})
          </text>
        </g>

        {/* Speaker icons at ceiling */}
        {speakersOnSlice.map((speaker, idx) => {
          const x = xScale(speaker.positionAlongSlice);
          const y = yScale(speakerHeightFt);
          const isHovered = hoveredSpeaker === speaker.placement.id;
          const isDragging = 
            draggingSpeaker?.zoneId === speaker.zone.id &&
            draggingSpeaker?.speakerIndex === speaker.speakerIndex;
          const canDrag = !!onSpeakerPositionChange;
          const highlightColor = isDragging 
            ? COLORS.accentCyan 
            : speaker.hasOverride 
              ? COLORS.accentAmber 
              : speaker.zone.color;

          return (
            <g
              key={`speaker-icon-${speaker.placement.id}`}
              onMouseEnter={() => !isDragging && setHoveredSpeaker(speaker.placement.id)}
              onMouseLeave={() => !isDragging && setHoveredSpeaker(null)}
              onMouseDown={(e) => handleSpeakerDragStart(
                e, 
                speaker.zone.id, 
                speaker.speakerIndex, 
                speaker.placement.position,
                speaker.positionAlongSlice
              )}
              style={{
                cursor: canDrag ? (isDragging ? "grabbing" : "grab") : "pointer",
                opacity: isAnimated ? 1 : 0,
                transition: isDragging ? "none" : `opacity 0.4s ease-out ${0.3 + idx * 0.1}s`,
              }}
            >
              {/* Glow ring */}
              <circle
                cx={x}
                cy={y + 4}
                r={(isHovered || isDragging) ? 16 : 12}
                fill="none"
                stroke={highlightColor}
                strokeWidth={isDragging ? "2" : "1"}
                opacity={(isHovered || isDragging) ? 0.8 : 0.3}
                style={{
                  filter: "url(#glow-strong)",
                  transition: isDragging ? "none" : "all 0.2s ease",
                }}
              />

              {/* Speaker housing */}
              <rect
                x={x - 12}
                y={y - 4}
                width="24"
                height="14"
                fill={COLORS.bgPrimary}
                stroke={highlightColor}
                strokeWidth={(isHovered || isDragging) ? "2" : "1.5"}
                rx="3"
                style={{
                  filter: (isHovered || isDragging) ? "url(#speaker-glow)" : undefined,
                  transition: isDragging ? "none" : "all 0.2s ease",
                }}
              />

              {/* Speaker cone detail */}
              <circle
                cx={x}
                cy={y + 3}
                r="5"
                fill={highlightColor}
                opacity={(isHovered || isDragging) ? 1 : 0.8}
              />
              <circle
                cx={x}
                cy={y + 3}
                r="2"
                fill={COLORS.bgPrimary}
              />

              {/* Speaker ID or DRAG indicator */}
              <text
                x={x}
                y={y - 12}
                fill={isDragging ? COLORS.accentCyan : COLORS.textSecondary}
                fontSize="8"
                fontFamily="'JetBrains Mono', monospace"
                textAnchor="middle"
                opacity={(isHovered || isDragging) ? 1 : 0.7}
                fontWeight={isDragging ? "bold" : "normal"}
              >
                {isDragging ? "DRAG" : `SPK-${(idx + 1).toString().padStart(2, '0')}`}
              </text>

              {speaker.hasOverride && !isDragging && (
                <circle
                  cx={x + 16}
                  cy={y - 10}
                  r="3"
                  fill={COLORS.accentAmber}
                  stroke={COLORS.bgPrimary}
                  strokeWidth="1"
                />
              )}
            </g>
          );
        })}

        {/* Subwoofers on floor or wall */}
        {subwoofersOnSlice.map((sub, idx) => {
          const x = xScale(sub.positionAlongSlice);
          const isHovered = hoveredSubwoofer === sub.id;
          const subColor = sub.hasOverride ? COLORS.accentAmber : COLORS.accentGreen;
          
          // Position based on type
          const y = sub.isOnWall 
            ? yScale(2) // In-wall: 2ft off floor
            : yScale(0.5); // Floor-mounted: at floor level
          
          const size = 16;
          
          return (
            <g
              key={`sub-${sub.id}`}
              onMouseEnter={() => setHoveredSubwoofer(sub.id)}
              onMouseLeave={() => setHoveredSubwoofer(null)}
              style={{
                cursor: "pointer",
                opacity: isAnimated ? 1 : 0,
                transition: `opacity 0.4s ease-out ${0.5 + idx * 0.1}s`,
              }}
            >
              {/* Bass wave animation */}
              <circle
                cx={x}
                cy={y}
                fill="none"
                stroke={subColor}
                style={{
                  animation: `wave-expand 3s infinite ease-out ${idx * 0.7}s`,
                  transformOrigin: `${x}px ${y}px`,
                }}
              />

              {/* Glow ring */}
              <rect
                x={x - (isHovered ? size * 0.7 : size * 0.5)}
                y={y - (isHovered ? size * 0.7 : size * 0.5)}
                width={isHovered ? size * 1.4 : size}
                height={isHovered ? size * 1.4 : size}
                rx="3"
                fill="none"
                stroke={subColor}
                strokeWidth="1"
                opacity={isHovered ? 0.6 : 0.3}
                style={{
                  filter: "url(#glow-strong)",
                  transition: "all 0.2s ease",
                }}
              />

              {/* Subwoofer housing */}
              <rect
                x={x - size * 0.5}
                y={y - size * 0.5}
                width={size}
                height={size}
                fill={COLORS.bgPrimary}
                stroke={subColor}
                strokeWidth={isHovered ? "2" : "1.5"}
                rx="3"
                style={{
                  filter: isHovered ? "url(#speaker-glow)" : undefined,
                  transition: "all 0.2s ease",
                }}
              />

              {/* Driver */}
              <rect
                x={x - size * 0.25}
                y={y - size * 0.25}
                width={size * 0.5}
                height={size * 0.5}
                fill={subColor}
                rx="2"
                opacity={isHovered ? 1 : 0.8}
              />

              {/* Label */}
              <text
                x={x}
                y={y + size * 0.8}
                fill={COLORS.textSecondary}
                fontSize="7"
                fontFamily="'JetBrains Mono', monospace"
                textAnchor="middle"
                opacity={isHovered ? 1 : 0.6}
              >
                SUB
              </text>

              {/* Frequency range on hover */}
              {isHovered && (
                <text
                  x={x}
                  y={y - size * 0.7}
                  fill={subColor}
                  fontSize="8"
                  fontFamily="'JetBrains Mono', monospace"
                  textAnchor="middle"
                  fontWeight="500"
                >
                  {sub.subwoofer.frequencyResponseHz.low}-{sub.subwoofer.frequencyResponseHz.high}Hz
                </text>
              )}

              {sub.hasOverride && (
                <circle
                  cx={x + size * 0.6}
                  cy={y - size * 0.6}
                  r="3"
                  fill={COLORS.accentAmber}
                  stroke={COLORS.bgPrimary}
                  strokeWidth="1"
                />
              )}
            </g>
          );
        })}

        {/* Y-Axis (Height) */}
        <g>
          {heightGridLines.filter(h => h <= maxHeight).map((h) => (
            <g key={`y-label-${h}`}>
              <line
                x1={margin.left - 8}
                y1={yScale(h)}
                x2={margin.left}
                y2={yScale(h)}
                stroke={COLORS.dimensionLine}
                strokeWidth="1"
              />
              <text
                x={margin.left - 12}
                y={yScale(h)}
                fill={COLORS.textSecondary}
                fontSize="10"
                fontFamily="'JetBrains Mono', monospace"
                textAnchor="end"
                dominantBaseline="middle"
              >
                {(h * (units === "meters" ? 0.3048 : 1)).toFixed(0)}
              </text>
            </g>
          ))}
          {/* Y-axis label */}
          <text
            x={20}
            y={margin.top + chartHeight / 2}
            fill={COLORS.textMuted}
            fontSize="11"
            fontFamily="'JetBrains Mono', monospace"
            textAnchor="middle"
            transform={`rotate(-90, 20, ${margin.top + chartHeight / 2})`}
            letterSpacing="0.1em"
          >
            HEIGHT ({unitLabel(units).toUpperCase()})
          </text>
        </g>

        {/* X-Axis (Position) */}
        <g>
          {[0, sliceLength / 4, sliceLength / 2, (3 * sliceLength) / 4, sliceLength].map((pos, idx) => (
            <g key={`x-label-${idx}`}>
              <line
                x1={xScale(pos)}
                y1={yScale(0) + 8}
                x2={xScale(pos)}
                y2={yScale(0) + 16}
                stroke={COLORS.dimensionLine}
                strokeWidth="1"
              />
              <text
                x={xScale(pos)}
                y={yScale(0) + 28}
                fill={COLORS.textSecondary}
                fontSize="10"
                fontFamily="'JetBrains Mono', monospace"
                textAnchor="middle"
              >
                {(pos * (units === "meters" ? 0.3048 : 1)).toFixed(1)}
              </text>
            </g>
          ))}
          {/* X-axis label */}
          <text
            x={margin.left + chartWidth / 2}
            y={svgHeight - 15}
            fill={COLORS.textMuted}
            fontSize="11"
            fontFamily="'JetBrains Mono', monospace"
            textAnchor="middle"
            letterSpacing="0.1em"
          >
            POSITION ALONG {sliceDirection === "lengthwise" ? "LENGTH" : "WIDTH"} ({unitLabel(units).toUpperCase()})
          </text>
        </g>

        {/* Title */}
        <g>
          <text
            x={margin.left}
            y={28}
            fill={COLORS.textPrimary}
            fontSize="14"
            fontFamily="'JetBrains Mono', monospace"
            fontWeight="600"
            letterSpacing="0.05em"
          >
            ELEVATION PROFILE
          </text>
          <text
            x={margin.left}
            y={44}
            fill={COLORS.textMuted}
            fontSize="11"
            fontFamily="'JetBrains Mono', monospace"
          >
            {sliceDirection === "lengthwise" ? "Lengthwise" : "Widthwise"} Section @ {Math.round(slicePosition * 100)}%
          </text>
        </g>

        {/* No speakers message */}
        {speakersOnSlice.length === 0 && (
          <g>
            <rect
              x={svgWidth / 2 - 140}
              y={svgHeight / 2 - 30}
              width="280"
              height="60"
              fill={COLORS.bgSecondary}
              stroke={COLORS.gridLine}
              strokeWidth="1"
              rx="8"
            />
            <text
              x={svgWidth / 2}
              y={svgHeight / 2 - 5}
              fill={COLORS.textSecondary}
              fontSize="12"
              fontFamily="'JetBrains Mono', monospace"
              textAnchor="middle"
            >
              NO SPEAKERS ON THIS SLICE
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
