"use client";

import { useEffect, useMemo, useRef, useState, useCallback, PointerEvent, MouseEvent } from "react";
import type { Units, Zone, ZoneResults, SubwooferSpecs, Point2D, Rectangle } from "@/lib/types";
import { unitLabel, toFeet } from "@/lib/calc";
import {
  getSpeakerPlacementsWithOverrides,
  getSubwooferPlacementsWithOverrides,
  type EnrichedSpeakerPlacement,
  type EnrichedSubwooferPlacement,
} from "@/lib/calc/placements";

interface LayoutDiagramProps {
  units: Units;
  roomLength: number;
  roomWidth: number;
  zones: Zone[];
  zoneResults?: Record<string, ZoneResults>;
  activeZoneId?: string | null;
  onZoneClick?: (zoneId: string) => void;
  getSubwoofer?: (id: string) => SubwooferSpecs | undefined;
  // Drag-and-drop callbacks
  onSpeakerPositionChange?: (zoneId: string, speakerIndex: number, position: Point2D) => void;
  onSubwooferPositionChange?: (zoneId: string, subwooferIndex: number, position: Point2D) => void;
  onResetPlacements?: (zoneId: string) => void;
  // Zone boundary editing
  onZoneBoundaryChange?: (zoneId: string, boundary: Rectangle) => void;
}

// Resize handle positions
type ResizeHandle = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

// Premium color palette (matching ElevationView)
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
  accentRed: "#ef4444",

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

