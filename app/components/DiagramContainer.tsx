"use client";

import { useState, MouseEvent } from "react";
import type { Units, Zone, ZoneResults, ListenerPosture, SubwooferSpecs, Point2D, Rectangle } from "@/lib/types";
import LayoutDiagram from "./LayoutDiagram";
import ElevationView from "./ElevationView";

type ViewMode = "floorplan" | "elevation";

interface DiagramContainerProps {
  units: Units;
  roomLength: number;
  roomWidth: number;
  speakerHeight: number;
  listenerPosture: ListenerPosture;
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

export default function DiagramContainer({
  units,
  roomLength,
  roomWidth,
  speakerHeight,
  listenerPosture,
  zones,
  zoneResults,
  activeZoneId,
  onZoneClick,
  getSubwoofer,
  onSpeakerPositionChange,
  onSubwooferPositionChange,
  onResetPlacements,
  onZoneBoundaryChange,
}: DiagramContainerProps) {
  const [viewMode, setViewMode] = useState<ViewMode>("floorplan");
  const [slicePosition, setSlicePosition] = useState(0.5); // 0-1
  const [sliceDirection, setSliceDirection] = useState<"lengthwise" | "widthwise">("widthwise");
  const [isDraggingSlice, setIsDraggingSlice] = useState(false);

  const handleSliceMouseDown = (e: MouseEvent) => {
    e.stopPropagation();
    setIsDraggingSlice(true);
  };

  const handleSliceMouseMove = (e: MouseEvent, containerRect: DOMRect, roomRect: { x: number; y: number; width: number; height: number }) => {
    if (!isDraggingSlice) return;

    const mouseX = e.clientX - containerRect.left;
    const mouseY = e.clientY - containerRect.top;

    if (sliceDirection === "widthwise") {
      // Horizontal line - position along height (y)
      const relY = (mouseY - roomRect.y) / roomRect.height;
      setSlicePosition(Math.max(0.05, Math.min(0.95, relY)));
    } else {
      // Vertical line - position along width (x)
      const relX = (mouseX - roomRect.x) / roomRect.width;
      setSlicePosition(Math.max(0.05, Math.min(0.95, relX)));
    }
  };

  const handleSliceMouseUp = () => {
    setIsDraggingSlice(false);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%" }}>
      {/* View Toggle */}
      <div
        className="no-print"
        style={{
          display: "flex",
          gap: "8px",
          marginBottom: "12px",
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", borderRadius: "6px", overflow: "hidden", border: "1px solid #e5e7eb" }}>
          <button
            onClick={() => setViewMode("floorplan")}
            style={{
              padding: "6px 14px",
              fontSize: "0.8rem",
              fontWeight: 500,
              border: "none",
              cursor: "pointer",
              background: viewMode === "floorplan" ? "var(--sonance-copper)" : "white",
              color: viewMode === "floorplan" ? "white" : "#374151",
              transition: "all 0.15s",
            }}
          >
            Floor Plan
          </button>
          <button
            onClick={() => setViewMode("elevation")}
            style={{
              padding: "6px 14px",
              fontSize: "0.8rem",
              fontWeight: 500,
              border: "none",
              borderLeft: "1px solid #e5e7eb",
              cursor: "pointer",
              background: viewMode === "elevation" ? "var(--sonance-copper)" : "white",
              color: viewMode === "elevation" ? "white" : "#374151",
              transition: "all 0.15s",
            }}
          >
            Elevation
          </button>
        </div>

        {/* Slice controls - only show in elevation mode */}
        {viewMode === "elevation" && (
          <div style={{ display: "flex", gap: "8px", alignItems: "center", marginLeft: "auto" }}>
            <label style={{ fontSize: "0.75rem", color: "#6b7280" }}>Slice:</label>
            <select
              value={sliceDirection}
              onChange={(e) => setSliceDirection(e.target.value as "lengthwise" | "widthwise")}
              style={{
                padding: "4px 8px",
                fontSize: "0.75rem",
                borderRadius: "4px",
                border: "1px solid #e5e7eb",
              }}
            >
              <option value="widthwise">Across Width</option>
              <option value="lengthwise">Along Length</option>
            </select>
            <span style={{ fontSize: "0.7rem", color: "#9ca3af" }}>Position:</span>
            <input
              type="range"
              min="0.05"
              max="0.95"
              step="0.01"
              value={slicePosition}
              onChange={(e) => setSlicePosition(parseFloat(e.target.value))}
              style={{ width: "80px" }}
              title="Move the cross-section slice line to see different positions in the room"
            />
            <span style={{ fontSize: "0.65rem", color: "#9ca3af", minWidth: "32px" }}>
              {Math.round(slicePosition * 100)}%
            </span>
          </div>
        )}
      </div>

      {/* Diagram Area */}
      <div style={{ flex: 1, position: "relative", minHeight: "400px" }}>
        {viewMode === "floorplan" ? (
          <LayoutDiagramWithSlice
            units={units}
            roomLength={roomLength}
            roomWidth={roomWidth}
            zones={zones}
            zoneResults={zoneResults}
            activeZoneId={activeZoneId}
            onZoneClick={onZoneClick}
            slicePosition={slicePosition}
            sliceDirection={sliceDirection}
            onSlicePositionChange={setSlicePosition}
            showSliceLine={true}
            getSubwoofer={getSubwoofer}
            onSpeakerPositionChange={onSpeakerPositionChange}
            onSubwooferPositionChange={onSubwooferPositionChange}
            onResetPlacements={onResetPlacements}
            onZoneBoundaryChange={onZoneBoundaryChange}
          />
        ) : (
          <ElevationView
            units={units}
            roomLength={roomLength}
            roomWidth={roomWidth}
            speakerHeight={speakerHeight}
            listenerPosture={listenerPosture}
            zones={zones}
            zoneResults={zoneResults}
            slicePosition={slicePosition}
            sliceDirection={sliceDirection}
            getSubwoofer={getSubwoofer}
            onSpeakerPositionChange={onSpeakerPositionChange}
            onSubwooferPositionChange={onSubwooferPositionChange}
            onResetPlacements={onResetPlacements}
          />
        )}
      </div>
    </div>
  );
}

// Extended LayoutDiagram with slice line overlay
interface LayoutDiagramWithSliceProps {
  units: Units;
  roomLength: number;
  roomWidth: number;
  zones: Zone[];
  zoneResults?: Record<string, ZoneResults>;
  activeZoneId?: string | null;
  onZoneClick?: (zoneId: string) => void;
  slicePosition: number;
  sliceDirection: "lengthwise" | "widthwise";
  onSlicePositionChange: (position: number) => void;
  showSliceLine: boolean;
  getSubwoofer?: (id: string) => SubwooferSpecs | undefined;
  // Drag-and-drop callbacks
  onSpeakerPositionChange?: (zoneId: string, speakerIndex: number, position: Point2D) => void;
  onSubwooferPositionChange?: (zoneId: string, subwooferIndex: number, position: Point2D) => void;
  onResetPlacements?: (zoneId: string) => void;
  // Zone boundary editing
  onZoneBoundaryChange?: (zoneId: string, boundary: Rectangle) => void;
}

function LayoutDiagramWithSlice({
  units,
  roomLength,
  roomWidth,
  zones,
  zoneResults,
  activeZoneId,
  onZoneClick,
  slicePosition,
  sliceDirection,
  onSlicePositionChange,
  showSliceLine,
  getSubwoofer,
  onSpeakerPositionChange,
  onSubwooferPositionChange,
  onResetPlacements,
  onZoneBoundaryChange,
}: LayoutDiagramWithSliceProps) {
  const [isDragging, setIsDragging] = useState(false);

  return (
    <div
      style={{ position: "relative", width: "100%", height: "100%" }}
      onMouseUp={() => setIsDragging(false)}
      onMouseLeave={() => setIsDragging(false)}
    >
      <LayoutDiagram
        units={units}
        roomLength={roomLength}
        roomWidth={roomWidth}
        zones={zones}
        zoneResults={zoneResults}
        activeZoneId={activeZoneId}
        onZoneClick={onZoneClick}
        getSubwoofer={getSubwoofer}
        onSpeakerPositionChange={onSpeakerPositionChange}
        onSubwooferPositionChange={onSubwooferPositionChange}
        onResetPlacements={onResetPlacements}
        onZoneBoundaryChange={onZoneBoundaryChange}
      />

      {/* Slice line overlay */}
      {showSliceLine && (
        <SliceLineOverlay
          slicePosition={slicePosition}
          sliceDirection={sliceDirection}
          onPositionChange={onSlicePositionChange}
          isDragging={isDragging}
          setIsDragging={setIsDragging}
        />
      )}
    </div>
  );
}

interface SliceLineOverlayProps {
  slicePosition: number;
  sliceDirection: "lengthwise" | "widthwise";
  onPositionChange: (position: number) => void;
  isDragging: boolean;
  setIsDragging: (dragging: boolean) => void;
}

function SliceLineOverlay({
  slicePosition,
  sliceDirection,
  onPositionChange,
  isDragging,
  setIsDragging,
}: SliceLineOverlayProps) {
  const handleMouseDown = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (!isDragging) return;

    const container = e.currentTarget;
    const rect = container.getBoundingClientRect();

    if (sliceDirection === "widthwise") {
      const relY = (e.clientY - rect.top) / rect.height;
      onPositionChange(Math.max(0.05, Math.min(0.95, relY)));
    } else {
      const relX = (e.clientX - rect.left) / rect.width;
      onPositionChange(Math.max(0.05, Math.min(0.95, relX)));
    }
  };

  const positionPercent = `${slicePosition * 100}%`;

  return (
    <div
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        pointerEvents: isDragging ? "auto" : "none",
      }}
      onMouseMove={handleMouseMove}
      onMouseUp={() => setIsDragging(false)}
    >
      {/* Slice line */}
      <div
        style={{
          position: "absolute",
          ...(sliceDirection === "widthwise"
            ? {
                top: positionPercent,
                left: "10%",
                right: "10%",
                height: "3px",
                cursor: "ns-resize",
                transform: "translateY(-50%)",
              }
            : {
                left: positionPercent,
                top: "10%",
                bottom: "10%",
                width: "3px",
                cursor: "ew-resize",
                transform: "translateX(-50%)",
              }),
          background: "#F59E0B",
          boxShadow: "0 0 6px rgba(245, 158, 11, 0.5)",
          pointerEvents: "auto",
          zIndex: 100,
        }}
        onMouseDown={handleMouseDown}
      >
        {/* Drag handle indicator */}
        <div
          style={{
            position: "absolute",
            ...(sliceDirection === "widthwise"
              ? {
                  left: "50%",
                  top: "50%",
                  transform: "translate(-50%, -50%)",
                  width: "24px",
                  height: "12px",
                }
              : {
                  left: "50%",
                  top: "50%",
                  transform: "translate(-50%, -50%)",
                  width: "12px",
                  height: "24px",
                }),
            background: "#F59E0B",
            borderRadius: "4px",
            border: "2px solid white",
            boxShadow: "0 1px 4px rgba(0,0,0,0.3)",
          }}
        />
      </div>

      {/* Label */}
      <div
        style={{
          position: "absolute",
          ...(sliceDirection === "widthwise"
            ? {
                top: positionPercent,
                right: "5%",
                transform: "translateY(-50%)",
              }
            : {
                left: positionPercent,
                top: "5%",
                transform: "translateX(-50%)",
              }),
          background: "#F59E0B",
          color: "white",
          padding: "2px 6px",
          borderRadius: "3px",
          fontSize: "0.65rem",
          fontWeight: 600,
          pointerEvents: "none",
          zIndex: 101,
        }}
      >
        Slice
      </div>
    </div>
  );
}