export default function LayoutDiagram({
  units,
  roomLength,
  roomWidth,
  zones,
  zoneResults,
  activeZoneId,
  onZoneClick,
  getSubwoofer,
  onSpeakerPositionChange,
  onSubwooferPositionChange,
  onResetPlacements,
  onZoneBoundaryChange,
}: LayoutDiagramProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [transform, setTransform] = useState({ x: 0, y: 0, k: 1 });
  const [isAnimated, setIsAnimated] = useState(false);
  const [hoveredSpeaker, setHoveredSpeaker] = useState<string | null>(null);
  const [hoveredSubwoofer, setHoveredSubwoofer] = useState<string | null>(null);
  const [cursorPos, setCursorPos] = useState({ x: 0, y: 0 });
  
  // Drag state for speakers and subwoofers
  const [draggingSpeaker, setDraggingSpeaker] = useState<{
    zoneId: string;
    speakerIndex: number;
    startPos: Point2D;
  } | null>(null);
  const [draggingSubwoofer, setDraggingSubwoofer] = useState<{
    zoneId: string;
    subwooferIndex: number;
    startPos: Point2D;
  } | null>(null);
  const [dragCurrentPos, setDragCurrentPos] = useState<Point2D | null>(null);

  // Zone resize state
  const [resizingZone, setResizingZone] = useState<{
    zoneId: string;
    handle: ResizeHandle;
    startBoundary: Rectangle;
    startMousePos: Point2D;
  } | null>(null);
  const [resizeCurrentBoundary, setResizeCurrentBoundary] = useState<Rectangle | null>(null);

  // Pointer/click suppression to avoid "pan" turning into clicks or drag-and-drop
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const suppressClickRef = useRef(false);

  // Trigger entrance animation
  useEffect(() => {
    const timer = setTimeout(() => setIsAnimated(true), 100);
    return () => clearTimeout(timer);
  }, []);

  // Reset transform when room dimensions change
  useEffect(() => {
    let frameId: number | null = null;
    frameId = requestAnimationFrame(() => {
      setTransform({ x: 0, y: 0, k: 1 });
    });

    return () => {
      if (frameId !== null) {
        cancelAnimationFrame(frameId);
      }
    };
  }, [roomLength, roomWidth, units, zones.length]);

  // Convert room dimensions to feet for consistent scaling
  const roomLengthFt = toFeet(roomLength, units);
  const roomWidthFt = toFeet(roomWidth, units);

  const hasValidRoomDimensions = roomLengthFt > 0 && roomWidthFt > 0;
  const effectiveRoomLengthFt = Math.max(roomLengthFt, 0.1);
  const effectiveRoomWidthFt = Math.max(roomWidthFt, 0.1);

  // Dynamic viewBox - scale is pixels per foot, optimized to fill canvas
  const baseScale = 40; // 40 pixels per foot for crisp rendering
  const padding = 30; // Tight padding - just enough for dimension labels
  
  const roomWidthPx = effectiveRoomLengthFt * baseScale;
  const roomHeightPx = effectiveRoomWidthFt * baseScale;
  
  // ViewBox sized tightly to room + minimal padding
  const svgWidth = roomWidthPx + padding * 2;
  const svgHeight = roomHeightPx + padding * 2;

  const roomX = padding;
  const roomY = padding;

  // Convert screen coordinates to room coordinates (in feet)
  // This accounts for:
  // 1. CSS transform (translate + scale with transformOrigin: "center") applied to SVG element
  // 2. preserveAspectRatio="xMidYMid meet" which centers the viewBox content within the SVG
  const screenToRoomCoords = useCallback((clientX: number, clientY: number): Point2D | null => {
    const container = containerRef.current;
    if (!container) return null;
    
    const rect = container.getBoundingClientRect();
    const containerWidth = rect.width;
    const containerHeight = rect.height;
    
    // Mouse position relative to container
    const mouseX = clientX - rect.left;
    const mouseY = clientY - rect.top;
    
    // Step 1: Undo the CSS transform
    // The SVG element fills 100% of container, so transformOrigin: "center" is at container center
    // CSS transform: translate(tx, ty) scale(k) with origin at center
    // Forward: p' = center + k * (p - center) + (tx, ty)
    // Inverse: p = center + (p' - center - (tx, ty)) / k
    const containerCenterX = containerWidth / 2;
    const containerCenterY = containerHeight / 2;
    
    const untransformedX = containerCenterX + (mouseX - containerCenterX - transform.x) / transform.k;
    const untransformedY = containerCenterY + (mouseY - containerCenterY - transform.y) / transform.k;
    
    // Step 2: Account for preserveAspectRatio="xMidYMid meet"
    // This centers the viewBox content within the SVG element
    const viewBoxAspect = svgWidth / svgHeight;
    const containerAspect = containerWidth / containerHeight;
    
    let renderedWidth: number;
    let renderedHeight: number;
    let offsetX: number;
    let offsetY: number;
    
    if (containerAspect > viewBoxAspect) {
      // Container is wider - viewBox content is constrained by height, centered horizontally
      renderedHeight = containerHeight;
      renderedWidth = containerHeight * viewBoxAspect;
      offsetX = (containerWidth - renderedWidth) / 2;
      offsetY = 0;
    } else {
      // Container is taller - viewBox content is constrained by width, centered vertically
      renderedWidth = containerWidth;
      renderedHeight = containerWidth / viewBoxAspect;
      offsetX = 0;
      offsetY = (containerHeight - renderedHeight) / 2;
    }
    
    // Step 3: Convert from untransformed container coords to viewBox coordinates
    // Account for the centering offset from preserveAspectRatio
    const svgAreaX = untransformedX - offsetX;
    const svgAreaY = untransformedY - offsetY;
    
    // Scale from rendered dimensions to viewBox dimensions
    const viewBoxX = (svgAreaX / renderedWidth) * svgWidth;
    const viewBoxY = (svgAreaY / renderedHeight) * svgHeight;
    
    // Step 4: Convert from viewBox coordinates to room coordinates (in feet)
    const roomRelX = (viewBoxX - roomX) / baseScale;
    const roomRelY = (viewBoxY - roomY) / baseScale;
    
    return { x: roomRelX, y: roomRelY };
  }, [transform, roomX, roomY, baseScale, svgWidth, svgHeight]);

  // Clamp position to zone boundaries
  const clampToZone = useCallback((pos: Point2D, zone: Zone): Point2D => {
    const padding = 0.5; // feet from zone edges
    return {
      x: Math.max(zone.boundary.x + padding, Math.min(zone.boundary.x + zone.boundary.width - padding, pos.x)),
      y: Math.max(zone.boundary.y + padding, Math.min(zone.boundary.y + zone.boundary.height - padding, pos.y)),
    };
  }, []);

  // Calculate new boundary during zone resize
  const calculateResizedBoundary = useCallback((
    startBoundary: Rectangle,
    handle: ResizeHandle,
    deltaX: number,
    deltaY: number
  ): Rectangle => {
    const minSize = 2; // Minimum zone size in feet
    let { x, y, width, height } = startBoundary;

    // Apply delta based on which handle is being dragged
    if (handle.includes("w")) {
      const newX = Math.max(0, Math.min(x + width - minSize, x + deltaX));
      width = width + (x - newX);
      x = newX;
    }
    if (handle.includes("e")) {
      width = Math.max(minSize, Math.min(roomLengthFt - x, width + deltaX));
    }
    if (handle.includes("n")) {
      const newY = Math.max(0, Math.min(y + height - minSize, y + deltaY));
      height = height + (y - newY);
      y = newY;
    }
    if (handle.includes("s")) {
      height = Math.max(minSize, Math.min(roomWidthFt - y, height + deltaY));
    }

    return { x, y, width, height };
  }, [roomLengthFt, roomWidthFt]);

  const updatePointerState = useCallback((clientX: number, clientY: number) => {
    const roomCoords = screenToRoomCoords(clientX, clientY);
    if (roomCoords) {
      const safeCursor = {
        x: Math.max(0, Math.min(roomLengthFt, roomCoords.x)),
        y: Math.max(0, Math.min(roomWidthFt, roomCoords.y)),
      };
      setCursorPos(safeCursor);

      if (draggingSpeaker) {
        const zone = zones.find((z) => z.id === draggingSpeaker.zoneId);
        if (zone) {
          setDragCurrentPos(clampToZone(roomCoords, zone));
        }
      }

      if (draggingSubwoofer) {
        const zone = zones.find((z) => z.id === draggingSubwoofer.zoneId);
        if (zone) {
          setDragCurrentPos(clampToZone(roomCoords, zone));
        }
      }

      // Handle zone resize
      if (resizingZone) {
        const deltaX = roomCoords.x - resizingZone.startMousePos.x;
        const deltaY = roomCoords.y - resizingZone.startMousePos.y;
        const newBoundary = calculateResizedBoundary(
          resizingZone.startBoundary,
          resizingZone.handle,
          deltaX,
          deltaY
        );
        setResizeCurrentBoundary(newBoundary);
      }
    }
  }, [calculateResizedBoundary, clampToZone, draggingSpeaker, draggingSubwoofer, resizingZone, roomLengthFt, roomWidthFt, screenToRoomCoords, zones]);

  // Interaction handlers
  // NOTE: We intentionally do NOT allow panning/zooming the room. Only draggable elements (speakers/subwoofers/handles)
  // and the slice overlay should move.

  const handlePointerMove = useCallback((e: PointerEvent<HTMLDivElement>) => {
    if ((draggingSpeaker || draggingSubwoofer || resizingZone) && pointerDownPosRef.current) {
      const dx = e.clientX - pointerDownPosRef.current.x;
      const dy = e.clientY - pointerDownPosRef.current.y;
      if (dx * dx + dy * dy > 9) {
        suppressClickRef.current = true;
      }
    }
    updatePointerState(e.clientX, e.clientY);
  }, [draggingSpeaker, draggingSubwoofer, resizingZone, updatePointerState]);

  const handlePointerUp = useCallback((e?: PointerEvent<HTMLDivElement>) => {
    // Commit speaker drag
    if (draggingSpeaker && dragCurrentPos && onSpeakerPositionChange) {
      onSpeakerPositionChange(draggingSpeaker.zoneId, draggingSpeaker.speakerIndex, dragCurrentPos);
    }
    
    // Commit subwoofer drag
    if (draggingSubwoofer && dragCurrentPos && onSubwooferPositionChange) {
      onSubwooferPositionChange(draggingSubwoofer.zoneId, draggingSubwoofer.subwooferIndex, dragCurrentPos);
    }

    // Commit zone resize
    if (resizingZone && resizeCurrentBoundary && onZoneBoundaryChange) {
      onZoneBoundaryChange(resizingZone.zoneId, resizeCurrentBoundary);
    }
    
    setDraggingSpeaker(null);
    setDraggingSubwoofer(null);
    setDragCurrentPos(null);
    setResizingZone(null);
    setResizeCurrentBoundary(null);
    pointerDownPosRef.current = null;
    if (e) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  }, [dragCurrentPos, draggingSpeaker, draggingSubwoofer, onSpeakerPositionChange, onSubwooferPositionChange, onZoneBoundaryChange, resizeCurrentBoundary, resizingZone]);

  const handleClickCapture = useCallback((e: MouseEvent<HTMLDivElement>) => {
    if (!suppressClickRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    // reset next tick so normal clicks still work after a pan
    requestAnimationFrame(() => {
      suppressClickRef.current = false;
    });
  }, []);

  const handleReset = () => {
    setTransform({ x: 0, y: 0, k: 1 });
  };

  // Start dragging a speaker
  const handleSpeakerDragStart = useCallback((
    e: PointerEvent<SVGGElement>,
    zoneId: string,
    speakerIndex: number,
    currentPos: Point2D
  ) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    if (!onSpeakerPositionChange) return;
    
    setDraggingSubwoofer(null);
    setDraggingSpeaker({ zoneId, speakerIndex, startPos: currentPos });
    setDragCurrentPos(currentPos);
    pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
    suppressClickRef.current = false;
    try {
      (containerRef.current ?? e.currentTarget).setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  }, [onSpeakerPositionChange]);

  // Start dragging a subwoofer
  const handleSubwooferDragStart = useCallback((
    e: PointerEvent<SVGGElement>,
    zoneId: string,
    subwooferIndex: number,
    currentPos: Point2D
  ) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    if (!onSubwooferPositionChange) return;
    
    setDraggingSpeaker(null);
    setDraggingSubwoofer({ zoneId, subwooferIndex, startPos: currentPos });
    setDragCurrentPos(currentPos);
    pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
    suppressClickRef.current = false;
    try {
      (containerRef.current ?? e.currentTarget).setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  }, [onSubwooferPositionChange]);

  // Start resizing a zone boundary
  const handleZoneResizeStart = useCallback((
    e: PointerEvent<SVGRectElement>,
    zoneId: string,
    handle: ResizeHandle,
    boundary: Rectangle
  ) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (!onZoneBoundaryChange) return;
    e.preventDefault();
    e.stopPropagation();
    
    const roomCoords = screenToRoomCoords(e.clientX, e.clientY);
    if (!roomCoords) return;
    
    setDraggingSpeaker(null);
    setDraggingSubwoofer(null);
    setResizingZone({
      zoneId,
      handle,
      startBoundary: boundary,
      startMousePos: roomCoords,
    });
    setResizeCurrentBoundary(boundary);
    pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
    suppressClickRef.current = false;
    try {
      (containerRef.current ?? e.currentTarget).setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  }, [onZoneBoundaryChange, screenToRoomCoords]);

  // Get cursor style for resize handle
  const getResizeCursor = (handle: ResizeHandle): string => {
    switch (handle) {
      case "n":
      case "s":
        return "ns-resize";
      case "e":
      case "w":
        return "ew-resize";
      case "ne":
      case "sw":
        return "nesw-resize";
      case "nw":
      case "se":
        return "nwse-resize";
      default:
        return "move";
    }
  };

  const speakerPlacements = useMemo(
    () => getSpeakerPlacementsWithOverrides(zones, zoneResults),
    [zones, zoneResults]
  );

  const subwooferPlacements = useMemo(
    () => getSubwooferPlacementsWithOverrides(zones, zoneResults, getSubwoofer),
    [zones, zoneResults, getSubwoofer]
  );

  const allSpeakerPlacements: EnrichedSpeakerPlacement[] = speakerPlacements.map((placementInfo) => {
    const isBeingDragged =
      draggingSpeaker?.zoneId === placementInfo.zone.id &&
      draggingSpeaker?.speakerIndex === placementInfo.speakerIndex;

    const finalPosition =
      isBeingDragged && dragCurrentPos
        ? dragCurrentPos
        : placementInfo.placement.position;

    return {
      ...placementInfo,
      placement: {
        ...placementInfo.placement,
        position: finalPosition,
      },
      hasOverride: placementInfo.hasOverride || isBeingDragged,
    };
  });

  const allSubwooferPlacements: EnrichedSubwooferPlacement[] = subwooferPlacements.map((placementInfo) => {
    const isBeingDragged =
      draggingSubwoofer?.zoneId === placementInfo.zoneId &&
      draggingSubwoofer?.subwooferIndex === placementInfo.subwooferIndex;

    const finalPosition =
      isBeingDragged && dragCurrentPos
        ? dragCurrentPos
        : placementInfo.position;

    return {
      ...placementInfo,
      position: finalPosition,
      hasOverride: placementInfo.hasOverride || isBeingDragged,
    };
  });

  // Check if any zone has overrides
  const hasAnyOverrides = zones.some(z => 
    (z.speakerOverrides && z.speakerOverrides.length > 0) || 
    (z.subwooferOverrides && z.subwooferOverrides.length > 0)
  );

  // Determine cursor based on drag state
  const getCursor = () => {
    if (draggingSpeaker || draggingSubwoofer) return "grabbing";
    if (resizingZone) return getResizeCursor(resizingZone.handle);
    return "crosshair";
  };

  if (!hasValidRoomDimensions) {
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
          <span style={{ color: COLORS.textMuted, fontSize: "0.75rem" }}>to visualize floor plan</span>
        </div>
      </div>
    );
  }

  return (
    <div
      className="layout-container"
      ref={containerRef}
      style={{
        width: "100%",
        height: "100%",
        position: "relative",
        overflow: "hidden",
        cursor: getCursor(),
        touchAction: "none",
        userSelect: "none",
        WebkitUserSelect: "none",
        WebkitTouchCallout: "none",
        background: `linear-gradient(180deg, ${COLORS.bgPrimary} 0%, ${COLORS.bgSecondary} 100%)`,
        borderRadius: "12px",
        // @ts-expect-error - non-standard but widely supported
        WebkitUserDrag: "none",
      }}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onClickCapture={handleClickCapture}
      onDragStart={(e) => e.preventDefault()}
    >
      {/* Noise texture overlay */}
      <div style={{
        position: "absolute",
        inset: 0,
        opacity: 0.03,
        backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)'/%3E%3C/svg%3E")`,
        pointerEvents: "none",
      }} />

      {/* HUD Overlay - Top Right */}
      <div
        style={{
          position: "absolute",
          top: "10px",
          right: "10px",
          zIndex: 10,
          display: "flex",
          gap: "5px",
        }}
        className="no-print"
      >
        {hasAnyOverrides && onResetPlacements && (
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
            className="btn-xs"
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
        )}
        <button
          onClick={handleReset}
          className="btn-xs"
          style={{
            background: COLORS.bgTertiary,
            border: `1px solid ${COLORS.structuralLine}`,
            color: COLORS.textSecondary,
            borderRadius: "4px",
            padding: "4px 8px",
            fontSize: "0.75rem",
            cursor: "pointer",
            boxShadow: "0 1px 2px rgba(0,0,0,0.2)",
            fontFamily: "'JetBrains Mono', monospace",
          }}
        >
          RESET VIEW
        </button>
      </div>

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
          <span>X: {cursorPos.x.toFixed(1)} {unitLabel(units)}</span>
          <span>Y: {cursorPos.y.toFixed(1)} {unitLabel(units)}</span>
        </div>
      </div>

      <svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        preserveAspectRatio="xMidYMid meet"
        style={{
          transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.k})`,
          transformOrigin: "center",
          transition: (draggingSpeaker || draggingSubwoofer) ? "none" : "transform 0.1s ease-out",
          opacity: isAnimated ? 1 : 0,
          userSelect: "none",
          // @ts-expect-error - non-standard but widely supported
          WebkitUserDrag: "none",
        }}
      >
        <defs>
          {/* Glow filter for hovered/active elements */}
          <filter id="glow-strong" x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="4" result="coloredBlur" />
            <feMerge>
              <feMergeNode in="coloredBlur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          <pattern
            id="grid"
            width={10 * baseScale}
            height={10 * baseScale}
            patternUnits="userSpaceOnUse"
          >
            <path
              d={`M ${10 * baseScale} 0 L 0 0 0 ${10 * baseScale}`}
              fill="none"
              stroke={COLORS.gridLine}
              strokeWidth={0.5 / transform.k}
            />
          </pattern>

          <marker
            id="arrow"
            viewBox="0 0 10 10"
            refX="5"
            refY="5"
            markerWidth={6 / transform.k}
            markerHeight={6 / transform.k}
            orient="auto-start-reverse"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" fill={COLORS.dimensionLine} />
          </marker>

          {/* Speaker coverage gradients - clean radial falloff */}
          {allSpeakerPlacements.map(({ placement, zone }) => {
            const results = zoneResults?.[zone.id];
            const minDb = 80;
            const maxDb = 110;
            const currentDb = results?.splDirectDb ?? 90;
            const intensity = Math.max(0.5, Math.min(0.9, (currentDb - minDb) / (maxDb - minDb)));
            
            return (
              <radialGradient key={`speaker-coverage-${placement.id}`} id={`speakerCoverage-${placement.id}`}>
                <stop offset="0%" stopColor={zone.color} stopOpacity={intensity * 0.6} />
                <stop offset="40%" stopColor={zone.color} stopOpacity={intensity * 0.35} />
                <stop offset="70%" stopColor={zone.color} stopOpacity={intensity * 0.15} />
                <stop offset="100%" stopColor={zone.color} stopOpacity={0} />
              </radialGradient>
            );
          })}

          {/* Subwoofer bass influence gradients */}
          {allSubwooferPlacements.map(({ id }) => (
            <radialGradient key={`bass-gradient-${id}`} id={`bassInfluence-${id}`}>
              <stop offset="0%" stopColor={COLORS.accentGreen} stopOpacity={0.25} />
              <stop offset="50%" stopColor={COLORS.accentGreen} stopOpacity={0.1} />
              <stop offset="100%" stopColor={COLORS.accentGreen} stopOpacity={0} />
            </radialGradient>
          ))}
        </defs>

        {/* Room Background */}
        <rect
          x={roomX}
          y={roomY}
          width={roomWidthPx}
          height={roomHeightPx}
          fill={COLORS.bgTertiary}
          stroke={COLORS.structuralLine}
          strokeWidth={2 / transform.k}
        />
        <rect
          x={roomX}
          y={roomY}
          width={roomWidthPx}
          height={roomHeightPx}
          fill="url(#grid)"
        />

        {/* Zone Overlays */}
        {zones.map((zone) => {
          const isActive = zone.id === activeZoneId;
          const isBeingResized = resizingZone?.zoneId === zone.id;
          
          // Use resize boundary if this zone is being resized
          const effectiveBoundary = isBeingResized && resizeCurrentBoundary
            ? resizeCurrentBoundary
            : zone.boundary;
          
          const zoneX = roomX + effectiveBoundary.x * baseScale;
          const zoneY = roomY + effectiveBoundary.y * baseScale;
          const zoneW = effectiveBoundary.width * baseScale;
          const zoneH = effectiveBoundary.height * baseScale;
          
          const handleSize = 8 / transform.k;
          const canResize = isActive && onZoneBoundaryChange && zones.length > 1;

          return (
            <g
              key={`zone-${zone.id}`}
              onClick={(e) => {
                e.stopPropagation();
                onZoneClick?.(zone.id);
              }}
              style={{ cursor: onZoneClick && !canResize ? "pointer" : "default" }}
            >
              {/* Zone fill */}
              <rect
                x={zoneX}
                y={zoneY}
                width={zoneW}
                height={zoneH}
                fill={zone.color}
                fillOpacity={isActive ? 0.08 : 0.02}
                stroke={zone.color}
                strokeWidth={(isActive ? 2.5 : 1) / transform.k}
                strokeDasharray={isActive ? "none" : `${5 / transform.k} ${3 / transform.k}`}
                strokeOpacity={isActive ? 0.9 : 0.4}
              />
              
              {/* Zone label */}
              {zones.length > 1 && (
                <text
                  x={zoneX + 8 / transform.k}
                  y={zoneY + 16 / transform.k}
                  fill={zone.color}
                  fontSize={12 / transform.k}
                  fontWeight={600}
                  fontFamily="'JetBrains Mono', monospace"
                  style={{ textShadow: `0 0 4px ${COLORS.bgPrimary}` }}
                >
                  {zone.name}
                </text>
              )}
              
              {/* Resize handles - only show for active zone when multiple zones exist */}
              {canResize && (
                <g data-diagram-draggable="true">
                  {/* Corner handles */}
                  {(["nw", "ne", "sw", "se"] as ResizeHandle[]).map((handle) => {
                    const hx = handle.includes("w") ? zoneX : zoneX + zoneW;
                    const hy = handle.includes("n") ? zoneY : zoneY + zoneH;
                    return (
                      <rect
                        key={handle}
                        x={hx - handleSize / 2}
                        y={hy - handleSize / 2}
                        width={handleSize}
                        height={handleSize}
                        fill={COLORS.accentCyan}
                        stroke={COLORS.bgPrimary}
                        strokeWidth={1 / transform.k}
                        style={{ cursor: getResizeCursor(handle) }}
                        onPointerDown={(e) => handleZoneResizeStart(e, zone.id, handle, zone.boundary)}
                      />
                    );
                  })}
                  
                  {/* Edge handles */}
                  {(["n", "s", "e", "w"] as ResizeHandle[]).map((handle) => {
                    let hx: number, hy: number, hw: number, hh: number;
                    if (handle === "n" || handle === "s") {
                      hx = zoneX + zoneW / 2 - handleSize;
                      hy = handle === "n" ? zoneY - handleSize / 2 : zoneY + zoneH - handleSize / 2;
                      hw = handleSize * 2;
                      hh = handleSize;
                    } else {
                      hx = handle === "w" ? zoneX - handleSize / 2 : zoneX + zoneW - handleSize / 2;
                      hy = zoneY + zoneH / 2 - handleSize;
                      hw = handleSize;
                      hh = handleSize * 2;
                    }
                    return (
                      <rect
                        key={handle}
                        x={hx}
                        y={hy}
                        width={hw}
                        height={hh}
                        fill={COLORS.accentCyan}
                        stroke={COLORS.bgPrimary}
                        strokeWidth={1 / transform.k}
                        rx={2 / transform.k}
                        style={{ cursor: getResizeCursor(handle) }}
                        onPointerDown={(e) => handleZoneResizeStart(e, zone.id, handle, zone.boundary)}
                      />
                    );
                  })}
                </g>
              )}
              
              {/* Zone dimensions label when active */}
              {isActive && zones.length > 1 && (
                <text
                  x={zoneX + zoneW / 2}
                  y={zoneY + zoneH + 14 / transform.k}
                  fill={zone.color}
                  fontSize={10 / transform.k}
                  fontFamily="'JetBrains Mono', monospace"
                  textAnchor="middle"
                  opacity={0.8}
                >
                  {effectiveBoundary.width.toFixed(1)} × {effectiveBoundary.height.toFixed(1)} {unitLabel(units)}
                </text>
              )}
            </g>
          );
        })}

        {/* Dimension Lines */}
        <g style={{ opacity: 0.8 }}>
          {/* Width (Vertical) */}
          <line
            x1={roomX - 25 / transform.k}
            y1={roomY}
            x2={roomX - 25 / transform.k}
            y2={roomY + roomHeightPx}
            stroke={COLORS.dimensionLine}
            strokeWidth={1 / transform.k}
            markerStart="url(#arrow)"
            markerEnd="url(#arrow)"
          />
          <text
            x={roomX - 35 / transform.k}
            y={roomY + roomHeightPx / 2}
            textAnchor="middle"
            dominantBaseline="middle"
            fill={COLORS.textSecondary}
            fontSize={12 / transform.k}
            fontWeight="500"
            fontFamily="'JetBrains Mono', monospace"
            transform={`rotate(-90, ${roomX - 35 / transform.k}, ${roomY + roomHeightPx / 2})`}
          >
            {roomWidth.toFixed(1)} {unitLabel(units)}
          </text>

          {/* Length (Horizontal) */}
          <line
            x1={roomX}
            y1={roomY - 25 / transform.k}
            x2={roomX + roomWidthPx}
            y2={roomY - 25 / transform.k}
            stroke={COLORS.dimensionLine}
            strokeWidth={1 / transform.k}
            markerStart="url(#arrow)"
            markerEnd="url(#arrow)"
          />
          <text
            x={roomX + roomWidthPx / 2}
            y={roomY - 35 / transform.k}
            textAnchor="middle"
            fill={COLORS.textSecondary}
            fontSize={12 / transform.k}
            fontWeight="500"
            fontFamily="'JetBrains Mono', monospace"
          >
            {roomLength.toFixed(1)} {unitLabel(units)}
          </text>
        </g>

        {/* Speaker Coverage Zones - Clean, one ring per speaker */}
        <g style={{ pointerEvents: "none" }}>
          {allSpeakerPlacements.map(({ placement, zone }) => {
            const x = roomX + placement.position.x * baseScale;
            const y = roomY + placement.position.y * baseScale;
            const radiusPx = placement.coverageRadius * baseScale;

            return (
              <g key={`coverage-${placement.id}`}>
                {/* Coverage fill gradient */}
                <circle
                  cx={x}
                  cy={y}
                  r={radiusPx}
                  fill={`url(#speakerCoverage-${placement.id})`}
                />
                
                {/* Single coverage boundary ring */}
                <circle
                  cx={x}
                  cy={y}
                  r={radiusPx}
                  fill="none"
                  stroke={zone.color}
                  strokeWidth={1.5 / transform.k}
                  strokeOpacity={0.6}
                />
              </g>
            );
          })}
        </g>

        {/* Subwoofer Bass Influence Zones */}
        <g style={{ pointerEvents: "none" }}>
          {allSubwooferPlacements.map(({ id, position, subwoofer }) => {
            const x = roomX + position.x * baseScale;
            const y = roomY + position.y * baseScale;
            
            // Bass influence radius based on subwoofer capability
            const baseInfluenceRadiusFt = 10;
            const sensitivityBonus = (subwoofer.sensitivityDb - 88) / 6;
            const influenceRadiusFt = baseInfluenceRadiusFt + sensitivityBonus * 2;
            const influenceRadiusPx = influenceRadiusFt * baseScale;

            return (
              <g key={`bass-zone-${id}`}>
                {/* Bass coverage fill */}
                <circle
                  cx={x}
                  cy={y}
                  r={influenceRadiusPx}
                  fill={`url(#bassInfluence-${id})`}
                />
                {/* Single bass boundary ring */}
                <circle
                  cx={x}
                  cy={y}
                  r={influenceRadiusPx}
                  fill="none"
                  stroke={COLORS.accentGreen}
                  strokeWidth={1 / transform.k}
                  strokeOpacity={0.4}
                  strokeDasharray={`${8 / transform.k} ${4 / transform.k}`}
                />
              </g>
            );
          })}
        </g>

        {/* Speakers - Clean source icons */}
        {allSpeakerPlacements.map(({ placement, zone, speakerIndex, hasOverride }) => {
          const x = roomX + placement.position.x * baseScale;
          const y = roomY + placement.position.y * baseScale;
          const isHovered = hoveredSpeaker === placement.id;
          const isDragging = draggingSpeaker?.zoneId === zone.id && draggingSpeaker?.speakerIndex === speakerIndex;
          const canDrag = !!onSpeakerPositionChange;
          const iconSize = 5 / transform.k;

          return (
            <g
              key={placement.id}
              data-diagram-draggable="true"
              onMouseEnter={() => !isDragging && setHoveredSpeaker(placement.id)}
              onMouseLeave={() => !isDragging && setHoveredSpeaker(null)}
              onPointerDown={(e) => handleSpeakerDragStart(e, zone.id, speakerIndex, placement.position)}
              style={{ cursor: canDrag ? (isDragging ? "grabbing" : "grab") : "pointer" }}
            >
              {/* Speaker body */}
              <circle
                cx={x}
                cy={y}
                r={iconSize}
                fill={COLORS.bgPrimary}
                stroke={isDragging ? COLORS.accentCyan : zone.color}
                strokeWidth={(isDragging ? 2.5 : 2) / transform.k}
                style={{
                  filter: (isHovered || isDragging) ? "url(#glow-strong)" : undefined,
                  transition: isDragging ? "none" : "all 0.15s ease",
                }}
              />
              
              {/* Speaker driver (center dot) */}
              <circle
                cx={x}
                cy={y}
                r={iconSize * 0.4}
                fill={isDragging ? COLORS.accentCyan : zone.color}
              />
              
              {/* Manual position indicator */}
              {hasOverride && !isDragging && (
                <circle
                  cx={x + iconSize * 1.4}
                  cy={y - iconSize * 1.4}
                  r={2 / transform.k}
                  fill={COLORS.accentAmber}
                  style={{ pointerEvents: "none" }}
                />
              )}

              {/* Hover label */}
              {(isHovered || isDragging) && (
                <text
                  x={x}
                  y={y - iconSize * 2.5}
                  textAnchor="middle"
                  fill={COLORS.textPrimary}
                  fontSize={9 / transform.k}
                  fontWeight={600}
                  fontFamily="'JetBrains Mono', monospace"
                  style={{ 
                    textShadow: `0 0 4px ${COLORS.bgPrimary}`,
                    pointerEvents: "none",
                  }}
                >
                  {isDragging ? "DRAG" : `SPK ${speakerIndex + 1}`}
                </text>
              )}
            </g>
          );
        })}

        {/* Subwoofers - Clean bass source icons */}
        {allSubwooferPlacements.map(({ id, zoneId, subwooferIndex, position, hasOverride }) => {
          const zone = zones.find(z => z.id === zoneId);
          if (!zone) return null;
          
          const x = roomX + position.x * baseScale;
          const y = roomY + position.y * baseScale;
          const isHovered = hoveredSubwoofer === id;
          const isDragging = draggingSubwoofer?.zoneId === zoneId && draggingSubwoofer?.subwooferIndex === subwooferIndex;
          const canDrag = !!onSubwooferPositionChange;
          const size = 6 / transform.k;
          
          const subColor = isDragging ? COLORS.accentCyan : COLORS.accentGreen;

          return (
            <g
              key={id}
              data-diagram-draggable="true"
              onMouseEnter={() => !isDragging && setHoveredSubwoofer(id)}
              onMouseLeave={() => !isDragging && setHoveredSubwoofer(null)}
              onPointerDown={(e) => handleSubwooferDragStart(e, zoneId, subwooferIndex, position)}
              style={{ cursor: canDrag ? (isDragging ? "grabbing" : "grab") : "pointer" }}
            >
              {/* Subwoofer body */}
              <rect
                x={x - size}
                y={y - size}
                width={size * 2}
                height={size * 2}
                rx={2 / transform.k}
                fill={COLORS.bgPrimary}
                stroke={subColor}
                strokeWidth={(isDragging ? 2.5 : 2) / transform.k}
                style={{
                  filter: (isHovered || isDragging) ? "url(#glow-strong)" : undefined,
                  transition: isDragging ? "none" : "all 0.15s ease",
                }}
              />
              
              {/* Bass driver */}
              <rect
                x={x - size * 0.4}
                y={y - size * 0.4}
                width={size * 0.8}
                height={size * 0.8}
                rx={1 / transform.k}
                fill={subColor}
              />

              {/* Manual position indicator */}
              {hasOverride && !isDragging && (
                <circle
                  cx={x + size * 1.4}
                  cy={y - size * 1.4}
                  r={2 / transform.k}
                  fill={COLORS.accentAmber}
                  style={{ pointerEvents: "none" }}
                />
              )}

              {/* Hover label */}
              {(isHovered || isDragging) && (
                <text
                  x={x}
                  y={y - size * 2.2}
                  textAnchor="middle"
                  fill={COLORS.textPrimary}
                  fontSize={9 / transform.k}
                  fontWeight={600}
                  fontFamily="'JetBrains Mono', monospace"
                  style={{ 
                    textShadow: `0 0 4px ${COLORS.bgPrimary}`,
                    pointerEvents: "none",
                  }}
                >
                  {isDragging ? "DRAG" : `SUB ${subwooferIndex + 1}`}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {/* Zone Legend */}
      {zones.length > 1 && (
        <div
          className="zone-legend no-print"
          style={{
            position: "absolute",
            bottom: "10px",
            left: "10px",
            background: "rgba(17, 24, 32, 0.9)",
            border: `1px solid ${COLORS.structuralLine}`,
            padding: "8px 12px",
            borderRadius: "6px",
            boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
            fontSize: "0.75rem",
            backdropFilter: "blur(4px)",
          }}
        >
          {zones.map((zone) => {
            const results = zoneResults?.[zone.id];
            return (
              <div
                key={zone.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  marginBottom: "4px",
                  cursor: onZoneClick ? "pointer" : "default",
                  opacity: activeZoneId && activeZoneId !== zone.id ? 0.6 : 1,
                  color: COLORS.textPrimary,
                  fontFamily: "'JetBrains Mono', monospace",
                }}
                onClick={() => onZoneClick?.(zone.id)}
              >
                <div
                  style={{
                    width: "10px",
                    height: "10px",
                    borderRadius: "2px",
                    backgroundColor: zone.color,
                    boxShadow: `0 0 6px ${zone.color}66`,
                  }}
                />
                <span style={{ fontWeight: 500 }}>{zone.name}</span>
                {results?.valid && (
                  <span style={{ color: COLORS.textMuted }}>
                    ({results.totalSpeakers} spk{results.subwoofersSelected > 0 ? `, ${results.subwoofersSelected} sub` : ""})
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
