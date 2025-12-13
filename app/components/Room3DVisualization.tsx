"use client";

import { useRef, useState, useMemo, Suspense, useCallback, useEffect } from "react";
import type { MutableRefObject } from "react";
import { Canvas, useFrame, useThree, ThreeEvent } from "@react-three/fiber";
import {
  OrbitControls,
  Grid,
  Html,
  PerspectiveCamera,
  Line,
  ContactShadows,
  GizmoHelper,
  GizmoViewport,
} from "@react-three/drei";
import * as THREE from "three";
import type { Units, Zone, ZoneResults, SubwooferSpecs, ListenerPosture, Point2D } from "@/lib/types";
import { toFeet, EAR_HEIGHT_STANDING_FT, EAR_HEIGHT_SEATED_FT, dispersionToHalfAngleRad } from "@/lib/calc";
import { getSpeakerById } from "@/data/speakers";
import {
  getSpeakerPlacementsWithOverrides,
  getSubwooferPlacementsWithOverrides,
  type EnrichedSpeakerPlacement,
  type EnrichedSubwooferPlacement,
} from "@/lib/calc/placements";

// SPL calculation constants
const FT_TO_M = 0.3048;

// ============================================================
// TYPES
// ============================================================

interface RoomDimensions {
  length: number; // feet
  width: number; // feet
  height: number; // feet
}

interface AcousticElement {
  id: string;
  type: "bass-trap" | "absorption" | "diffuser";
  position: [number, number, number];
  rotation: [number, number, number];
  dimensions: [number, number, number];
  wall: "north" | "south" | "east" | "west" | "ceiling" | "floor" | "corner";
}

interface Room3DVisualizationProps {
  roomLength?: number;
  roomWidth?: number;
  roomHeight?: number;
  units?: Units;
  onClose?: () => void;
  // New props for speaker data
  zones?: Zone[];
  zoneResults?: Record<string, ZoneResults>;
  speakerHeight?: number;
  listenerPosture?: ListenerPosture;
  getSubwoofer?: (id: string) => SubwooferSpecs | undefined;
  // Callback for speaker position updates (drag)
  onSpeakerPositionUpdate?: (zoneId: string, speakerIndex: number, position: Point2D) => void;
}

type CameraCommandType = "overview" | "top" | "focusAvatar" | "walkthrough";
type CameraCommand = { id: number; type: CameraCommandType };
type OrbitTargetMode = "avatar" | "room";

// ============================================================
// CONSTANTS
// ============================================================

const COLORS = {
  // Acoustic treatments
  bassTrap: "#3b82f6",
  bassTrapEmissive: "#1d4ed8",
  absorption: "#ef4444",
  absorptionEmissive: "#b91c1c",
  diffuser: "#22c55e",
  diffuserEmissive: "#15803d",
  // Room
  wall: "#334155",
  wallTransparent: "#475569",
  floor: "#1e293b",
  ceiling: "#1e293b",
  grid: "#64748b",
  // SPL visualization
  splHigh: "#ef4444",
  splMid: "#f59e0b",
  splLow: "#22c55e",
  splCool: "#3b82f6",
  // Speakers
  speakerBody: "#1e293b",
  speakerCone: "#64748b",
  subwoofer: "#10b981",
  // Reference
  earHeight: "#22c55e",
  // Avatar
  avatarBody: "#64748b",
  avatarSkin: "#d4a574",
  avatarEarGlow: "#00ff88",
};

// ============================================================
// CAMERA FIT HELPERS
// ============================================================

/**
 * Compute optimal camera distance to frame the room nicely
 * Returns { distance, position } for an isometric view that fits the room
 */
function computeIsometricCameraFit(
  length: number,
  width: number,
  height: number,
  fovDeg: number = 50,
  paddingFactor: number = 1.35
): { distance: number; position: [number, number, number] } {
  // Calculate the bounding sphere radius of the room
  const diagonalXZ = Math.sqrt(length * length + width * width);
  const diagonal3D = Math.sqrt(diagonalXZ * diagonalXZ + height * height);
  const boundingRadius = diagonal3D / 2;

  // Calculate the distance needed to fit the bounding sphere in view
  const fovRad = (fovDeg * Math.PI) / 180;
  const distance = (boundingRadius / Math.sin(fovRad / 2)) * paddingFactor;

  // Position camera at isometric angle (looking from corner)
  // Use normalized diagonal direction, elevated above the room
  const angle = Math.PI / 4; // 45 degrees
  const elevation = 0.4; // How much to elevate (0 = horizontal, 1 = top-down)
  
  const centerX = length / 2;
  const centerY = height / 2;
  const centerZ = width / 2;
  
  const offsetX = Math.cos(angle) * distance * Math.cos(elevation * Math.PI / 2);
  const offsetZ = Math.sin(angle) * distance * Math.cos(elevation * Math.PI / 2);
  const offsetY = distance * Math.sin(elevation * Math.PI / 2) + height * 0.3;

  return {
    distance,
    position: [
      centerX + offsetX,
      centerY + offsetY,
      centerZ + offsetZ,
    ],
  };
}

// ============================================================
// SPL CALCULATION HELPERS
// ============================================================

/**
 * Calculate SPL at a specific point from all speakers
 * Returns actual dB value based on speaker sensitivity and distance
 */
function calculateSplAtPoint(
  px: number, 
  py: number, 
  pz: number,
  speakers: EnrichedSpeakerPlacement[],
  speakerHeightFt: number,
  zoneResults?: Record<string, ZoneResults>
): number {
  if (speakers.length === 0) return 0;

  // Sum sound pressure (not dB directly - convert to pressure first)
  let totalPressure = 0;

  speakers.forEach(({ placement, zone }) => {
    const speaker = getSpeakerById(zone.speakerId);
    if (!speaker) return;

    const speakerX = placement.position.x;
    const speakerY = speakerHeightFt;
    const speakerZ = placement.position.y;

    const dx = px - speakerX;
    const dy = py - speakerY;
    const dz = pz - speakerZ;
    const distanceFt = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const distanceM = Math.max(distanceFt * FT_TO_M, 0.1);

    // Calculate SPL at 1m: Sensitivity + 10*log10(power)
    const tapWatts = zone.tapWatts || speaker.tapsWatts[0];
    const spl1m = speaker.sensitivityDb + 10 * Math.log10(tapWatts);
    
    // SPL at distance using inverse square law: SPL(d) = SPL(1m) - 20*log10(d)
    const splAtDistance = spl1m - 20 * Math.log10(distanceM);
    
    // Convert dB to pressure ratio (relative to reference)
    // P = 10^(SPL/20)
    const pressureRatio = Math.pow(10, splAtDistance / 20);
    totalPressure += pressureRatio * pressureRatio; // Sum squares for incoherent sources
  });

  // Convert back to dB
  // Combined SPL = 10 * log10(sum of pressure^2)
  if (totalPressure === 0) return 0;
  const combinedSpl = 10 * Math.log10(totalPressure);
  
  return combinedSpl;
}

/**
 * Get SPL color based on dB level
 */
function getSplColor(splDb: number, minDb: number = 50, maxDb: number = 95): THREE.Color {
  const normalized = Math.max(0, Math.min(1, (splDb - minDb) / (maxDb - minDb)));
  
  const color = new THREE.Color();
  
  if (normalized > 0.75) {
    // Red - hotspot
    color.setHex(0xef4444);
  } else if (normalized > 0.55) {
    // Orange - high
    color.setHex(0xf59e0b);
  } else if (normalized > 0.35) {
    // Green - good
    color.setHex(0x22c55e);
  } else if (normalized > 0.15) {
    // Blue - low
    color.setHex(0x3b82f6);
  } else {
    // Purple - deadspot
    color.setHex(0x8b5cf6);
  }
  
  return color;
}

/**
 * Get SPL status text and color for display
 */
function getSplStatus(splDb: number, targetSpl: number = 75, noiseFloor: number = 45): {
  status: string;
  color: string;
  snr: number;
} {
  const snr = splDb - noiseFloor;
  
  if (splDb >= targetSpl + 6) {
    return { status: "HOTSPOT", color: "#ef4444", snr };
  } else if (splDb >= targetSpl) {
    return { status: "OPTIMAL", color: "#22c55e", snr };
  } else if (splDb >= targetSpl - 6) {
    return { status: "ACCEPTABLE", color: "#f59e0b", snr };
  } else {
    return { status: "DEADSPOT", color: "#8b5cf6", snr };
  }
}

// ============================================================
// HUMAN AVATAR COMPONENT
// ============================================================

interface HumanAvatarProps {
  position: [number, number, number];
  earHeightFt: number;
  isSeated: boolean;
  isSelected: boolean;
  onSelect: () => void;
  currentSplDb: number;
  showFloatingLabel?: boolean; // Hide when walkthrough HUD is visible
}

function HumanAvatar({
  position,
  earHeightFt,
  isSeated,
  isSelected,
  onSelect,
  currentSplDb,
  showFloatingLabel = true,
}: HumanAvatarProps) {
  const groupRef = useRef<THREE.Group>(null);
  const earGlowRef = useRef<THREE.Mesh>(null);
  const beaconRef = useRef<THREE.Mesh>(null);
  const pulseRingRef = useRef<THREE.Mesh>(null);
  const pulseRing2Ref = useRef<THREE.Mesh>(null);
  const [isHovered, setIsHovered] = useState(false);

  // Animate ear glow, beacon, and pulsing floor ring
  useFrame((state) => {
    const time = state.clock.elapsedTime;
    
    if (earGlowRef.current) {
      const material = earGlowRef.current.material as THREE.MeshStandardMaterial;
      // Pulse faster at higher SPL
      const pulseSpeed = 1 + (currentSplDb - 60) / 20;
      const pulse = 0.5 + Math.sin(time * pulseSpeed) * 0.5;
      material.emissiveIntensity = 0.3 + pulse * 0.7;

      // Scale the glow ring
      const scale = 1 + pulse * 0.2;
      earGlowRef.current.scale.setScalar(scale);
    }
    
    // Animate vertical beacon
    if (beaconRef.current) {
      const beaconMaterial = beaconRef.current.material as THREE.MeshStandardMaterial;
      const beaconPulse = 0.3 + Math.sin(time * 2) * 0.15;
      beaconMaterial.opacity = beaconPulse;
    }
    
    // Animate pulsing floor rings (expanding outward)
    if (pulseRingRef.current) {
      const ringMaterial = pulseRingRef.current.material as THREE.MeshBasicMaterial;
      const ringScale = 1 + (time % 2) * 0.8; // Expand from 1 to 2.6 over 2 seconds
      const ringOpacity = Math.max(0, 0.6 - (time % 2) * 0.3); // Fade out as it expands
      pulseRingRef.current.scale.setScalar(ringScale);
      ringMaterial.opacity = ringOpacity;
    }
    
    if (pulseRing2Ref.current) {
      const ring2Material = pulseRing2Ref.current.material as THREE.MeshBasicMaterial;
      const ring2Scale = 1 + ((time + 1) % 2) * 0.8; // Offset by 1 second
      const ring2Opacity = Math.max(0, 0.6 - ((time + 1) % 2) * 0.3);
      pulseRing2Ref.current.scale.setScalar(ring2Scale);
      ring2Material.opacity = ring2Opacity;
    }
  });

  // Height calculations
  const totalHeight = isSeated ? 4.0 : 5.75; // feet
  const torsoHeight = isSeated ? 2.0 : 2.5;
  const headRadius = 0.4;
  const bodyRadius = 0.5;
  
  // Position ear at correct height
  const earY = earHeightFt;
  const headY = earY;
  const torsoY = headY - headRadius - torsoHeight / 2;
  const legsY = isSeated ? torsoY - torsoHeight / 2 - 0.5 : torsoY - torsoHeight / 2 - 1.5;

  return (
    <group ref={groupRef} position={position}>
      {/* ALWAYS-VISIBLE LOCATOR AIDS */}
      
      {/* Vertical beacon cylinder - visible through clutter */}
      <mesh 
        ref={beaconRef}
        position={[0, earHeightFt / 2, 0]}
      >
        <cylinderGeometry args={[0.15, 0.3, earHeightFt + 2, 16, 1, true]} />
        <meshStandardMaterial 
          color="#B87333"
          emissive="#B87333"
          emissiveIntensity={0.8}
          transparent
          opacity={0.35}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      
      {/* Pulsing floor ring 1 - expanding animation */}
      <mesh 
        ref={pulseRingRef}
        rotation={[-Math.PI / 2, 0, 0]} 
        position={[0, 0.03, 0]}
      >
        <ringGeometry args={[1.0, 1.15, 32]} />
        <meshBasicMaterial 
          color="#B87333" 
          transparent 
          opacity={0.5}
          depthWrite={false}
        />
      </mesh>
      
      {/* Pulsing floor ring 2 - offset timing */}
      <mesh 
        ref={pulseRing2Ref}
        rotation={[-Math.PI / 2, 0, 0]} 
        position={[0, 0.025, 0]}
      >
        <ringGeometry args={[1.0, 1.15, 32]} />
        <meshBasicMaterial 
          color="#B87333" 
          transparent 
          opacity={0.5}
          depthWrite={false}
        />
      </mesh>
      
      {/* Solid base ring - always visible */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
        <ringGeometry args={[0.9, 1.1, 32]} />
        <meshBasicMaterial 
          color="#B87333" 
          transparent 
          opacity={0.7}
        />
      </mesh>
      
      {/* Selection ring on floor */}
      {isSelected && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}>
          <ringGeometry args={[1.2, 1.4, 32]} />
          <meshBasicMaterial color="#22c55e" transparent opacity={0.8} />
        </mesh>
      )}

      {/* Hover ring */}
      {isHovered && !isSelected && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
          <ringGeometry args={[1.15, 1.3, 32]} />
          <meshBasicMaterial color="#94a3b8" transparent opacity={0.5} />
        </mesh>
      )}

      {/* Shadow on floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <circleGeometry args={[0.6, 32]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.3} />
      </mesh>

      {/* Legs/Base */}
      {isSeated ? (
        // Seated - show chair-like base
        <group position={[0, legsY, 0]}>
          <mesh>
            <boxGeometry args={[0.8, 0.3, 0.6]} />
            <meshStandardMaterial color="#475569" />
          </mesh>
          {/* Bent legs */}
          <mesh position={[0.25, 0.3, 0.35]}>
            <capsuleGeometry args={[0.12, 0.6, 8, 16]} />
            <meshStandardMaterial color={COLORS.avatarBody} />
          </mesh>
          <mesh position={[-0.25, 0.3, 0.35]}>
            <capsuleGeometry args={[0.12, 0.6, 8, 16]} />
            <meshStandardMaterial color={COLORS.avatarBody} />
          </mesh>
        </group>
      ) : (
        // Standing - show legs
        <group position={[0, legsY, 0]}>
          <mesh position={[0.2, 0, 0]}>
            <capsuleGeometry args={[0.12, 2.5, 8, 16]} />
            <meshStandardMaterial color={COLORS.avatarBody} />
          </mesh>
          <mesh position={[-0.2, 0, 0]}>
            <capsuleGeometry args={[0.12, 2.5, 8, 16]} />
            <meshStandardMaterial color={COLORS.avatarBody} />
          </mesh>
        </group>
      )}

      {/* Torso */}
      <mesh 
        position={[0, torsoY, 0]}
        onPointerOver={() => setIsHovered(true)}
        onPointerOut={() => setIsHovered(false)}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
      >
        <capsuleGeometry args={[bodyRadius, torsoHeight - 1, 8, 16]} />
        <meshStandardMaterial 
          color={COLORS.avatarBody}
          metalness={0.1}
          roughness={0.8}
        />
      </mesh>

      {/* Arms */}
      <mesh position={[bodyRadius + 0.2, torsoY, 0]} rotation={[0, 0, 0.2]}>
        <capsuleGeometry args={[0.1, 1.8, 8, 16]} />
        <meshStandardMaterial color={COLORS.avatarBody} />
      </mesh>
      <mesh position={[-bodyRadius - 0.2, torsoY, 0]} rotation={[0, 0, -0.2]}>
        <capsuleGeometry args={[0.1, 1.8, 8, 16]} />
        <meshStandardMaterial color={COLORS.avatarBody} />
      </mesh>

      {/* Head */}
      <mesh position={[0, headY, 0]}>
        <sphereGeometry args={[headRadius, 32, 32]} />
        <meshStandardMaterial 
          color={COLORS.avatarSkin}
          metalness={0.0}
          roughness={0.7}
        />
      </mesh>

      {/* Ears - spheres on sides of head */}
      <mesh position={[headRadius - 0.02, headY, 0]}>
        <sphereGeometry args={[0.1, 16, 16]} />
        <meshStandardMaterial color={COLORS.avatarSkin} />
      </mesh>
      <mesh position={[-headRadius + 0.02, headY, 0]}>
        <sphereGeometry args={[0.1, 16, 16]} />
        <meshStandardMaterial color={COLORS.avatarSkin} />
      </mesh>

      {/* Ear height indicator ring - glowing */}
      <mesh 
        ref={earGlowRef}
        position={[0, earY, 0]}
        rotation={[Math.PI / 2, 0, 0]}
      >
        <torusGeometry args={[0.6, 0.04, 8, 32]} />
        <meshStandardMaterial 
          color={COLORS.avatarEarGlow}
          emissive={COLORS.avatarEarGlow}
          emissiveIntensity={0.5}
          transparent
          opacity={0.8}
        />
      </mesh>

      {/* SPL dB label above head - hidden when walkthrough HUD is visible */}
      {showFloatingLabel && (
        <Html
          position={[0, headY + headRadius + 0.8, 0]}
          center
          style={{
            pointerEvents: "none",
          }}
        >
          <div style={{
            background: `linear-gradient(135deg, rgba(15, 23, 42, 0.95), rgba(30, 41, 59, 0.95))`,
            border: `2px solid ${getSplStatus(currentSplDb).color}`,
            borderRadius: "12px",
            padding: "8px 14px",
            color: "white",
            fontSize: "14px",
            fontWeight: "700",
            whiteSpace: "nowrap",
            boxShadow: `0 4px 20px ${getSplStatus(currentSplDb).color}40`,
            textAlign: "center",
          }}>
            <div style={{ 
              fontSize: "20px",
              color: getSplStatus(currentSplDb).color,
              textShadow: `0 0 10px ${getSplStatus(currentSplDb).color}`,
            }}>
              {currentSplDb.toFixed(1)} dB
            </div>
            <div style={{ 
              fontSize: "10px", 
              color: "#94a3b8",
              marginTop: "2px",
            }}>
              at ear height
            </div>
          </div>
        </Html>
      )}
    </group>
  );
}

// ============================================================
// FLOOR SPL HEATMAP COMPONENT (Enhanced)
// ============================================================

interface FloorHeatmapProps {
  roomDimensions: RoomDimensions;
  speakers: EnrichedSpeakerPlacement[];
  speakerHeightFt: number;
  earHeightFt: number;
  isVisible: boolean;
  opacity: number;
  zoneResults?: Record<string, ZoneResults>;
  targetSpl?: number;
}

/**
 * Interpolate between colors using smooth gradient
 * Uses a perceptually-uniform color scale focused on coverage quality
 */
function getHeatmapColor(spl: number, targetSpl: number): { r: number; g: number; b: number } {
  // Define SPL thresholds relative to target
  const deadzone = targetSpl - 12;  // Very low coverage
  const low = targetSpl - 6;        // Below target
  const optimal = targetSpl;        // Target SPL
  const high = targetSpl + 3;       // Slightly above target
  const hotspot = targetSpl + 8;    // Too loud
  
  let r: number, g: number, b: number;
  
  if (spl <= deadzone) {
    // Deep purple - dead zone (needs more coverage)
    r = 88; g = 28; b = 135;
  } else if (spl <= low) {
    // Purple to Blue gradient - below optimal
    const t = (spl - deadzone) / (low - deadzone);
    r = Math.floor(88 * (1 - t) + 59 * t);
    g = Math.floor(28 * (1 - t) + 130 * t);
    b = Math.floor(135 * (1 - t) + 246 * t);
  } else if (spl <= optimal) {
    // Blue to Green gradient - approaching optimal
    const t = (spl - low) / (optimal - low);
    r = Math.floor(59 * (1 - t) + 34 * t);
    g = Math.floor(130 * (1 - t) + 197 * t);
    b = Math.floor(246 * (1 - t) + 94 * t);
  } else if (spl <= high) {
    // Green - optimal range (the "sweet spot")
    const t = (spl - optimal) / (high - optimal);
    r = Math.floor(34 + (74 - 34) * t);
    g = Math.floor(197 + (222 - 197) * t);
    b = Math.floor(94 + (128 - 94) * t);
  } else if (spl <= hotspot) {
    // Green to Orange - getting loud
    const t = (spl - high) / (hotspot - high);
    r = Math.floor(74 * (1 - t) + 245 * t);
    g = Math.floor(222 * (1 - t) + 158 * t);
    b = Math.floor(128 * (1 - t) + 11 * t);
  } else {
    // Orange to Red - hotspot warning
    const excess = Math.min((spl - hotspot) / 6, 1);
    r = Math.floor(245 + (220 - 245) * excess);
    g = Math.floor(158 * (1 - excess) + 38 * excess);
    b = Math.floor(11 + (38 - 11) * excess);
  }
  
  return { r, g, b };
}

function FloorHeatmap({
  roomDimensions,
  speakers,
  speakerHeightFt,
  earHeightFt,
  isVisible,
  opacity,
  zoneResults,
  targetSpl = 75,
}: FloorHeatmapProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const { length, width } = roomDimensions;
  
  // Higher resolution for smoother gradients
  const resolution = 80;

  // Generate heatmap texture with improved color mapping
  const { texture, splGrid, minSpl, maxSpl } = useMemo(() => {
    if (!isVisible || speakers.length === 0) {
      return { texture: null, splGrid: [], minSpl: 50, maxSpl: 95 };
    }

    const canvas = document.createElement("canvas");
    canvas.width = resolution;
    canvas.height = resolution;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { texture: null, splGrid: [], minSpl: 50, maxSpl: 95 };

    const imageData = ctx.createImageData(resolution, resolution);
    const data = imageData.data;
    
    let minSplFound = Infinity;
    let maxSplFound = -Infinity;

    // First pass - calculate all SPL values
    const splValues: number[][] = [];
    for (let yi = 0; yi < resolution; yi++) {
      splValues[yi] = [];
      for (let xi = 0; xi < resolution; xi++) {
        const px = (xi / resolution) * length;
        const pz = (yi / resolution) * width;
        
        const spl = calculateSplAtPoint(px, earHeightFt, pz, speakers, speakerHeightFt, zoneResults);
        splValues[yi][xi] = spl;
        
        if (spl > maxSplFound) maxSplFound = spl;
        if (spl < minSplFound && spl > 0) minSplFound = spl;
      }
    }

    // Second pass - generate colors using target-relative coloring
    for (let yi = 0; yi < resolution; yi++) {
      for (let xi = 0; xi < resolution; xi++) {
        const idx = (yi * resolution + xi) * 4;
        const spl = splValues[yi][xi];
        
        const { r, g, b } = getHeatmapColor(spl, targetSpl);
        
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = 220; // Slightly higher alpha for better visibility
      }
    }

    ctx.putImageData(imageData, 0, 0);
    
    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;

    return { 
      texture, 
      splGrid: splValues, 
      minSpl: minSplFound, 
      maxSpl: maxSplFound 
    };
  }, [isVisible, speakers, length, width, speakerHeightFt, earHeightFt, targetSpl, zoneResults]);

  if (!isVisible || !texture) return null;

  return (
    <mesh
      ref={meshRef}
      position={[length / 2, 0.03, width / 2]}
      rotation={[-Math.PI / 2, 0, 0]}
    >
      <planeGeometry args={[length, width]} />
      <meshBasicMaterial
        map={texture}
        transparent
        opacity={opacity}
        side={THREE.DoubleSide}
        depthWrite={false}
      />
    </mesh>
  );
}

// ============================================================
// SPL CONTOUR LINES COMPONENT
// ============================================================

interface SPLContourLinesProps {
  roomDimensions: RoomDimensions;
  speakers: EnrichedSpeakerPlacement[];
  speakerHeightFt: number;
  earHeightFt: number;
  isVisible: boolean;
  targetSpl: number;
  zoneResults?: Record<string, ZoneResults>;
}

/**
 * Marching squares algorithm to extract contour lines at specific SPL levels
 * Uses consistent coordinate mapping with FloorHeatmap (xi / resolution)
 */
function extractContourPoints(
  splGrid: number[][],
  targetLevel: number,
  resolution: number,
  roomLength: number,
  roomWidth: number
): [number, number][][] {
  const contours: [number, number][][] = [];
  // Cell size matches the sampling: xi / resolution * length
  const cellWidth = roomLength / resolution;
  const cellHeight = roomWidth / resolution;
  
  // Simple line segments for each cell
  for (let yi = 0; yi < resolution - 1; yi++) {
    for (let xi = 0; xi < resolution - 1; xi++) {
      const v00 = splGrid[yi][xi];
      const v10 = splGrid[yi][xi + 1];
      const v01 = splGrid[yi + 1][xi];
      const v11 = splGrid[yi + 1][xi + 1];
      
      // Check if contour passes through this cell
      const above00 = v00 >= targetLevel;
      const above10 = v10 >= targetLevel;
      const above01 = v01 >= targetLevel;
      const above11 = v11 >= targetLevel;
      
      const count = (above00 ? 1 : 0) + (above10 ? 1 : 0) + (above01 ? 1 : 0) + (above11 ? 1 : 0);
      
      // Skip if all corners are same (no contour here)
      if (count === 0 || count === 4) continue;
      
      const x0 = xi * cellWidth;
      const x1 = (xi + 1) * cellWidth;
      const y0 = yi * cellHeight;
      const y1 = (yi + 1) * cellHeight;
      
      // Linear interpolation helper
      const lerp = (a: number, b: number, va: number, vb: number) => {
        const t = (targetLevel - va) / (vb - va);
        return a + t * (b - a);
      };
      
      const points: [number, number][] = [];
      
      // Check each edge for crossings
      // Bottom edge (y0)
      if (above00 !== above10) {
        points.push([lerp(x0, x1, v00, v10), y0]);
      }
      // Top edge (y1)
      if (above01 !== above11) {
        points.push([lerp(x0, x1, v01, v11), y1]);
      }
      // Left edge (x0)
      if (above00 !== above01) {
        points.push([x0, lerp(y0, y1, v00, v01)]);
      }
      // Right edge (x1)
      if (above10 !== above11) {
        points.push([x1, lerp(y0, y1, v10, v11)]);
      }
      
      // Connect points (should have 2 or 4 points)
      if (points.length >= 2) {
        contours.push([points[0], points[1]]);
        if (points.length === 4) {
          contours.push([points[2], points[3]]);
        }
      }
    }
  }
  
  return contours;
}

function SPLContourLines({
  roomDimensions,
  speakers,
  speakerHeightFt,
  earHeightFt,
  isVisible,
  targetSpl,
  zoneResults,
}: SPLContourLinesProps) {
  const { length, width } = roomDimensions;
  const resolution = 50; // Moderate resolution for contours
  
  // Calculate SPL grid and extract contours
  const { contourSets, labelPositions } = useMemo(() => {
    if (!isVisible || speakers.length === 0) {
      return { contourSets: [], labelPositions: [] };
    }
    
    // Build SPL grid - use consistent sampling with FloorHeatmap (xi / resolution)
    const splGrid: number[][] = [];
    for (let yi = 0; yi < resolution; yi++) {
      splGrid[yi] = [];
      for (let xi = 0; xi < resolution; xi++) {
        const px = (xi / resolution) * length;
        const pz = (yi / resolution) * width;
        splGrid[yi][xi] = calculateSplAtPoint(px, earHeightFt, pz, speakers, speakerHeightFt, zoneResults);
      }
    }
    
    // Define contour levels relative to target (every 5 dB)
    const levels = [
      { db: targetSpl - 10, color: "#8b5cf6", label: `${targetSpl - 10}` },
      { db: targetSpl - 5, color: "#3b82f6", label: `${targetSpl - 5}` },
      { db: targetSpl, color: "#22c55e", label: `${targetSpl} (target)` },
      { db: targetSpl + 5, color: "#f59e0b", label: `${targetSpl + 5}` },
      { db: targetSpl + 10, color: "#ef4444", label: `${targetSpl + 10}` },
    ];
    
    const sets: { segments: [number, number][][]; color: string; db: number; label: string }[] = [];
    const labels: { position: [number, number]; db: number; label: string; color: string }[] = [];
    
    levels.forEach(({ db, color, label }) => {
      const segments = extractContourPoints(splGrid, db, resolution, length, width);
      if (segments.length > 0) {
        sets.push({ segments, color, db, label });
        
        // Find a good position for the label (middle of longest segment)
        let longestSeg = segments[0];
        let maxLen = 0;
        segments.forEach(seg => {
          const dx = seg[1][0] - seg[0][0];
          const dy = seg[1][1] - seg[0][1];
          const len = Math.sqrt(dx * dx + dy * dy);
          if (len > maxLen) {
            maxLen = len;
            longestSeg = seg;
          }
        });
        
        // Place label at midpoint of longest segment
        const midX = (longestSeg[0][0] + longestSeg[1][0]) / 2;
        const midY = (longestSeg[0][1] + longestSeg[1][1]) / 2;
        
        // Only add label if it's not too close to edges
        if (midX > length * 0.1 && midX < length * 0.9 && 
            midY > width * 0.1 && midY < width * 0.9) {
          labels.push({ position: [midX, midY], db, label, color });
        }
      }
    });
    
    return { contourSets: sets, labelPositions: labels };
  }, [isVisible, speakers, length, width, speakerHeightFt, earHeightFt, targetSpl, zoneResults]);
  
  if (!isVisible || contourSets.length === 0) return null;
  
  return (
    <group position={[0, 0.05, 0]}>
      {/* Render contour line segments */}
      {contourSets.map((set, setIdx) => (
        <group key={setIdx}>
          {set.segments.map((seg, segIdx) => (
            <Line
              key={segIdx}
              points={[
                [seg[0][0], 0, seg[0][1]],
                [seg[1][0], 0, seg[1][1]],
              ]}
              color={set.color}
              lineWidth={set.db === targetSpl ? 2.5 : 1.5}
              transparent
              opacity={set.db === targetSpl ? 1 : 0.7}
            />
          ))}
        </group>
      ))}
      
      {/* Render dB labels */}
      {labelPositions.map((lbl, idx) => (
        <Html
          key={idx}
          position={[lbl.position[0], 0.1, lbl.position[1]]}
          center
          style={{ pointerEvents: "none" }}
        >
          <div style={{
            background: "rgba(15, 23, 42, 0.9)",
            color: lbl.color,
            padding: "2px 6px",
            borderRadius: "4px",
            fontSize: "10px",
            fontWeight: "600",
            whiteSpace: "nowrap",
            border: `1px solid ${lbl.color}40`,
          }}>
            {lbl.db} dB
          </div>
        </Html>
      ))}
    </group>
  );
}

// ============================================================
// COVERAGE QUALITY VIEW COMPONENT
// ============================================================

interface CoverageQualityViewProps {
  roomDimensions: RoomDimensions;
  speakers: EnrichedSpeakerPlacement[];
  speakerHeightFt: number;
  earHeightFt: number;
  isVisible: boolean;
  targetSpl: number;
  zoneResults?: Record<string, ZoneResults>;
}

/**
 * Simplified coverage quality view showing:
 * - Green: Optimal (within +/- 3dB of target)
 * - Yellow/Amber: Acceptable (within +/- 6dB of target)
 * - Blue: Too quiet (more than 6dB below target)
 * - Red: Too loud (more than 6dB above target)
 */
function CoverageQualityView({
  roomDimensions,
  speakers,
  speakerHeightFt,
  earHeightFt,
  isVisible,
  targetSpl,
  zoneResults,
}: CoverageQualityViewProps) {
  const { length, width } = roomDimensions;
  const resolution = 60;
  
  // Generate quality overlay texture
  const texture = useMemo(() => {
    if (!isVisible || speakers.length === 0) return null;
    
    const canvas = document.createElement("canvas");
    canvas.width = resolution;
    canvas.height = resolution;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    
    const imageData = ctx.createImageData(resolution, resolution);
    const data = imageData.data;
    
    for (let yi = 0; yi < resolution; yi++) {
      for (let xi = 0; xi < resolution; xi++) {
        const px = (xi / resolution) * length;
        const pz = (yi / resolution) * width;
        const idx = (yi * resolution + xi) * 4;
        
        const spl = calculateSplAtPoint(px, earHeightFt, pz, speakers, speakerHeightFt, zoneResults);
        const diff = spl - targetSpl;
        
        let r: number, g: number, b: number, a: number;
        
        if (diff >= -3 && diff <= 3) {
          // Optimal - Green with slight transparency
          r = 34; g = 197; b = 94; a = 180;
        } else if (diff >= -6 && diff <= 6) {
          // Acceptable - Yellow/Amber
          r = 234; g = 179; b = 8; a = 160;
        } else if (diff < -6) {
          // Too quiet - Blue/Purple (needs more coverage)
          const intensity = Math.min(1, Math.abs(diff) / 15);
          r = Math.floor(88 + (59 - 88) * (1 - intensity));
          g = Math.floor(28 + (130 - 28) * (1 - intensity));
          b = Math.floor(135 + (246 - 135) * (1 - intensity));
          a = 180;
        } else {
          // Too loud - Red (hotspot)
          const intensity = Math.min(1, diff / 12);
          r = Math.floor(239 + (220 - 239) * intensity);
          g = Math.floor(68 * (1 - intensity));
          b = Math.floor(68 * (1 - intensity));
          a = 180;
        }
        
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = a;
      }
    }
    
    ctx.putImageData(imageData, 0, 0);
    
    const tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    
    return tex;
  }, [isVisible, speakers, length, width, speakerHeightFt, earHeightFt, targetSpl, zoneResults]);
  
  // Calculate coverage statistics
  const stats = useMemo(() => {
    if (!isVisible || speakers.length === 0) {
      return { optimal: 0, acceptable: 0, tooQuiet: 0, tooLoud: 0 };
    }
    
    let optimal = 0, acceptable = 0, tooQuiet = 0, tooLoud = 0;
    const sampleRes = 20;
    const total = sampleRes * sampleRes;
    
    for (let yi = 0; yi < sampleRes; yi++) {
      for (let xi = 0; xi < sampleRes; xi++) {
        const px = (xi / sampleRes) * length;
        const pz = (yi / sampleRes) * width;
        const spl = calculateSplAtPoint(px, earHeightFt, pz, speakers, speakerHeightFt, zoneResults);
        const diff = spl - targetSpl;
        
        if (diff >= -3 && diff <= 3) optimal++;
        else if (diff >= -6 && diff <= 6) acceptable++;
        else if (diff < -6) tooQuiet++;
        else tooLoud++;
      }
    }
    
    return {
      optimal: Math.round((optimal / total) * 100),
      acceptable: Math.round((acceptable / total) * 100),
      tooQuiet: Math.round((tooQuiet / total) * 100),
      tooLoud: Math.round((tooLoud / total) * 100),
    };
  }, [isVisible, speakers, length, width, speakerHeightFt, earHeightFt, targetSpl, zoneResults]);
  
  if (!isVisible || !texture) return null;
  
  return (
    <group>
      {/* Quality overlay */}
      <mesh
        position={[length / 2, 0.04, width / 2]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <planeGeometry args={[length, width]} />
        <meshBasicMaterial
          map={texture}
          transparent
          opacity={0.85}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      
      {/* Coverage stats overlay in corner */}
      <Html
        position={[length * 0.15, 0.2, width * 0.15]}
        style={{ pointerEvents: "none" }}
      >
        <div style={{
          background: "rgba(15, 23, 42, 0.95)",
          borderRadius: "8px",
          padding: "10px 14px",
          fontSize: "11px",
          color: "white",
          minWidth: "140px",
          boxShadow: "0 4px 12px rgba(0,0,0,0.4)",
        }}>
          <div style={{ fontWeight: "700", marginBottom: "8px", fontSize: "12px" }}>
            Coverage Quality
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
            <div style={{ width: "10px", height: "10px", background: "#22c55e", borderRadius: "2px" }} />
            <span>Optimal: {stats.optimal}%</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
            <div style={{ width: "10px", height: "10px", background: "#eab308", borderRadius: "2px" }} />
            <span>Acceptable: {stats.acceptable}%</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
            <div style={{ width: "10px", height: "10px", background: "#3b82f6", borderRadius: "2px" }} />
            <span>Too Quiet: {stats.tooQuiet}%</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <div style={{ width: "10px", height: "10px", background: "#ef4444", borderRadius: "2px" }} />
            <span>Too Loud: {stats.tooLoud}%</span>
          </div>
        </div>
      </Html>
    </group>
  );
}

// ============================================================
// SPL METER HUD
// ============================================================

interface SPLMeterHUDProps {
  currentSpl: number;
  targetSpl: number;
  noiseFloor: number;
  isVisible: boolean;
  avatarPosition: [number, number, number];
}

function SPLMeterHUD({ currentSpl, targetSpl, noiseFloor, isVisible, avatarPosition }: SPLMeterHUDProps) {
  if (!isVisible) return null;

  const status = getSplStatus(currentSpl, targetSpl, noiseFloor);
  const delta = currentSpl - targetSpl;

  // Compact HUD for immersive walkthrough
  return (
    <div
      style={{
        position: "absolute",
        top: "20px",
        left: "50%",
        transform: "translateX(-50%)",
        background: "rgba(15, 23, 42, 0.75)",
        backdropFilter: "blur(12px)",
        borderRadius: "12px",
        padding: "10px 20px",
        color: "white",
        zIndex: 100,
        display: "flex",
        alignItems: "center",
        gap: "16px",
        boxShadow: `0 4px 20px rgba(0,0,0,0.3), 0 0 20px ${status.color}20`,
        border: `1px solid ${status.color}40`,
      }}
    >
      {/* Main dB display */}
      <div style={{ display: "flex", alignItems: "baseline", gap: "4px" }}>
        <span style={{
          fontSize: "32px",
          fontWeight: "800",
          color: status.color,
          textShadow: `0 0 12px ${status.color}50`,
          lineHeight: 1,
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}>
          {currentSpl.toFixed(1)}
        </span>
        <span style={{ fontSize: "14px", color: "#94a3b8", fontWeight: "500" }}>dB</span>
      </div>

      {/* Divider */}
      <div style={{ 
        width: "1px", 
        height: "36px", 
        background: "rgba(100, 116, 139, 0.3)" 
      }} />

      {/* Status and delta */}
      <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
        {/* Status badge */}
        <div style={{
          background: `${status.color}20`,
          borderRadius: "4px",
          padding: "2px 8px",
          fontSize: "10px",
          fontWeight: "700",
          color: status.color,
          textTransform: "uppercase",
          letterSpacing: "0.05em",
        }}>
          {status.status}
        </div>
        {/* vs Target delta */}
        <div style={{ 
          fontSize: "12px", 
          fontWeight: "600", 
          color: delta >= 0 ? "#22c55e" : "#ef4444",
          textAlign: "center",
        }}>
          {delta >= 0 ? "+" : ""}{delta.toFixed(1)} dB
        </div>
      </div>

      {/* Mini position indicator */}
      <div style={{ 
        fontSize: "10px", 
        color: "#64748b",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
      }}>
        <span style={{ color: "#94a3b8", fontSize: "9px" }}>📍</span>
        <span>({avatarPosition[0].toFixed(0)}, {avatarPosition[2].toFixed(0)})</span>
      </div>
      
      {/* Divider */}
      <div style={{ 
        width: "1px", 
        height: "36px", 
        background: "rgba(100, 116, 139, 0.3)" 
      }} />
      
      {/* Keyboard controls hint */}
      <div style={{ 
        display: "flex", 
        flexDirection: "column", 
        gap: "4px",
        alignItems: "center",
      }}>
        <div style={{
          fontSize: "9px",
          color: "#64748b",
          textTransform: "uppercase",
          letterSpacing: "0.05em",
        }}>
          Controls
        </div>
        <div style={{
          display: "flex",
          gap: "2px",
          alignItems: "center",
        }}>
          {/* Arrow key icons */}
          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            gridTemplateRows: "repeat(2, 1fr)",
            gap: "1px",
            fontSize: "8px",
          }}>
            <div />
            <div style={{
              background: "rgba(100, 116, 139, 0.3)",
              padding: "2px 4px",
              borderRadius: "2px",
              color: "#94a3b8",
              fontWeight: "600",
            }}>↑</div>
            <div />
            <div style={{
              background: "rgba(100, 116, 139, 0.3)",
              padding: "2px 4px",
              borderRadius: "2px",
              color: "#94a3b8",
              fontWeight: "600",
            }}>←</div>
            <div style={{
              background: "rgba(100, 116, 139, 0.3)",
              padding: "2px 4px",
              borderRadius: "2px",
              color: "#94a3b8",
              fontWeight: "600",
            }}>↓</div>
            <div style={{
              background: "rgba(100, 116, 139, 0.3)",
              padding: "2px 4px",
              borderRadius: "2px",
              color: "#94a3b8",
              fontWeight: "600",
            }}>→</div>
          </div>
        </div>
        <div style={{
          fontSize: "8px",
          color: "#475569",
        }}>
          Walk
        </div>
      </div>
    </div>
  );
}

// ============================================================
// CLICKABLE FLOOR FOR AVATAR MOVEMENT
// ============================================================

interface ClickableFloorProps {
  dimensions: RoomDimensions;
  onFloorClick: (position: [number, number, number]) => void;
  isWalkthroughMode: boolean;
  onDoubleClickRecenter?: (position: [number, number, number]) => void;
}

function ClickableFloor({ dimensions, onFloorClick, isWalkthroughMode, onDoubleClickRecenter }: ClickableFloorProps) {
  const { length, width } = dimensions;
  const meshRef = useRef<THREE.Mesh>(null);

  // Always render the floor for double-click support, but behavior differs by mode
  return (
    <mesh
      ref={meshRef}
      position={[length / 2, 0.01, width / 2]}
      rotation={[-Math.PI / 2, 0, 0]}
      onClick={(e) => {
        if (!isWalkthroughMode) return; // Single click only in walkthrough mode
        e.stopPropagation();
        const point = e.point;
        // Clamp to room boundaries
        const x = Math.max(0.5, Math.min(length - 0.5, point.x));
        const z = Math.max(0.5, Math.min(width - 0.5, point.z));
        onFloorClick([x, 0, z]);
      }}
      onDoubleClick={(e) => {
        if (isWalkthroughMode) return; // Double-click only in orbit mode
        if (!onDoubleClickRecenter) return;
        e.stopPropagation();
        const point = e.point;
        // Clamp to room boundaries
        const x = Math.max(0.5, Math.min(length - 0.5, point.x));
        const z = Math.max(0.5, Math.min(width - 0.5, point.z));
        onDoubleClickRecenter([x, 0, z]);
      }}
      onPointerOver={() => {
        if (isWalkthroughMode) {
          document.body.style.cursor = "crosshair";
        }
      }}
      onPointerOut={() => {
        document.body.style.cursor = "default";
      }}
    >
      <planeGeometry args={[length, width]} />
      <meshBasicMaterial transparent opacity={0} />
    </mesh>
  );
}

// ============================================================
// CAMERA CONTROLLER FOR AVATAR FOLLOWING
// ============================================================

interface CameraControllerProps {
  avatarPosition: [number, number, number];
  isFollowing: boolean;
  dimensions: RoomDimensions;
  earHeightFt: number;
}

function CameraController({ avatarPosition, isFollowing, dimensions, earHeightFt }: CameraControllerProps) {
  const { camera } = useThree();
  const lookTargetRef = useRef(new THREE.Vector3());
  
  useFrame(() => {
    if (isFollowing && avatarPosition) {
      // Smoothly follow the avatar with a cinematic 3rd-person camera.
      // We clamp the camera inside the room footprint so you don't end up outside walls.
      const avatarPos = new THREE.Vector3(avatarPosition[0], earHeightFt, avatarPosition[2]);
      lookTargetRef.current.lerp(avatarPos, 0.10);

      // Default follow offset (diagonal-behind + slightly above)
      const desired = new THREE.Vector3(
        avatarPosition[0] - 6,
        earHeightFt + 2.5,
        avatarPosition[2] - 6
      );

      const padding = 0.75;
      desired.x = Math.max(padding, Math.min(dimensions.length - padding, desired.x));
      desired.z = Math.max(padding, Math.min(dimensions.width - padding, desired.z));
      desired.y = Math.max(1, Math.min(dimensions.height - 0.5, desired.y));

      camera.position.lerp(desired, 0.08);
      camera.lookAt(lookTargetRef.current);
    }
  });

  return null;
}

// ============================================================
// ORBIT TARGET FOLLOWER
// ============================================================
// Smoothly updates OrbitControls.target based on orbitTargetMode

interface OrbitTargetFollowerProps {
  controlsRef: MutableRefObject<any>;
  avatarPosition: [number, number, number];
  dimensions: RoomDimensions;
  earHeightFt: number;
  orbitTargetMode: OrbitTargetMode;
  isWalkthroughMode: boolean;
}

function OrbitTargetFollower({
  controlsRef,
  avatarPosition,
  dimensions,
  earHeightFt,
  orbitTargetMode,
  isWalkthroughMode,
}: OrbitTargetFollowerProps) {
  const targetRef = useRef(new THREE.Vector3());
  
  useFrame(() => {
    const ctl = controlsRef.current;
    if (!ctl || isWalkthroughMode) return;
    
    const { length, width, height } = dimensions;
    
    // Determine desired target based on mode
    let desiredTarget: THREE.Vector3;
    if (orbitTargetMode === "avatar") {
      // Target the avatar at ear height
      desiredTarget = new THREE.Vector3(avatarPosition[0], earHeightFt, avatarPosition[2]);
    } else {
      // Target room center
      desiredTarget = new THREE.Vector3(length / 2, height / 2, width / 2);
    }
    
    // Clamp target inside room bounds (with padding)
    const padding = 0.5;
    desiredTarget.x = Math.max(padding, Math.min(length - padding, desiredTarget.x));
    desiredTarget.y = Math.max(0.5, Math.min(height - padding, desiredTarget.y));
    desiredTarget.z = Math.max(padding, Math.min(width - padding, desiredTarget.z));
    
    // Smoothly lerp current target toward desired
    targetRef.current.lerp(desiredTarget, 0.06);
    
    // Update OrbitControls target
    ctl.target.copy(targetRef.current);
    ctl.update?.();
  });
  
  return null;
}

// ============================================================
// CAMERA RIG (FLY-TO PRESETS)
// ============================================================

function CameraRig({
  command,
  dimensions,
  earHeightFt,
  avatarPosition,
  controlsRef,
  isWalkthroughMode,
}: {
  command: CameraCommand | null;
  dimensions: RoomDimensions;
  earHeightFt: number;
  avatarPosition: [number, number, number];
  controlsRef: MutableRefObject<any>;
  isWalkthroughMode: boolean;
}) {
  const { camera } = useThree();
  const animRef = useRef<{
    startTime: number;
    durationMs: number;
    fromPos: THREE.Vector3;
    toPos: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toTarget: THREE.Vector3;
  } | null>(null);

  const currentTarget = useCallback((): THREE.Vector3 => {
    const ctl = controlsRef.current;
    if (ctl?.target) return ctl.target.clone();
    return new THREE.Vector3(dimensions.length / 2, dimensions.height / 2, dimensions.width / 2);
  }, [controlsRef, dimensions.height, dimensions.length, dimensions.width]);

  const flyTo = useCallback((toPos: THREE.Vector3, toTarget: THREE.Vector3, durationMs: number) => {
    animRef.current = {
      startTime: performance.now(),
      durationMs,
      fromPos: camera.position.clone(),
      toPos,
      fromTarget: currentTarget(),
      toTarget,
    };
  }, [camera.position, currentTarget]);

  useEffect(() => {
    if (!command) return;
    const { length, width, height } = dimensions;

    const center = new THREE.Vector3(length / 2, height / 2, width / 2);
    const avatar = new THREE.Vector3(avatarPosition[0], earHeightFt, avatarPosition[2]);

    if (command.type === "overview") {
      // Use the same fit calculation for consistent framing
      const { position } = computeIsometricCameraFit(length, width, height, 50);
      flyTo(new THREE.Vector3(position[0], position[1], position[2]), center, 750);
      return;
    }

    if (command.type === "top") {
      const dist = Math.max(length, width, height) * 2.0;
      flyTo(new THREE.Vector3(length / 2, dist, width / 2), new THREE.Vector3(length / 2, 0, width / 2), 650);
      return;
    }

    if (command.type === "focusAvatar") {
      const desired = new THREE.Vector3(avatarPosition[0] - 7, earHeightFt + 3.0, avatarPosition[2] - 7);
      flyTo(desired, avatar, 600);
      return;
    }

    if (command.type === "walkthrough") {
      const desired = new THREE.Vector3(avatarPosition[0] - 6, earHeightFt + 2.5, avatarPosition[2] - 6);
      const padding = 0.75;
      desired.x = Math.max(padding, Math.min(length - padding, desired.x));
      desired.z = Math.max(padding, Math.min(width - padding, desired.z));
      desired.y = Math.max(1, Math.min(height - 0.5, desired.y));
      flyTo(desired, avatar, 700);
      return;
    }
  }, [avatarPosition, command, dimensions, earHeightFt, flyTo]);

  useFrame(() => {
    const anim = animRef.current;
    if (!anim) return;

    const now = performance.now();
    const t = Math.min(1, (now - anim.startTime) / anim.durationMs);
    // easeInOutCubic
    const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

    const pos = anim.fromPos.clone().lerp(anim.toPos, eased);
    const target = anim.fromTarget.clone().lerp(anim.toTarget, eased);

    camera.position.copy(pos);

    const ctl = controlsRef.current;
    if (ctl?.target) {
      ctl.target.copy(target);
      ctl.update?.();
    } else {
      camera.lookAt(target);
    }

    if (t >= 1) {
      animRef.current = null;
      // In walkthrough mode, keep the camera looking forward without forcing orbit updates.
      if (isWalkthroughMode) camera.lookAt(target);
    }
  });

  return null;
}

// ============================================================
// SPEAKER 3D COMPONENT
// ============================================================

interface Speaker3DProps {
  position: [number, number, number];
  color: string;
  dispersionAngleDeg: number;
  ceilingHeight: number;
  showCone: boolean;
  showSpeaker: boolean;
  isHovered: boolean;
  onHover: (hovered: boolean) => void;
  label?: string;
  hasOverride?: boolean;
  // Drag props
  isDraggable?: boolean;
  onDragStart?: () => void;
  onDrag?: (x: number, z: number) => void;
  onDragEnd?: (x: number, z: number) => void;
  roomBounds?: { minX: number; maxX: number; minZ: number; maxZ: number };
}

function Speaker3D({
  position,
  color,
  dispersionAngleDeg,
  ceilingHeight,
  showCone,
  showSpeaker,
  isHovered,
  onHover,
  label,
  hasOverride,
  isDraggable = false,
  onDragStart,
  onDrag,
  onDragEnd,
  roomBounds,
}: Speaker3DProps) {
  const groupRef = useRef<THREE.Group>(null);
  const coneRef = useRef<THREE.Mesh>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dragPosition, setDragPosition] = useState<[number, number, number]>(position);
  const { camera, gl } = useThree();
  
  // Floor plane for raycasting during drag
  const floorPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), -position[1]), [position[1]]);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);

  // Update drag position when position prop changes (from external updates)
  useEffect(() => {
    if (!isDragging) {
      setDragPosition(position);
    }
  }, [position, isDragging]);

  // Handle pointer down - start drag
  const handlePointerDown = useCallback((e: ThreeEvent<PointerEvent>) => {
    if (!isDraggable) return;
    e.stopPropagation();
    setIsDragging(true);
    onDragStart?.();
    (gl.domElement as HTMLElement).style.cursor = 'grabbing';
    // Capture pointer for smooth dragging
    (e.target as HTMLElement)?.setPointerCapture?.(e.pointerId);
  }, [isDraggable, onDragStart, gl]);

  // Handle pointer move - update drag position
  const handlePointerMove = useCallback((e: ThreeEvent<PointerEvent>) => {
    if (!isDragging || !isDraggable) return;
    e.stopPropagation();
    
    // Get mouse position in normalized device coordinates
    const rect = gl.domElement.getBoundingClientRect();
    const mouse = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    
    // Raycast to floor plane
    raycaster.setFromCamera(mouse, camera);
    const intersectPoint = new THREE.Vector3();
    raycaster.ray.intersectPlane(floorPlane, intersectPoint);
    
    if (intersectPoint) {
      let newX = intersectPoint.x;
      let newZ = intersectPoint.z;
      
      // Clamp to room bounds if provided
      if (roomBounds) {
        newX = Math.max(roomBounds.minX, Math.min(roomBounds.maxX, newX));
        newZ = Math.max(roomBounds.minZ, Math.min(roomBounds.maxZ, newZ));
      }
      
      setDragPosition([newX, position[1], newZ]);
      onDrag?.(newX, newZ);
    }
  }, [isDragging, isDraggable, camera, gl, raycaster, floorPlane, position, roomBounds, onDrag]);

  // Handle pointer up - end drag
  const handlePointerUp = useCallback((e: ThreeEvent<PointerEvent>) => {
    if (!isDragging) return;
    e.stopPropagation();
    setIsDragging(false);
    (gl.domElement as HTMLElement).style.cursor = 'auto';
    onDragEnd?.(dragPosition[0], dragPosition[2]);
    // Release pointer capture
    (e.target as HTMLElement)?.releasePointerCapture?.(e.pointerId);
  }, [isDragging, gl, onDragEnd, dragPosition]);

  // Animate cone opacity
  useFrame((state) => {
    if (coneRef.current) {
      const material = coneRef.current.material as THREE.MeshStandardMaterial;
      const targetOpacity = isHovered || isDragging ? 0.4 : 0.2;
      material.opacity += (targetOpacity - material.opacity) * 0.1;
    }
  });

  // Calculate cone geometry
  const halfAngleRad = dispersionToHalfAngleRad(dispersionAngleDeg);
  const coneHeight = ceilingHeight;
  const coneRadius = Math.tan(halfAngleRad) * coneHeight;

  // Use drag position while dragging, otherwise use prop position
  const currentPosition = isDragging ? dragPosition : position;

  return (
    <group ref={groupRef} position={currentPosition}>
      {/* Speaker body - ceiling mounted disc */}
      {showSpeaker && (
        <group>
          {/* Outer housing */}
          <mesh
            position={[0, -0.05, 0]}
            onPointerOver={() => {
              onHover(true);
              if (isDraggable) {
                (gl.domElement as HTMLElement).style.cursor = 'grab';
              }
            }}
            onPointerOut={() => {
              onHover(false);
              if (!isDragging) {
                (gl.domElement as HTMLElement).style.cursor = 'auto';
              }
            }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          >
            <cylinderGeometry args={[0.4, 0.4, 0.1, 32]} />
            <meshStandardMaterial
              color={isDragging ? "#3b82f6" : COLORS.speakerBody}
              metalness={0.3}
              roughness={0.7}
            />
          </mesh>
          
          {/* Speaker cone/driver */}
          <mesh position={[0, -0.12, 0]}>
            <cylinderGeometry args={[0.15, 0.25, 0.05, 32]} />
            <meshStandardMaterial
              color={color}
              emissive={color}
              emissiveIntensity={isDragging ? 0.8 : (isHovered ? 0.5 : 0.2)}
              metalness={0.4}
              roughness={0.6}
            />
          </mesh>
          
          {/* Center dust cap */}
          <mesh position={[0, -0.14, 0]}>
            <sphereGeometry args={[0.08, 16, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
            <meshStandardMaterial color={color} />
          </mesh>

          {/* Override indicator */}
          {hasOverride && (
            <mesh position={[0.35, -0.05, 0.35]}>
              <sphereGeometry args={[0.08, 16, 16]} />
              <meshStandardMaterial
                color="#fbbf24"
                emissive="#fbbf24"
                emissiveIntensity={0.5}
              />
            </mesh>
          )}

          {/* Glow ring when hovered or dragging */}
          {(isHovered || isDragging) && (
            <mesh position={[0, -0.05, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <ringGeometry args={[0.42, 0.5, 32]} />
              <meshBasicMaterial 
                color={isDragging ? "#3b82f6" : color} 
                transparent 
                opacity={isDragging ? 0.8 : 0.6} 
              />
            </mesh>
          )}
          
          {/* Drag indicator - pulsing ring */}
          {isDragging && (
            <mesh position={[0, -0.05, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <ringGeometry args={[0.55, 0.6, 32]} />
              <meshBasicMaterial color="#3b82f6" transparent opacity={0.4} />
            </mesh>
          )}
        </group>
      )}

      {/* Dispersion cone */}
      {showCone && (
        <mesh
          ref={coneRef}
          position={[0, -coneHeight / 2, 0]}
        >
          <coneGeometry args={[coneRadius, coneHeight, 32, 1, true]} />
          <meshStandardMaterial
            color={isDragging ? "#3b82f6" : color}
            transparent
            opacity={0.2}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* Label on hover */}
      {(isHovered || isDragging) && label && (
        <Html
          position={[0, 0.5, 0]}
          center
          style={{
            background: isDragging ? "rgba(59, 130, 246, 0.95)" : "rgba(15, 23, 42, 0.95)",
            color: "white",
            padding: "6px 12px",
            borderRadius: "6px",
            fontSize: "12px",
            fontWeight: "600",
            whiteSpace: "nowrap",
            pointerEvents: "none",
            boxShadow: isDragging ? "0 4px 20px rgba(59, 130, 246, 0.5)" : "0 4px 12px rgba(0,0,0,0.3)",
            border: `1px solid ${isDragging ? "#60a5fa" : color}`,
          }}
        >
          {isDragging ? (
            <>
              <span style={{ fontSize: "10px" }}>📍 Dragging</span>
              <br />
              <span style={{ fontSize: "11px" }}>
                ({currentPosition[0].toFixed(1)}, {currentPosition[2].toFixed(1)}) ft
              </span>
            </>
          ) : (
            <>
              {label}
              <br />
              <span style={{ fontSize: "10px", opacity: 0.8 }}>
                {dispersionAngleDeg}° dispersion
                {isDraggable && " • drag to move"}
              </span>
            </>
          )}
        </Html>
      )}
    </group>
  );
}

// ============================================================
// SUBWOOFER 3D COMPONENT
// ============================================================

interface Subwoofer3DProps {
  position: [number, number, number];
  color: string;
  showSubwoofer: boolean;
  showBassZone: boolean;
  isHovered: boolean;
  onHover: (hovered: boolean) => void;
  label?: string;
  hasOverride?: boolean;
  sensitivityDb: number;
}

function Subwoofer3D({
  position,
  color,
  showSubwoofer,
  showBassZone,
  isHovered,
  onHover,
  label,
  hasOverride,
  sensitivityDb,
}: Subwoofer3DProps) {
  const sphereRef = useRef<THREE.Mesh>(null);

  // Animate bass zone pulsing
  useFrame((state) => {
    if (sphereRef.current) {
      const scale = 1 + Math.sin(state.clock.elapsedTime * 2) * 0.05;
      sphereRef.current.scale.setScalar(scale);
    }
  });

  // Bass influence radius based on sensitivity
  const baseInfluenceRadius = 8;
  const sensitivityBonus = (sensitivityDb - 88) / 6;
  const influenceRadius = baseInfluenceRadius + sensitivityBonus * 2;

  return (
    <group position={position}>
      {/* Subwoofer body - box on floor */}
      {showSubwoofer && (
        <group>
          {/* Main cabinet */}
          <mesh
            position={[0, 0.5, 0]}
            onPointerOver={() => onHover(true)}
            onPointerOut={() => onHover(false)}
          >
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial
              color={COLORS.speakerBody}
              metalness={0.2}
              roughness={0.8}
            />
          </mesh>

          {/* Driver cone */}
          <mesh position={[0, 0.5, 0.51]}>
            <cylinderGeometry args={[0.35, 0.3, 0.1, 32]} />
            <meshStandardMaterial
              color={color}
              emissive={color}
              emissiveIntensity={isHovered ? 0.4 : 0.2}
              metalness={0.3}
              roughness={0.7}
            />
          </mesh>

          {/* Port */}
          <mesh position={[0, 0.2, 0.51]}>
            <cylinderGeometry args={[0.1, 0.1, 0.1, 16]} />
            <meshStandardMaterial color="#0f172a" />
          </mesh>

          {/* Override indicator */}
          {hasOverride && (
            <mesh position={[0.6, 1.1, 0]}>
              <sphereGeometry args={[0.08, 16, 16]} />
              <meshStandardMaterial
                color="#fbbf24"
                emissive="#fbbf24"
                emissiveIntensity={0.5}
              />
            </mesh>
          )}

          {/* Glow outline when hovered */}
          {isHovered && (
            <mesh position={[0, 0.5, 0]}>
              <boxGeometry args={[1.1, 1.1, 1.1]} />
              <meshBasicMaterial
                color={color}
                transparent
                opacity={0.3}
                wireframe
              />
            </mesh>
          )}
        </group>
      )}

      {/* Omnidirectional bass influence sphere */}
      {showBassZone && (
        <mesh ref={sphereRef} position={[0, 0.5, 0]}>
          <sphereGeometry args={[influenceRadius, 32, 32]} />
          <meshStandardMaterial
            color={color}
            transparent
            opacity={0.08}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* Label on hover */}
      {isHovered && label && (
        <Html
          position={[0, 1.5, 0]}
          center
          style={{
            background: "rgba(15, 23, 42, 0.95)",
            color: "white",
            padding: "6px 12px",
            borderRadius: "6px",
            fontSize: "12px",
            fontWeight: "600",
            whiteSpace: "nowrap",
            pointerEvents: "none",
            boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
            border: `1px solid ${color}`,
          }}
        >
          {label}
          <br />
          <span style={{ fontSize: "10px", opacity: 0.8 }}>
            Subwoofer
          </span>
        </Html>
      )}
    </group>
  );
}


// ============================================================
// EAR HEIGHT PLANE
// ============================================================

interface EarHeightPlaneProps {
  roomDimensions: RoomDimensions;
  earHeightFt: number;
  isVisible: boolean;
}

function EarHeightPlane({ roomDimensions, earHeightFt, isVisible }: EarHeightPlaneProps) {
  if (!isVisible) return null;

  const { length, width } = roomDimensions;

  return (
    <group position={[length / 2, earHeightFt, width / 2]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[length, width]} />
        <meshStandardMaterial
          color={COLORS.earHeight}
          transparent
          opacity={0.08}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      {/* Dashed outline */}
      <lineSegments rotation={[-Math.PI / 2, 0, 0]}>
        <edgesGeometry args={[new THREE.PlaneGeometry(length, width)]} />
        <lineDashedMaterial
          color={COLORS.earHeight}
          dashSize={0.5}
          gapSize={0.25}
          transparent
          opacity={0.5}
        />
      </lineSegments>
    </group>
  );
}

// ============================================================
// ROOM GEOMETRY COMPONENT
// ============================================================

function RoomGeometry({
  dimensions,
  showWalls,
}: {
  dimensions: RoomDimensions;
  showWalls: boolean;
}) {
  const { length, width, height } = dimensions;

  // Room edge vertices for the box outline
  const roomEdges = useMemo(() => {
    // 12 edges of a box
    return [
      // Bottom edges
      [[0, 0, 0], [length, 0, 0]],
      [[length, 0, 0], [length, 0, width]],
      [[length, 0, width], [0, 0, width]],
      [[0, 0, width], [0, 0, 0]],
      // Top edges
      [[0, height, 0], [length, height, 0]],
      [[length, height, 0], [length, height, width]],
      [[length, height, width], [0, height, width]],
      [[0, height, width], [0, height, 0]],
      // Vertical edges
      [[0, 0, 0], [0, height, 0]],
      [[length, 0, 0], [length, height, 0]],
      [[length, 0, width], [length, height, width]],
      [[0, 0, width], [0, height, width]],
    ] as Array<[[number, number, number], [number, number, number]]>;
  }, [length, width, height]);

  return (
    <group>
      {/* Floor - solid with subtle material */}
      <mesh
        position={[length / 2, 0, width / 2]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[length, width]} />
        <meshStandardMaterial
          color="#1a2332"
          side={THREE.DoubleSide}
          roughness={0.8}
          metalness={0.1}
        />
      </mesh>

      {/* Floor subtle grid (less aggressive than wireframe) */}
      <mesh
        position={[length / 2, 0.005, width / 2]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <planeGeometry args={[length, width]} />
        <meshBasicMaterial
          color="#2a3a4a"
          transparent
          opacity={0.15}
          wireframe
        />
      </mesh>

      {/* Ceiling */}
      <mesh
        position={[length / 2, height, width / 2]}
        rotation={[Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[length, width]} />
        <meshStandardMaterial
          color="#151d28"
          side={THREE.DoubleSide}
          roughness={0.9}
          metalness={0.05}
          transparent
          opacity={0.85}
        />
      </mesh>

      {/* Room edge outlines - always visible for clear boundaries */}
      {roomEdges.map((edge, i) => (
        <Line
          key={`room-edge-${i}`}
          points={edge}
          color="#4a6080"
          lineWidth={1.5}
          transparent
          opacity={0.8}
        />
      ))}

      {/* Corner accent lines (slightly brighter) */}
      {[
        [[0, 0, 0], [0, height, 0]],
        [[length, 0, 0], [length, height, 0]],
        [[length, 0, width], [length, height, width]],
        [[0, 0, width], [0, height, width]],
      ].map((edge, i) => (
        <Line
          key={`corner-edge-${i}`}
          points={edge as [[number, number, number], [number, number, number]]}
          color="#5a7090"
          lineWidth={2}
          transparent
          opacity={0.9}
        />
      ))}

      {/* Walls - Conditional rendering based on showWalls */}
      {showWalls && (
        <>
          {/* Back wall (North - at Z = width) */}
          <mesh position={[length / 2, height / 2, width]} receiveShadow>
            <planeGeometry args={[length, height]} />
            <meshStandardMaterial
              color="#2a3a4a"
              side={THREE.DoubleSide}
              transparent
              opacity={0.55}
              roughness={0.7}
              metalness={0.1}
            />
          </mesh>

          {/* Front wall (South - at Z = 0) */}
          <mesh
            position={[length / 2, height / 2, 0]}
            rotation={[0, Math.PI, 0]}
            receiveShadow
          >
            <planeGeometry args={[length, height]} />
            <meshStandardMaterial
              color="#2a3a4a"
              side={THREE.DoubleSide}
              transparent
              opacity={0.35}
              roughness={0.7}
              metalness={0.1}
            />
          </mesh>

          {/* Right wall (East - at X = length) */}
          <mesh
            position={[length, height / 2, width / 2]}
            rotation={[0, -Math.PI / 2, 0]}
            receiveShadow
          >
            <planeGeometry args={[width, height]} />
            <meshStandardMaterial
              color="#2d3d4d"
              side={THREE.DoubleSide}
              transparent
              opacity={0.45}
              roughness={0.7}
              metalness={0.1}
            />
          </mesh>

          {/* Left wall (West - at X = 0) */}
          <mesh
            position={[0, height / 2, width / 2]}
            rotation={[0, Math.PI / 2, 0]}
            receiveShadow
          >
            <planeGeometry args={[width, height]} />
            <meshStandardMaterial
              color="#2d3d4d"
              side={THREE.DoubleSide}
              transparent
              opacity={0.45}
              roughness={0.7}
              metalness={0.1}
            />
          </mesh>
        </>
      )}
    </group>
  );
}

// ============================================================
// ACOUSTIC TREATMENTS (Optional)
// ============================================================

function BassTrap({
  position,
  dimensions,
  isVisible,
}: {
  position: [number, number, number];
  dimensions: [number, number, number];
  isVisible: boolean;
}) {
  if (!isVisible) return null;

  return (
    <mesh position={position}>
      <boxGeometry args={dimensions} />
      <meshStandardMaterial
        color={COLORS.bassTrap}
        emissive={COLORS.bassTrapEmissive}
        emissiveIntensity={0.2}
        transparent
        opacity={0.85}
      />
    </mesh>
  );
}

function AbsorptionPanel({
  position,
  dimensions,
  rotation,
  isVisible,
}: {
  position: [number, number, number];
  dimensions: [number, number, number];
  rotation: [number, number, number];
  isVisible: boolean;
}) {
  if (!isVisible) return null;

  return (
    <group position={position} rotation={rotation}>
      <mesh>
        <boxGeometry args={dimensions} />
        <meshStandardMaterial
          color={COLORS.absorption}
          emissive={COLORS.absorptionEmissive}
          emissiveIntensity={0.2}
          transparent
          opacity={0.85}
        />
      </mesh>
    </group>
  );
}

function Diffuser({
  position,
  dimensions,
  rotation,
  isVisible,
}: {
  position: [number, number, number];
  dimensions: [number, number, number];
  rotation: [number, number, number];
  isVisible: boolean;
}) {
  if (!isVisible) return null;

  return (
    <group position={position} rotation={rotation}>
      <mesh>
        <boxGeometry args={[dimensions[0], dimensions[1], dimensions[2] * 0.3]} />
        <meshStandardMaterial
          color={COLORS.diffuser}
          emissive={COLORS.diffuserEmissive}
          emissiveIntensity={0.15}
        />
      </mesh>
    </group>
  );
}

// ============================================================
// MEASUREMENT GRID
// ============================================================

function MeasurementGrid({
  dimensions,
  isVisible,
  units,
}: {
  dimensions: RoomDimensions;
  isVisible: boolean;
  units: "feet" | "meters";
}) {
  const { length, width } = dimensions;

  if (!isVisible) return null;

  const gridSpacing = units === "feet" ? 1 : 0.3048;

  return (
    <group position={[length / 2, 0.02, width / 2]}>
      <Grid
        args={[length, width]}
        cellSize={gridSpacing}
        cellThickness={0.5}
        cellColor={COLORS.grid}
        sectionSize={gridSpacing * 5}
        sectionThickness={1}
        sectionColor="#94a3b8"
        fadeDistance={50}
        fadeStrength={1}
        followCamera={false}
      />
    </group>
  );
}

// ============================================================
// DIMENSION LABELS
// ============================================================

function DimensionLabels({
  dimensions,
  units,
}: {
  dimensions: RoomDimensions;
  units: "feet" | "meters";
}) {
  const { length, width, height } = dimensions;
  const unitLabel = units === "feet" ? "ft" : "m";
  const displayLength = units === "feet" ? length : length * 0.3048;
  const displayWidth = units === "feet" ? width : width * 0.3048;
  const displayHeight = units === "feet" ? height : height * 0.3048;

  return (
    <group>
      {/* Length label */}
      <Html
        position={[length / 2, -0.3, -0.5]}
        center
        style={{
          background: "rgba(15, 23, 42, 0.9)",
          color: "#94a3b8",
          padding: "4px 10px",
          borderRadius: "4px",
          fontSize: "11px",
          fontWeight: "600",
          whiteSpace: "nowrap",
          pointerEvents: "none",
        }}
      >
        {displayLength.toFixed(1)} {unitLabel}
      </Html>

      {/* Width label */}
      <Html
        position={[-0.5, -0.3, width / 2]}
        center
        style={{
          background: "rgba(15, 23, 42, 0.9)",
          color: "#94a3b8",
          padding: "4px 10px",
          borderRadius: "4px",
          fontSize: "11px",
          fontWeight: "600",
          whiteSpace: "nowrap",
          pointerEvents: "none",
        }}
      >
        {displayWidth.toFixed(1)} {unitLabel}
      </Html>

      {/* Height label */}
      <Html
        position={[-0.5, height / 2, -0.5]}
        center
        style={{
          background: "rgba(15, 23, 42, 0.9)",
          color: "#94a3b8",
          padding: "4px 10px",
          borderRadius: "4px",
          fontSize: "11px",
          fontWeight: "600",
          whiteSpace: "nowrap",
          pointerEvents: "none",
        }}
      >
        {displayHeight.toFixed(1)} {unitLabel}
      </Html>
    </group>
  );
}

// ============================================================
// MAIN SCENE
// ============================================================

function Scene({
  dimensions,
  showWalls,
  showGrid,
  showSpeakers,
  showDispersionCones,
  showSubwoofers,
  showBassZones,
  showEarHeightPlane,
  showAcousticTreatments,
  showBassTraps,
  showAbsorption,
  showDiffusers,
  units,
  speakerPlacements,
  subwooferPlacements,
  speakerHeightFt,
  earHeightFt,
  // Walkthrough mode props
  isWalkthroughMode,
  showAvatar,
  showHeatmap,
  heatmapOpacity,
  avatarPosition,
  onAvatarMove,
  isFollowingAvatar,
  isSeated,
  zoneResults,
  // New SPL visualization props
  showContourLines,
  showCoverageQuality,
  targetSpl,
  cameraCommand,
  // Speaker position update callback
  onSpeakerPositionUpdate,
  // Orbit target mode
  orbitTargetMode,
}: {
  dimensions: RoomDimensions;
  showWalls: boolean;
  showGrid: boolean;
  showSpeakers: boolean;
  showDispersionCones: boolean;
  showSubwoofers: boolean;
  showBassZones: boolean;
  showEarHeightPlane: boolean;
  showAcousticTreatments: boolean;
  showBassTraps: boolean;
  showAbsorption: boolean;
  showDiffusers: boolean;
  units: "feet" | "meters";
  speakerPlacements: EnrichedSpeakerPlacement[];
  subwooferPlacements: EnrichedSubwooferPlacement[];
  speakerHeightFt: number;
  earHeightFt: number;
  // Walkthrough mode props
  isWalkthroughMode: boolean;
  showAvatar: boolean;
  showHeatmap: boolean;
  heatmapOpacity: number;
  avatarPosition: [number, number, number];
  onAvatarMove: (pos: [number, number, number]) => void;
  isFollowingAvatar: boolean;
  isSeated: boolean;
  zoneResults?: Record<string, ZoneResults>;
  // New SPL visualization props
  showContourLines: boolean;
  showCoverageQuality: boolean;
  targetSpl: number;
  cameraCommand: CameraCommand | null;
  // Speaker position update callback
  onSpeakerPositionUpdate?: (zoneId: string, speakerIndex: number, position: Point2D) => void;
  // Orbit target mode
  orbitTargetMode: OrbitTargetMode;
}) {
  const { length, width, height } = dimensions;
  const [hoveredSpeakerId, setHoveredSpeakerId] = useState<string | null>(null);
  const [hoveredSubwooferId, setHoveredSubwooferId] = useState<string | null>(null);
  const [isAvatarSelected, setIsAvatarSelected] = useState(false);
  const orbitControlsRef = useRef<any>(null);

  // Note: Orbit target is now managed by OrbitTargetFollower component
  // which smoothly follows avatar or room center based on orbitTargetMode

  // Calculate SPL at avatar position
  const avatarSpl = useMemo(() => {
    return calculateSplAtPoint(
      avatarPosition[0],
      earHeightFt,
      avatarPosition[2],
      speakerPlacements,
      speakerHeightFt,
      zoneResults
    );
  }, [avatarPosition, earHeightFt, speakerPlacements, speakerHeightFt, zoneResults]);

  // Generate acoustic elements (for optional acoustic treatment display)
  const acousticElements = useMemo<AcousticElement[]>(() => {
    if (!showAcousticTreatments) return [];
    
    const elements: AcousticElement[] = [];
    const trapSize = 1;

    // Bass traps in corners
    const corners = [
      [trapSize / 2, trapSize / 2, trapSize / 2],
      [length - trapSize / 2, trapSize / 2, trapSize / 2],
      [trapSize / 2, trapSize / 2, width - trapSize / 2],
      [length - trapSize / 2, trapSize / 2, width - trapSize / 2],
      [trapSize / 2, height - trapSize / 2, trapSize / 2],
      [length - trapSize / 2, height - trapSize / 2, trapSize / 2],
      [trapSize / 2, height - trapSize / 2, width - trapSize / 2],
      [length - trapSize / 2, height - trapSize / 2, width - trapSize / 2],
    ];

    corners.forEach((pos, i) => {
      elements.push({
        id: `bass-trap-${i}`,
        type: "bass-trap",
        position: pos as [number, number, number],
        rotation: [0, 0, 0],
        dimensions: [trapSize, trapSize, trapSize],
        wall: "corner",
      });
    });

    // Absorption panels on side walls
    const panelWidth = 2;
    const panelHeight = 4;
    const panelDepth = 0.17;
    const leftWallPanels = Math.floor((width - 4) / 5);

    for (let i = 0; i < leftWallPanels; i++) {
      elements.push({
        id: `absorption-left-${i}`,
        type: "absorption",
        position: [panelDepth / 2, height / 2, 2 + i * 5 + 2.5],
        rotation: [0, Math.PI / 2, 0],
        dimensions: [panelWidth, panelHeight, panelDepth],
        wall: "west",
      });
      elements.push({
        id: `absorption-right-${i}`,
        type: "absorption",
        position: [length - panelDepth / 2, height / 2, 2 + i * 5 + 2.5],
        rotation: [0, -Math.PI / 2, 0],
        dimensions: [panelWidth, panelHeight, panelDepth],
        wall: "east",
      });
    }

    // Diffusers on back wall
    const diffuserSize = 2;
    const diffuserDepth = 0.5;
    const backWallDiffusers = Math.floor((length - 4) / 3);

    for (let i = 0; i < backWallDiffusers; i++) {
      elements.push({
        id: `diffuser-back-${i}`,
        type: "diffuser",
        position: [2 + i * 3 + 1.5, height / 2, width - diffuserDepth / 2],
        rotation: [0, 0, 0],
        dimensions: [diffuserSize, diffuserSize, diffuserDepth],
        wall: "north",
      });
    }

    return elements;
  }, [length, width, height, showAcousticTreatments]);

  return (
    <>
      {/* Scene atmosphere */}
      <color attach="background" args={["#0a0f18"]} />
      <fog attach="fog" args={["#0a0f18", Math.max(length, width, height) * 1.5, Math.max(length, width, height) * 6]} />

      {/* Camera - auto-fit isometric view */}
      {(() => {
        const { position } = computeIsometricCameraFit(length, width, height, 50);
        return (
          <PerspectiveCamera
            makeDefault
            position={position}
            fov={50}
            near={0.1}
            far={Math.max(length, width, height) * 12}
          />
        );
      })()}

      {/* Lighting - Key/Fill/Rim setup for depth */}
      
      {/* Base ambient - slightly warmer for less sterile look */}
      <ambientLight intensity={0.35} color="#e8eef8" />
      
      {/* Hemisphere for sky/ground gradient */}
      <hemisphereLight args={["#b8d4f0", "#1a2530", 0.5]} />
      
      {/* Key light - main directional from upper corner */}
      <directionalLight
        position={[length * 1.2, height * 2.5, width * 0.3]}
        intensity={1.0}
        color="#f5f5ff"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-far={Math.max(length, width, height) * 4}
        shadow-camera-left={-Math.max(length, width)}
        shadow-camera-right={Math.max(length, width)}
        shadow-camera-top={Math.max(length, width)}
        shadow-camera-bottom={-Math.max(length, width)}
        shadow-bias={-0.0001}
      />
      
      {/* Fill light - softer from opposite side */}
      <directionalLight
        position={[-length * 0.5, height * 1.5, width * 1.2]}
        intensity={0.4}
        color="#cce0ff"
      />
      
      {/* Rim/edge lights - highlight room edges */}
      <pointLight position={[length / 2, height - 0.5, width / 2]} intensity={0.35} color="#fff8f0" />
      <pointLight position={[0, height * 0.3, 0]} intensity={0.25} color="#60a5fa" distance={Math.max(length, width) * 1.5} />
      <pointLight position={[length, height * 0.3, width]} intensity={0.25} color="#60a5fa" distance={Math.max(length, width) * 1.5} />
      
      {/* Ground reflection simulation */}
      <pointLight position={[length / 2, 0.5, width / 2]} intensity={0.15} color="#94a3b8" distance={Math.max(length, width)} />

      {/* Grounding shadows */}
      <ContactShadows
        opacity={0.35}
        blur={2.0}
        far={Math.max(length, width, height) * 1.5}
        resolution={512}
        scale={[Math.max(length, width) * 1.3, Math.max(length, width) * 1.3]}
        position={[length / 2, 0.002, width / 2]}
        color="#000000"
      />

      {/* Room */}
      <RoomGeometry dimensions={dimensions} showWalls={showWalls} />

      {/* Measurement Grid */}
      <MeasurementGrid dimensions={dimensions} isVisible={showGrid} units={units} />

      {/* Dimension Labels */}
      <DimensionLabels dimensions={dimensions} units={units} />

      {/* Ear Height Reference Plane */}
      <EarHeightPlane
        roomDimensions={dimensions}
        earHeightFt={earHeightFt}
        isVisible={showEarHeightPlane}
      />

      {/* Floor SPL Heatmap */}
      <FloorHeatmap
        roomDimensions={dimensions}
        speakers={speakerPlacements}
        speakerHeightFt={speakerHeightFt}
        earHeightFt={earHeightFt}
        isVisible={showHeatmap && !showCoverageQuality}
        opacity={heatmapOpacity}
        zoneResults={zoneResults}
        targetSpl={targetSpl}
      />

      {/* SPL Contour Lines */}
      <SPLContourLines
        roomDimensions={dimensions}
        speakers={speakerPlacements}
        speakerHeightFt={speakerHeightFt}
        earHeightFt={earHeightFt}
        isVisible={showContourLines && !showCoverageQuality}
        targetSpl={targetSpl}
        zoneResults={zoneResults}
      />

      {/* Coverage Quality View (simplified good/bad visualization) */}
      <CoverageQualityView
        roomDimensions={dimensions}
        speakers={speakerPlacements}
        speakerHeightFt={speakerHeightFt}
        earHeightFt={earHeightFt}
        isVisible={showCoverageQuality}
        targetSpl={targetSpl}
        zoneResults={zoneResults}
      />

      {/* Clickable floor for avatar movement + double-click recenter */}
      <ClickableFloor
        dimensions={dimensions}
        onFloorClick={onAvatarMove}
        isWalkthroughMode={isWalkthroughMode}
        onDoubleClickRecenter={(pos) => {
          // Double-click in orbit mode: move avatar to that position
          // The orbit target will follow since it tracks the avatar
          onAvatarMove(pos);
        }}
      />

      {/* Human Avatar */}
      {showAvatar && (
        <HumanAvatar
          position={avatarPosition}
          earHeightFt={earHeightFt}
          isSeated={isSeated}
          isSelected={isAvatarSelected}
          onSelect={() => setIsAvatarSelected(!isAvatarSelected)}
          currentSplDb={avatarSpl}
          showFloatingLabel={!isWalkthroughMode} // Hide when walkthrough HUD is visible
        />
      )}

      {/* Camera controller for avatar following */}
      <CameraController
        avatarPosition={avatarPosition}
        isFollowing={isFollowingAvatar && isWalkthroughMode}
        dimensions={dimensions}
        earHeightFt={earHeightFt}
      />

      {/* Orbit target follower - keeps orbit centered on avatar or room */}
      <OrbitTargetFollower
        controlsRef={orbitControlsRef}
        avatarPosition={avatarPosition}
        dimensions={dimensions}
        earHeightFt={earHeightFt}
        orbitTargetMode={orbitTargetMode}
        isWalkthroughMode={isWalkthroughMode}
      />

      {/* Camera preset / fly-to rig */}
      <CameraRig
        command={cameraCommand}
        dimensions={dimensions}
        earHeightFt={earHeightFt}
        avatarPosition={avatarPosition}
        controlsRef={orbitControlsRef}
        isWalkthroughMode={isWalkthroughMode}
      />

      {/* Speakers */}
      {speakerPlacements.map(({ placement, zone, speakerIndex, hasOverride }) => {
        const speaker = getSpeakerById(zone.speakerId);
        const dispersionAngle = speaker?.dispersionAngleDeg ?? 90;
        
        // Calculate room bounds for dragging (with padding)
        const roomBounds = {
          minX: 0.5,
          maxX: length - 0.5,
          minZ: 0.5,
          maxZ: width - 0.5,
        };

        return (
          <Speaker3D
            key={placement.id}
            position={[placement.position.x, speakerHeightFt, placement.position.y]}
            color={zone.color}
            dispersionAngleDeg={dispersionAngle}
            ceilingHeight={speakerHeightFt}
            showCone={showDispersionCones}
            showSpeaker={showSpeakers}
            isHovered={hoveredSpeakerId === placement.id}
            onHover={(hovered) => setHoveredSpeakerId(hovered ? placement.id : null)}
            label={`${zone.name} - ${speaker?.name ?? "Speaker"}`}
            hasOverride={hasOverride}
            // Enable dragging when callback is provided
            isDraggable={Boolean(onSpeakerPositionUpdate)}
            roomBounds={roomBounds}
            onDragEnd={(x, z) => {
              onSpeakerPositionUpdate?.(zone.id, speakerIndex, { x, y: z });
            }}
          />
        );
      })}

      {/* Diagnostic notice when no speakers are available */}
      {speakerPlacements.length === 0 && (
        <Html
          position={[length / 2, height / 2, width / 2]}
          center
          style={{
            background: "rgba(239, 68, 68, 0.9)",
            color: "white",
            padding: "12px 20px",
            borderRadius: "8px",
            fontSize: "14px",
            fontWeight: "600",
            whiteSpace: "nowrap",
            pointerEvents: "none",
            textAlign: "center",
          }}
        >
          <div>No speakers to display</div>
          <div style={{ fontSize: "12px", fontWeight: "400", marginTop: "4px", opacity: 0.9 }}>
            Check zone configuration
          </div>
        </Html>
      )}

      {/* Subwoofers */}
      {subwooferPlacements.map(({ id, zone, position, subwoofer, hasOverride }) => (
        <Subwoofer3D
          key={id}
          position={[position.x, 0, position.y]}
          color={COLORS.subwoofer}
          showSubwoofer={showSubwoofers}
          showBassZone={showBassZones}
          isHovered={hoveredSubwooferId === id}
          onHover={(hovered) => setHoveredSubwooferId(hovered ? id : null)}
          label={`${zone.name} - ${subwoofer.name}`}
          hasOverride={hasOverride}
          sensitivityDb={subwoofer.sensitivityDb}
        />
      ))}

      {/* Acoustic Elements (Optional) */}
      {showAcousticTreatments && acousticElements.map((element) => {
        if (element.type === "bass-trap") {
          return (
            <BassTrap
              key={element.id}
              position={element.position}
              dimensions={element.dimensions}
              isVisible={showBassTraps}
            />
          );
        }
        if (element.type === "absorption") {
          return (
            <AbsorptionPanel
              key={element.id}
              position={element.position}
              dimensions={element.dimensions}
              rotation={element.rotation}
              isVisible={showAbsorption}
            />
          );
        }
        if (element.type === "diffuser") {
          return (
            <Diffuser
              key={element.id}
              position={element.position}
              dimensions={element.dimensions}
              rotation={element.rotation}
              isVisible={showDiffusers}
            />
          );
        }
        return null;
      })}

      {/* Controls - tuned for better navigation */}
      {(() => {
        const { distance: fitDistance } = computeIsometricCameraFit(length, width, height, 50);
        return (
          <OrbitControls
            ref={orbitControlsRef}
            enabled={!isWalkthroughMode}
            enablePan={true}
            enableZoom={true}
            enableRotate={true}
            enableDamping={true}
            dampingFactor={0.08}
            rotateSpeed={0.5}
            zoomSpeed={0.9}
            panSpeed={0.5}
            screenSpacePanning={true}
            target={[length / 2, height / 2, width / 2]}
            mouseButtons={{
              LEFT: THREE.MOUSE.ROTATE,
              MIDDLE: THREE.MOUSE.DOLLY,
              RIGHT: THREE.MOUSE.PAN,
            }}
            // Prevent extremely shallow angles
            minPolarAngle={Math.PI * 0.1}
            maxPolarAngle={Math.PI * 0.85}
            // Distance limits based on fit calculation
            minDistance={Math.max(3, fitDistance * 0.3)}
            maxDistance={fitDistance * 2.5}
          />
        );
      })()}
      
      {/* Orientation gizmo - shows XYZ axes in corner */}
      {!isWalkthroughMode && (
        <GizmoHelper
          alignment="bottom-left"
          margin={[80, 80]}
          renderPriority={2}
        >
          <GizmoViewport 
            axisColors={["#ef4444", "#22c55e", "#3b82f6"]} 
            labelColor="white"
            hideNegativeAxes
          />
        </GizmoHelper>
      )}
    </>
  );
}

// ============================================================
// CONTROL PANEL
// ============================================================

function ControlPanel({
  // Room structure
  showWalls,
  setShowWalls,
  showGrid,
  setShowGrid,
  // Speakers
  showSpeakers,
  setShowSpeakers,
  showDispersionCones,
  setShowDispersionCones,
  showSubwoofers,
  setShowSubwoofers,
  showBassZones,
  setShowBassZones,
  // SPL Visualization
  showEarHeightPlane,
  setShowEarHeightPlane,
  showHeatmap,
  setShowHeatmap,
  heatmapOpacity,
  setHeatmapOpacity,
  showContourLines,
  setShowContourLines,
  showCoverageQuality,
  setShowCoverageQuality,
  // Acoustic treatments
  showAcousticTreatments,
  setShowAcousticTreatments,
  showBassTraps,
  setShowBassTraps,
  showAbsorption,
  setShowAbsorption,
  showDiffusers,
  setShowDiffusers,
  // Stats
  speakerCount,
  subwooferCount,
  // Walkthrough mode
  isWalkthroughMode,
  setIsWalkthroughMode,
  showAvatar,
  setShowAvatar,
  isFollowingAvatar,
  setIsFollowingAvatar,
  // Collapse state
  isCollapsed,
  setIsCollapsed,
}: {
  showWalls: boolean;
  setShowWalls: (v: boolean) => void;
  showGrid: boolean;
  setShowGrid: (v: boolean) => void;
  showSpeakers: boolean;
  setShowSpeakers: (v: boolean) => void;
  showDispersionCones: boolean;
  setShowDispersionCones: (v: boolean) => void;
  showSubwoofers: boolean;
  setShowSubwoofers: (v: boolean) => void;
  showBassZones: boolean;
  setShowBassZones: (v: boolean) => void;
  showEarHeightPlane: boolean;
  setShowEarHeightPlane: (v: boolean) => void;
  showHeatmap: boolean;
  setShowHeatmap: (v: boolean) => void;
  heatmapOpacity: number;
  setHeatmapOpacity: (v: number) => void;
  showContourLines: boolean;
  setShowContourLines: (v: boolean) => void;
  showCoverageQuality: boolean;
  setShowCoverageQuality: (v: boolean) => void;
  showAcousticTreatments: boolean;
  setShowAcousticTreatments: (v: boolean) => void;
  showBassTraps: boolean;
  setShowBassTraps: (v: boolean) => void;
  showAbsorption: boolean;
  setShowAbsorption: (v: boolean) => void;
  showDiffusers: boolean;
  setShowDiffusers: (v: boolean) => void;
  speakerCount: number;
  subwooferCount: number;
  // Walkthrough mode
  isWalkthroughMode: boolean;
  setIsWalkthroughMode: (v: boolean) => void;
  showAvatar: boolean;
  setShowAvatar: (v: boolean) => void;
  isFollowingAvatar: boolean;
  setIsFollowingAvatar: (v: boolean) => void;
  // Collapse state
  isCollapsed: boolean;
  setIsCollapsed: (v: boolean) => void;
}) {
  // Collapsed state - show only expand button
  if (isCollapsed) {
    return (
      <button
        onClick={() => setIsCollapsed(false)}
        style={{
          position: "absolute",
          top: "20px",
          right: "20px",
          background: "rgba(15, 23, 42, 0.9)",
          backdropFilter: "blur(12px)",
          border: "1px solid rgba(100, 116, 139, 0.3)",
          borderRadius: "12px",
          padding: "12px 16px",
          color: "white",
          cursor: "pointer",
          zIndex: 100,
          display: "flex",
          alignItems: "center",
          gap: "8px",
          fontSize: "13px",
          fontWeight: "500",
          transition: "all 0.2s ease",
        }}
        onMouseOver={(e) => {
          e.currentTarget.style.background = "rgba(15, 23, 42, 1)";
          e.currentTarget.style.borderColor = "#B87333";
        }}
        onMouseOut={(e) => {
          e.currentTarget.style.background = "rgba(15, 23, 42, 0.9)";
          e.currentTarget.style.borderColor = "rgba(100, 116, 139, 0.3)";
        }}
      >
        <span style={{ fontSize: "16px" }}>⚙️</span>
        <span>Controls</span>
      </button>
    );
  }

  return (
    <div
      style={{
        position: "absolute",
        top: "20px",
        right: "20px",
        background: "rgba(15, 23, 42, 0.95)",
        backdropFilter: "blur(12px)",
        borderRadius: "16px",
        padding: "20px",
        color: "white",
        fontSize: "13px",
        zIndex: 100,
        minWidth: "240px",
        maxHeight: "calc(100vh - 100px)",
        overflowY: "auto",
        boxShadow: "0 8px 32px rgba(0,0,0,0.4)",
        border: "1px solid rgba(100, 116, 139, 0.2)",
      }}
    >
      <div
        style={{
          fontWeight: "700",
          marginBottom: "16px",
          fontSize: "14px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span style={{ fontSize: "18px" }}>🎛️</span>
          3D View Controls
        </div>
        <button
          onClick={() => setIsCollapsed(true)}
          style={{
            background: "transparent",
            border: "none",
            color: "#64748b",
            cursor: "pointer",
            padding: "4px 8px",
            borderRadius: "4px",
            fontSize: "16px",
            transition: "all 0.15s ease",
          }}
          onMouseOver={(e) => {
            e.currentTarget.style.color = "#B87333";
            e.currentTarget.style.background = "rgba(184, 115, 51, 0.1)";
          }}
          onMouseOut={(e) => {
            e.currentTarget.style.color = "#64748b";
            e.currentTarget.style.background = "transparent";
          }}
          title="Collapse panel"
        >
          ✕
        </button>
      </div>

      {/* Stats */}
      <div style={{ 
        background: "rgba(184, 115, 51, 0.1)", 
        border: "1px solid rgba(184, 115, 51, 0.3)",
        borderRadius: "8px",
        padding: "10px 12px",
        marginBottom: "16px",
        fontSize: "12px",
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px" }}>
          <span style={{ color: "#94a3b8" }}>Speakers:</span>
          <span style={{ color: "#B87333", fontWeight: "600" }}>{speakerCount}</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <span style={{ color: "#94a3b8" }}>Subwoofers:</span>
          <span style={{ color: "#10b981", fontWeight: "600" }}>{subwooferCount}</span>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        {/* Walkthrough Mode Section */}
        <div style={{ borderBottom: "1px solid rgba(100, 116, 139, 0.3)", paddingBottom: "12px" }}>
          <div style={{ fontSize: "10px", color: "#94a3b8", marginBottom: "8px", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Room Walkthrough
          </div>
          
          {/* Mode toggle button */}
          <button
            onClick={() => setIsWalkthroughMode(!isWalkthroughMode)}
            style={{
              width: "100%",
              padding: "10px 14px",
              background: isWalkthroughMode 
                ? "linear-gradient(135deg, #B87333 0%, #8B5A2B 100%)"
                : "rgba(100, 116, 139, 0.2)",
              border: isWalkthroughMode 
                ? "1px solid #B87333"
                : "1px solid rgba(100, 116, 139, 0.3)",
              borderRadius: "8px",
              color: "white",
              fontSize: "13px",
              fontWeight: "600",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "8px",
              transition: "all 0.2s ease",
              marginBottom: "10px",
            }}
          >
            <span style={{ fontSize: "16px" }}>{isWalkthroughMode ? "🚶" : "👁️"}</span>
            {isWalkthroughMode ? "Exit Walkthrough" : "Enter Room"}
          </button>

          {isWalkthroughMode && (
            <>
              <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer", marginTop: "8px" }}>
                <input
                  type="checkbox"
                  checked={showAvatar}
                  onChange={(e) => setShowAvatar(e.target.checked)}
                  style={{ accentColor: "#B87333", width: "16px", height: "16px" }}
                />
                <span>Show Avatar</span>
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer", marginTop: "8px" }}>
                <input
                  type="checkbox"
                  checked={isFollowingAvatar}
                  onChange={(e) => setIsFollowingAvatar(e.target.checked)}
                  style={{ accentColor: "#B87333", width: "16px", height: "16px" }}
                />
                <span>Camera Follow</span>
              </label>
              <div style={{ 
                marginTop: "10px", 
                padding: "8px",
                background: "rgba(184, 115, 51, 0.1)",
                borderRadius: "6px",
                fontSize: "10px",
                color: "#94a3b8",
              }}>
                Click anywhere on the floor to move the avatar and see SPL at that position
              </div>
            </>
          )}
        </div>

        {/* Speakers Section */}
        <div style={{ borderBottom: "1px solid rgba(100, 116, 139, 0.3)", paddingBottom: "12px" }}>
          <div style={{ fontSize: "10px", color: "#94a3b8", marginBottom: "8px", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Speaker Layout
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={showSpeakers}
              onChange={(e) => setShowSpeakers(e.target.checked)}
              style={{ accentColor: "#B87333", width: "16px", height: "16px" }}
            />
            <span>Show Speakers</span>
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer", marginTop: "8px" }}>
            <input
              type="checkbox"
              checked={showDispersionCones}
              onChange={(e) => setShowDispersionCones(e.target.checked)}
              style={{ accentColor: "#B87333", width: "16px", height: "16px" }}
            />
            <span>Dispersion Cones</span>
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer", marginTop: "8px" }}>
            <input
              type="checkbox"
              checked={showSubwoofers}
              onChange={(e) => setShowSubwoofers(e.target.checked)}
              style={{ accentColor: "#10b981", width: "16px", height: "16px" }}
            />
            <span>Show Subwoofers</span>
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer", marginTop: "8px" }}>
            <input
              type="checkbox"
              checked={showBassZones}
              onChange={(e) => setShowBassZones(e.target.checked)}
              style={{ accentColor: "#10b981", width: "16px", height: "16px" }}
            />
            <span>Bass Influence Zones</span>
          </label>
          {/* Drag hint */}
          <div style={{
            marginTop: "10px",
            padding: "6px 8px",
            background: "rgba(59, 130, 246, 0.1)",
            borderRadius: "4px",
            border: "1px solid rgba(59, 130, 246, 0.2)",
          }}>
            <div style={{
              fontSize: "10px",
              color: "#60a5fa",
              display: "flex",
              alignItems: "center",
              gap: "6px",
            }}>
              <span style={{ fontSize: "12px" }}>💡</span>
              <span>Drag speakers to reposition and see SPL changes</span>
            </div>
          </div>
        </div>

        {/* SPL Coverage Section */}
        <div style={{ borderBottom: "1px solid rgba(100, 116, 139, 0.3)", paddingBottom: "12px" }}>
          <div style={{ fontSize: "10px", color: "#94a3b8", marginBottom: "8px", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            SPL Coverage (at Ear Height)
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={showHeatmap}
              onChange={(e) => setShowHeatmap(e.target.checked)}
              style={{ accentColor: "#22c55e", width: "16px", height: "16px" }}
            />
            <span>Coverage Heatmap</span>
          </label>
          {showHeatmap && (
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginTop: "8px", marginLeft: "26px" }}>
              <span style={{ fontSize: "11px", color: "#94a3b8" }}>Opacity:</span>
              <input
                type="range"
                min={0.3}
                max={1}
                step={0.1}
                value={heatmapOpacity}
                onChange={(e) => setHeatmapOpacity(parseFloat(e.target.value))}
                style={{ flex: 1, accentColor: "#22c55e" }}
              />
            </div>
          )}
          <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer", marginTop: "8px" }}>
            <input
              type="checkbox"
              checked={showContourLines}
              onChange={(e) => setShowContourLines(e.target.checked)}
              style={{ accentColor: "#f59e0b", width: "16px", height: "16px" }}
            />
            <span>dB Contour Lines</span>
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer", marginTop: "8px" }}>
            <input
              type="checkbox"
              checked={showCoverageQuality}
              onChange={(e) => setShowCoverageQuality(e.target.checked)}
              style={{ accentColor: "#a855f7", width: "16px", height: "16px" }}
            />
            <span>Coverage Quality View</span>
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer", marginTop: "8px" }}>
            <input
              type="checkbox"
              checked={showEarHeightPlane}
              onChange={(e) => setShowEarHeightPlane(e.target.checked)}
              style={{ accentColor: "#64748b", width: "16px", height: "16px" }}
            />
            <span>Ear Height Reference</span>
          </label>
        </div>

        {/* Room Structure */}
        <div style={{ borderBottom: "1px solid rgba(100, 116, 139, 0.3)", paddingBottom: "12px" }}>
          <div style={{ fontSize: "10px", color: "#94a3b8", marginBottom: "8px", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Room Structure
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={showWalls}
              onChange={(e) => setShowWalls(e.target.checked)}
              style={{ accentColor: "#64748b", width: "16px", height: "16px" }}
            />
            <span>Show Walls</span>
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer", marginTop: "8px" }}>
            <input
              type="checkbox"
              checked={showGrid}
              onChange={(e) => setShowGrid(e.target.checked)}
              style={{ accentColor: "#64748b", width: "16px", height: "16px" }}
            />
            <span>Measurement Grid</span>
          </label>
        </div>

        {/* Acoustic Treatments (Optional) */}
        <div>
          <div style={{ fontSize: "10px", color: "#94a3b8", marginBottom: "8px", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Acoustic Treatments
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={showAcousticTreatments}
              onChange={(e) => setShowAcousticTreatments(e.target.checked)}
              style={{ accentColor: "#a855f7", width: "16px", height: "16px" }}
            />
            <span>Show Treatments</span>
          </label>
          {showAcousticTreatments && (
            <>
              <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer", marginTop: "8px", marginLeft: "26px" }}>
                <input
                  type="checkbox"
                  checked={showBassTraps}
                  onChange={(e) => setShowBassTraps(e.target.checked)}
                  style={{ accentColor: COLORS.bassTrap, width: "14px", height: "14px" }}
                />
                <div style={{ width: "8px", height: "8px", background: COLORS.bassTrap, borderRadius: "2px" }} />
                <span style={{ fontSize: "12px" }}>Bass Traps</span>
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer", marginTop: "6px", marginLeft: "26px" }}>
                <input
                  type="checkbox"
                  checked={showAbsorption}
                  onChange={(e) => setShowAbsorption(e.target.checked)}
                  style={{ accentColor: COLORS.absorption, width: "14px", height: "14px" }}
                />
                <div style={{ width: "8px", height: "8px", background: COLORS.absorption, borderRadius: "2px" }} />
                <span style={{ fontSize: "12px" }}>Absorption</span>
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer", marginTop: "6px", marginLeft: "26px" }}>
                <input
                  type="checkbox"
                  checked={showDiffusers}
                  onChange={(e) => setShowDiffusers(e.target.checked)}
                  style={{ accentColor: COLORS.diffuser, width: "14px", height: "14px" }}
                />
                <div style={{ width: "8px", height: "8px", background: COLORS.diffuser, borderRadius: "2px" }} />
                <span style={{ fontSize: "12px" }}>Diffusers</span>
              </label>
            </>
          )}
        </div>
      </div>

    </div>
  );
}

// ============================================================
// SPL LEGEND COMPONENT (Compact floating legend)
// ============================================================

function SPLLegend({ 
  showHeatmap, 
  showCoverageQuality, 
  isWalkthroughMode 
}: { 
  showHeatmap: boolean; 
  showCoverageQuality: boolean; 
  isWalkthroughMode: boolean;
}) {
  // Auto-collapse in walkthrough mode
  const [isCollapsed, setIsCollapsed] = useState(false);
  
  // Auto-collapse when entering walkthrough mode
  useEffect(() => {
    if (isWalkthroughMode) {
      setIsCollapsed(true);
    }
  }, [isWalkthroughMode]);
  
  if (!showHeatmap && !showCoverageQuality) return null;
  
  // In walkthrough mode when collapsed, show a tiny toggle button
  if (isWalkthroughMode && isCollapsed) {
    return (
      <button
        onClick={() => setIsCollapsed(false)}
        style={{
          position: "absolute",
          bottom: "20px",
          left: "20px",
          background: "rgba(15, 23, 42, 0.75)",
          backdropFilter: "blur(8px)",
          borderRadius: "8px",
          padding: "8px 12px",
          color: "#94a3b8",
          fontSize: "10px",
          zIndex: 100,
          border: "1px solid rgba(100, 116, 139, 0.2)",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          gap: "6px",
          transition: "all 0.15s ease",
        }}
        onMouseOver={(e) => {
          e.currentTarget.style.borderColor = "#B87333";
          e.currentTarget.style.color = "white";
        }}
        onMouseOut={(e) => {
          e.currentTarget.style.borderColor = "rgba(100, 116, 139, 0.2)";
          e.currentTarget.style.color = "#94a3b8";
        }}
      >
        <div style={{
          width: "12px",
          height: "6px",
          borderRadius: "2px",
          background: "linear-gradient(90deg, #581c87, #22c55e, #dc2626)",
        }} />
        <span>Legend</span>
      </button>
    );
  }
  
  return (
    <div
      style={{
        position: "absolute",
        bottom: isWalkthroughMode ? "20px" : "80px",
        left: "20px",
        background: "rgba(15, 23, 42, 0.9)",
        backdropFilter: "blur(8px)",
        borderRadius: "10px",
        padding: isCollapsed ? "8px 12px" : "12px 14px",
        color: "white",
        fontSize: "11px",
        zIndex: 100,
        border: "1px solid rgba(100, 116, 139, 0.2)",
        maxWidth: isCollapsed ? "auto" : "180px",
        transition: "all 0.2s ease",
      }}
    >
      <div 
        onClick={() => setIsCollapsed(!isCollapsed)}
        style={{ 
          display: "flex", 
          alignItems: "center", 
          justifyContent: "space-between",
          cursor: "pointer",
          gap: "8px",
        }}
      >
        <span style={{ fontSize: "9px", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.05em" }}>
          SPL Legend
        </span>
        <span style={{ fontSize: "10px", color: "#64748b" }}>{isCollapsed ? "▶" : "▼"}</span>
      </div>
      
      {!isCollapsed && (
        <>
          {/* Compact gradient bar */}
          {showHeatmap && !showCoverageQuality && (
            <div style={{ marginTop: "8px" }}>
              <div style={{
                height: "10px",
                borderRadius: "3px",
                background: "linear-gradient(90deg, #581c87 0%, #3b82f6 25%, #22c55e 50%, #f59e0b 75%, #dc2626 100%)",
                border: "1px solid rgba(255,255,255,0.1)",
              }} />
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "8px", color: "#64748b", marginTop: "4px" }}>
                <span>Quiet</span>
                <span>Target</span>
                <span>Loud</span>
              </div>
            </div>
          )}
          
          {/* Compact legend items */}
          <div style={{ display: "flex", flexDirection: "column", gap: "4px", marginTop: "8px", fontSize: "10px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <div style={{ width: "10px", height: "10px", background: "#581c87", borderRadius: "2px", flexShrink: 0 }} />
              <span style={{ color: "#c4b5fd" }}>Dead Zone</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <div style={{ width: "10px", height: "10px", background: "#3b82f6", borderRadius: "2px", flexShrink: 0 }} />
              <span style={{ color: "#93c5fd" }}>Below Target</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <div style={{ width: "10px", height: "10px", background: "#22c55e", borderRadius: "2px", flexShrink: 0, boxShadow: "0 0 4px #22c55e80" }} />
              <span style={{ color: "#86efac", fontWeight: "600" }}>Optimal</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <div style={{ width: "10px", height: "10px", background: "#f59e0b", borderRadius: "2px", flexShrink: 0 }} />
              <span style={{ color: "#fcd34d" }}>Above Target</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <div style={{ width: "10px", height: "10px", background: "#dc2626", borderRadius: "2px", flexShrink: 0 }} />
              <span style={{ color: "#fca5a5" }}>Hotspot</span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ============================================================
// MAIN COMPONENT
// ============================================================

export default function Room3DVisualization({
  roomLength = 20,
  roomWidth = 15,
  roomHeight = 10,
  units = "feet",
  onClose,
  zones = [],
  zoneResults,
  speakerHeight,
  listenerPosture = "standing",
  getSubwoofer,
  onSpeakerPositionUpdate,
}: Room3DVisualizationProps) {
  // Room visibility toggles
  const [showWalls, setShowWalls] = useState(true);
  const [showGrid, setShowGrid] = useState(true);

  // Speaker visibility toggles
  const [showSpeakers, setShowSpeakers] = useState(true);
  const [showDispersionCones, setShowDispersionCones] = useState(true);
  const [showSubwoofers, setShowSubwoofers] = useState(true);
  const [showBassZones, setShowBassZones] = useState(false);

  // SPL Coverage visualization (at ear height) - ON by default
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [heatmapOpacity, setHeatmapOpacity] = useState(0.75);
  const [showContourLines, setShowContourLines] = useState(true);
  const [showCoverageQuality, setShowCoverageQuality] = useState(false);
  const [showEarHeightPlane, setShowEarHeightPlane] = useState(false);

  // Acoustic treatments toggles (optional)
  const [showAcousticTreatments, setShowAcousticTreatments] = useState(false);
  const [showBassTraps, setShowBassTraps] = useState(true);
  const [showAbsorption, setShowAbsorption] = useState(true);
  const [showDiffusers, setShowDiffusers] = useState(true);

  // Walkthrough mode state
  const [isWalkthroughMode, setIsWalkthroughMode] = useState(false);
  const [showAvatar, setShowAvatar] = useState(true);
  const [isFollowingAvatar, setIsFollowingAvatar] = useState(false);
  const [cameraCommand, setCameraCommand] = useState<CameraCommand | null>(null);
  
  // UI visibility state for immersive walkthrough
  const [isControlPanelCollapsed, setIsControlPanelCollapsed] = useState(false);
  const [hideAllUI, setHideAllUI] = useState(false);
  
  // Orbit target mode: "avatar" keeps orbit centered on listener, "room" orbits room center
  const [orbitTargetMode, setOrbitTargetMode] = useState<OrbitTargetMode>("avatar");
  
  // Auto-collapse control panel when entering walkthrough mode
  useEffect(() => {
    if (isWalkthroughMode) {
      setIsControlPanelCollapsed(true);
    }
  }, [isWalkthroughMode]);

  // Convert dimensions to feet internally with sanity fallbacks
  const rawLengthFt = toFeet(roomLength, units);
  const rawWidthFt = toFeet(roomWidth, units);
  const rawHeightFt = toFeet(roomHeight, units);
  
  // Fallback to sensible defaults if dimensions are invalid
  const roomLengthFt = (Number.isFinite(rawLengthFt) && rawLengthFt > 0) ? rawLengthFt : 20;
  const roomWidthFt = (Number.isFinite(rawWidthFt) && rawWidthFt > 0) ? rawWidthFt : 15;
  const roomHeightFt = (Number.isFinite(rawHeightFt) && rawHeightFt > 0) ? rawHeightFt : 10;
  
  const rawSpeakerHeightFt = speakerHeight ? toFeet(speakerHeight, units) : roomHeightFt;
  const speakerHeightFt = (Number.isFinite(rawSpeakerHeightFt) && rawSpeakerHeightFt > 0) ? rawSpeakerHeightFt : roomHeightFt;
  const earHeightFt = listenerPosture === "standing" ? EAR_HEIGHT_STANDING_FT : EAR_HEIGHT_SEATED_FT;

  // Avatar position state (starts in center of room)
  const [avatarPosition, setAvatarPosition] = useState<[number, number, number]>([
    roomLengthFt / 2,
    0,
    roomWidthFt / 2,
  ]);

  // Handle avatar movement
  const handleAvatarMove = useCallback((newPos: [number, number, number]) => {
    setAvatarPosition(newPos);
  }, []);

  const issueCameraCommand = useCallback((type: CameraCommandType) => {
    setCameraCommand({ id: Date.now() + Math.floor(Math.random() * 1000), type });
  }, []);

  // Cinematic fly-to on entering/exiting walkthrough
  useEffect(() => {
    if (isWalkthroughMode) {
      issueCameraCommand("walkthrough");
    } else {
      issueCameraCommand("overview");
    }
  }, [isWalkthroughMode, issueCameraCommand]);
  
  // Movement step size for arrow keys (in feet)
  const MOVE_STEP = 0.5;
  
  // Keyboard shortcuts: H for hiding UI, Arrow keys for avatar movement
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger if user is typing in an input
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      
      // H key - toggle UI visibility
      if (e.key === 'h' || e.key === 'H') {
        setHideAllUI(prev => !prev);
        return;
      }

      // Camera quick actions
      if (e.key === "1") {
        issueCameraCommand("overview");
        return;
      }
      if (e.key === "2") {
        issueCameraCommand("top");
        return;
      }
      if (e.key === "f" || e.key === "F") {
        setOrbitTargetMode("avatar"); // Switch to avatar-centered orbit
        issueCameraCommand("focusAvatar");
        return;
      }
      
      // Arrow keys - move avatar (only when avatar is shown)
      if (!showAvatar) return;
      
      let newX = avatarPosition[0];
      let newZ = avatarPosition[2];
      
      switch (e.key) {
        case 'ArrowUp':
          newZ = avatarPosition[2] - MOVE_STEP;
          e.preventDefault(); // Prevent page scroll
          break;
        case 'ArrowDown':
          newZ = avatarPosition[2] + MOVE_STEP;
          e.preventDefault();
          break;
        case 'ArrowLeft':
          newX = avatarPosition[0] - MOVE_STEP;
          e.preventDefault();
          break;
        case 'ArrowRight':
          newX = avatarPosition[0] + MOVE_STEP;
          e.preventDefault();
          break;
        // WASD convenience (walkthrough vibe)
        case 'w':
        case 'W':
          newZ = avatarPosition[2] - MOVE_STEP;
          e.preventDefault();
          break;
        case 's':
        case 'S':
          newZ = avatarPosition[2] + MOVE_STEP;
          e.preventDefault();
          break;
        case 'a':
        case 'A':
          newX = avatarPosition[0] - MOVE_STEP;
          e.preventDefault();
          break;
        case 'd':
        case 'D':
          newX = avatarPosition[0] + MOVE_STEP;
          e.preventDefault();
          break;
        default:
          return; // Not an arrow key, ignore
      }
      
      // Clamp to room boundaries (with padding)
      const padding = 0.5;
      newX = Math.max(padding, Math.min(roomLengthFt - padding, newX));
      newZ = Math.max(padding, Math.min(roomWidthFt - padding, newZ));
      
      setAvatarPosition([newX, 0, newZ]);
    };
    
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [avatarPosition, issueCameraCommand, roomLengthFt, roomWidthFt, showAvatar]);

  const dimensions: RoomDimensions = {
    length: roomLengthFt,
    width: roomWidthFt,
    height: roomHeightFt,
  };

  // Get speaker and subwoofer placements
  const speakerPlacements = useMemo(
    () => getSpeakerPlacementsWithOverrides(zones, zoneResults),
    [zones, zoneResults]
  );

  const subwooferPlacements = useMemo(
    () => getSubwooferPlacementsWithOverrides(zones, zoneResults, getSubwoofer),
    [zones, zoneResults, getSubwoofer]
  );

  // Calculate current SPL at avatar position for the HUD
  const currentAvatarSpl = useMemo(() => {
    return calculateSplAtPoint(
      avatarPosition[0],
      earHeightFt,
      avatarPosition[2],
      speakerPlacements,
      speakerHeightFt,
      zoneResults
    );
  }, [avatarPosition, earHeightFt, speakerPlacements, speakerHeightFt, zoneResults]);

  // Get target SPL and noise floor from first zone results
  const targetSpl = useMemo(() => {
    if (zoneResults) {
      const firstZoneResult = Object.values(zoneResults)[0];
      return firstZoneResult?.targetSplDb ?? 75;
    }
    return 75;
  }, [zoneResults]);

  const noiseFloor = useMemo(() => {
    if (zoneResults) {
      const firstZoneResult = Object.values(zoneResults)[0];
      return firstZoneResult?.backgroundNoiseDb ?? 45;
    }
    return 45;
  }, [zoneResults]);

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 1000,
        background: "linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #0f172a 100%)",
      }}
    >
      {/* Header - minimal in walkthrough mode */}
      {!hideAllUI && (
        <div
          style={{
            position: "absolute",
            top: "20px",
            left: "20px",
            zIndex: 100,
            display: "flex",
            alignItems: "center",
            gap: "16px",
          }}
        >
          <button
            onClick={onClose}
            style={{
              background: "rgba(15, 23, 42, 0.95)",
              border: "1px solid rgba(100, 116, 139, 0.3)",
              color: "white",
              padding: isWalkthroughMode ? "8px 14px" : "10px 20px",
              borderRadius: "10px",
              cursor: "pointer",
              fontSize: isWalkthroughMode ? "12px" : "14px",
              fontWeight: "600",
              display: "flex",
              alignItems: "center",
              gap: "8px",
              backdropFilter: "blur(12px)",
              transition: "all 0.2s ease",
            }}
            onMouseOver={(e) => {
              e.currentTarget.style.background = "rgba(184, 115, 51, 0.9)";
              e.currentTarget.style.borderColor = "#B87333";
            }}
            onMouseOut={(e) => {
              e.currentTarget.style.background = "rgba(15, 23, 42, 0.95)";
              e.currentTarget.style.borderColor = "rgba(100, 116, 139, 0.3)";
            }}
          >
            ← {isWalkthroughMode ? "Exit" : "Back to Calculator"}
          </button>

          {/* Room info - hidden in walkthrough mode */}
          {!isWalkthroughMode && (
            <div
              style={{
                background: "rgba(15, 23, 42, 0.95)",
                backdropFilter: "blur(12px)",
                borderRadius: "10px",
                padding: "10px 20px",
                color: "white",
                border: "1px solid rgba(100, 116, 139, 0.2)",
              }}
            >
              <span style={{ fontWeight: "700", fontSize: "15px" }}>
                🔊 3D Speaker Layout
              </span>
              <span style={{ color: "#94a3b8", marginLeft: "12px", fontSize: "13px" }}>
                {roomLength} × {roomWidth} × {roomHeight} {units}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Camera HUD (quick navigation) */}
      {!hideAllUI && (
        <div
          style={{
            position: "absolute",
            top: "20px",
            right: "20px",
            zIndex: 120,
            display: "flex",
            gap: "8px",
            alignItems: "center",
          }}
          className="no-print"
        >
          {/* Orbit target mode toggle */}
          <div
            style={{
              display: "flex",
              borderRadius: "10px",
              overflow: "hidden",
              border: "1px solid rgba(100, 116, 139, 0.25)",
              backdropFilter: "blur(10px)",
            }}
          >
            <button
              onClick={() => setOrbitTargetMode("avatar")}
              style={{
                background: orbitTargetMode === "avatar" 
                  ? "rgba(184, 115, 51, 0.4)" 
                  : "rgba(15, 23, 42, 0.75)",
                border: "none",
                color: orbitTargetMode === "avatar" ? "#e0f2fe" : "#94a3b8",
                padding: "6px 10px",
                cursor: "pointer",
                fontSize: "11px",
                fontWeight: 600,
              }}
              title="Orbit around listener"
            >
              👤 Orbit Listener
            </button>
            <button
              onClick={() => setOrbitTargetMode("room")}
              style={{
                background: orbitTargetMode === "room" 
                  ? "rgba(184, 115, 51, 0.4)" 
                  : "rgba(15, 23, 42, 0.75)",
                border: "none",
                borderLeft: "1px solid rgba(100, 116, 139, 0.25)",
                color: orbitTargetMode === "room" ? "#e0f2fe" : "#94a3b8",
                padding: "6px 10px",
                cursor: "pointer",
                fontSize: "11px",
                fontWeight: 600,
              }}
              title="Orbit around room center"
            >
              🏠 Orbit Room
            </button>
          </div>
          
          <div style={{ width: "1px", height: "24px", background: "rgba(100, 116, 139, 0.3)" }} />
          
          <button
            onClick={() => issueCameraCommand("overview")}
            style={{
              background: "rgba(15, 23, 42, 0.75)",
              border: "1px solid rgba(100, 116, 139, 0.25)",
              color: "#e2e8f0",
              padding: "8px 10px",
              borderRadius: "10px",
              cursor: "pointer",
              fontSize: "12px",
              fontWeight: 700,
              backdropFilter: "blur(10px)",
            }}
            title="Overview (1)"
          >
            Overview
          </button>
          <button
            onClick={() => issueCameraCommand("top")}
            style={{
              background: "rgba(15, 23, 42, 0.75)",
              border: "1px solid rgba(100, 116, 139, 0.25)",
              color: "#e2e8f0",
              padding: "8px 10px",
              borderRadius: "10px",
              cursor: "pointer",
              fontSize: "12px",
              fontWeight: 700,
              backdropFilter: "blur(10px)",
            }}
            title="Top view (2)"
          >
            Top
          </button>
          
          {/* Find Listener button - prominent, always finds the avatar */}
          <button
            onClick={() => {
              setOrbitTargetMode("avatar"); // Switch to avatar-centered orbit
              if (isWalkthroughMode) setIsFollowingAvatar(true);
              issueCameraCommand("focusAvatar");
            }}
            style={{
              background: "linear-gradient(135deg, rgba(184, 115, 51, 0.35), rgba(34, 197, 94, 0.25))",
              border: "2px solid rgba(184, 115, 51, 0.6)",
              color: "#e0f2fe",
              padding: "8px 14px",
              borderRadius: "10px",
              cursor: "pointer",
              fontSize: "12px",
              fontWeight: 800,
              backdropFilter: "blur(10px)",
              boxShadow: "0 0 20px rgba(184, 115, 51, 0.2)",
              display: "flex",
              alignItems: "center",
              gap: "6px",
            }}
            title="Find and focus on listener (F)"
          >
            <span style={{ fontSize: "14px" }}>📍</span>
            Find Listener
          </button>
        </div>
      )}

      {/* Instructions - hidden in immersive mode */}
      {!hideAllUI && !isWalkthroughMode && (
        <div
          style={{
            position: "absolute",
            bottom: "20px",
            left: "20px",
            background: "rgba(15, 23, 42, 0.9)",
            backdropFilter: "blur(8px)",
            borderRadius: "10px",
            padding: "12px 16px",
            color: "#94a3b8",
            fontSize: "11px",
            zIndex: 100,
            border: "1px solid rgba(100, 116, 139, 0.2)",
            maxWidth: "220px",
          }}
        >
          <div style={{ fontWeight: "600", color: "white", marginBottom: "6px" }}>
            Controls
          </div>
          <div>🖱️ Left drag: Rotate</div>
          <div>🖱️ Right drag: Pan</div>
          <div>🖱️ Scroll: Zoom</div>
          <div>🖱️ Double-click floor: Move listener</div>
          <div style={{ marginTop: "6px", borderTop: "1px solid rgba(100, 116, 139, 0.2)", paddingTop: "6px" }}>
            <span style={{ color: "#64748b" }}>Shortcuts:</span>
          </div>
          <div>⌨️ <kbd style={{ background: "rgba(100, 116, 139, 0.3)", padding: "1px 4px", borderRadius: "3px", fontSize: "10px" }}>F</kbd> Find listener</div>
          <div>⌨️ <kbd style={{ background: "rgba(100, 116, 139, 0.3)", padding: "1px 4px", borderRadius: "3px", fontSize: "10px" }}>1</kbd> Overview</div>
          <div>⌨️ <kbd style={{ background: "rgba(100, 116, 139, 0.3)", padding: "1px 4px", borderRadius: "3px", fontSize: "10px" }}>2</kbd> Top view</div>
        </div>
      )}
      
      {/* Walkthrough instructions - minimal */}
      {!hideAllUI && isWalkthroughMode && (
        <div
          style={{
            position: "absolute",
            bottom: "20px",
            left: "50%",
            transform: "translateX(-50%)",
            background: "rgba(15, 23, 42, 0.6)",
            backdropFilter: "blur(8px)",
            borderRadius: "8px",
            padding: "8px 16px",
            color: "#94a3b8",
            fontSize: "11px",
            zIndex: 100,
            border: "1px solid rgba(100, 116, 139, 0.15)",
            display: "flex",
            alignItems: "center",
            gap: "16px",
          }}
        >
          <span>🖱️ Click floor to move</span>
          <span style={{ color: "#64748b" }}>|</span>
          <span>WASD / Arrows to nudge</span>
          <span style={{ color: "#64748b" }}>|</span>
          <span>Press <kbd style={{ 
            background: "rgba(100, 116, 139, 0.3)", 
            padding: "2px 6px", 
            borderRadius: "4px",
            fontSize: "10px",
            fontWeight: "600",
            color: "white",
          }}>H</kbd> to hide UI</span>
        </div>
      )}
      
      {/* Show UI button when hidden */}
      {hideAllUI && (
        <button
          onClick={() => setHideAllUI(false)}
          style={{
            position: "absolute",
            bottom: "20px",
            right: "20px",
            background: "rgba(15, 23, 42, 0.6)",
            backdropFilter: "blur(8px)",
            borderRadius: "8px",
            padding: "8px 14px",
            color: "#94a3b8",
            fontSize: "11px",
            zIndex: 100,
            border: "1px solid rgba(100, 116, 139, 0.2)",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: "6px",
            transition: "all 0.15s ease",
          }}
          onMouseOver={(e) => {
            e.currentTarget.style.background = "rgba(15, 23, 42, 0.9)";
            e.currentTarget.style.color = "white";
          }}
          onMouseOut={(e) => {
            e.currentTarget.style.background = "rgba(15, 23, 42, 0.6)";
            e.currentTarget.style.color = "#94a3b8";
          }}
        >
          <span>Press H or click to show UI</span>
        </button>
      )}

      {/* Control Panel */}
      {!hideAllUI && (
        <ControlPanel
          showWalls={showWalls}
          setShowWalls={setShowWalls}
          showGrid={showGrid}
          setShowGrid={setShowGrid}
          showSpeakers={showSpeakers}
          setShowSpeakers={setShowSpeakers}
          showDispersionCones={showDispersionCones}
          setShowDispersionCones={setShowDispersionCones}
          showSubwoofers={showSubwoofers}
          setShowSubwoofers={setShowSubwoofers}
          showBassZones={showBassZones}
          setShowBassZones={setShowBassZones}
          showEarHeightPlane={showEarHeightPlane}
          setShowEarHeightPlane={setShowEarHeightPlane}
          showHeatmap={showHeatmap}
          setShowHeatmap={setShowHeatmap}
          heatmapOpacity={heatmapOpacity}
          setHeatmapOpacity={setHeatmapOpacity}
          showContourLines={showContourLines}
          setShowContourLines={setShowContourLines}
          showCoverageQuality={showCoverageQuality}
          setShowCoverageQuality={setShowCoverageQuality}
          showAcousticTreatments={showAcousticTreatments}
          setShowAcousticTreatments={setShowAcousticTreatments}
          showBassTraps={showBassTraps}
          setShowBassTraps={setShowBassTraps}
          showAbsorption={showAbsorption}
          setShowAbsorption={setShowAbsorption}
          showDiffusers={showDiffusers}
          setShowDiffusers={setShowDiffusers}
          speakerCount={speakerPlacements.length}
          subwooferCount={subwooferPlacements.length}
          // Walkthrough mode props
          isWalkthroughMode={isWalkthroughMode}
          setIsWalkthroughMode={setIsWalkthroughMode}
          showAvatar={showAvatar}
          setShowAvatar={setShowAvatar}
          isFollowingAvatar={isFollowingAvatar}
          setIsFollowingAvatar={setIsFollowingAvatar}
          // Collapse state
          isCollapsed={isControlPanelCollapsed}
          setIsCollapsed={setIsControlPanelCollapsed}
        />
      )}

      {/* SPL Meter HUD - shown in walkthrough mode (compact overlay) */}
      {isWalkthroughMode && showAvatar && !hideAllUI && (
        <SPLMeterHUD
          currentSpl={currentAvatarSpl}
          targetSpl={targetSpl}
          noiseFloor={noiseFloor}
          isVisible={true}
          avatarPosition={avatarPosition}
        />
      )}

      {/* SPL Legend - compact floating legend (auto-hides in walkthrough mode) */}
      {!hideAllUI && (
        <SPLLegend 
          showHeatmap={showHeatmap} 
          showCoverageQuality={showCoverageQuality}
          isWalkthroughMode={isWalkthroughMode}
        />
      )}

      {/* Three.js Canvas */}
      <Canvas
        shadows
        gl={{
          antialias: true,
          alpha: false,
          powerPreference: "high-performance",
        }}
        dpr={[1, 2]}
        style={{ width: "100%", height: "100%" }}
      >
        <Suspense fallback={null}>
          <Scene
            dimensions={dimensions}
            showWalls={showWalls}
            showGrid={showGrid}
            showSpeakers={showSpeakers}
            showDispersionCones={showDispersionCones}
            showSubwoofers={showSubwoofers}
            showBassZones={showBassZones}
            showEarHeightPlane={showEarHeightPlane}
            showAcousticTreatments={showAcousticTreatments}
            showBassTraps={showBassTraps}
            showAbsorption={showAbsorption}
            showDiffusers={showDiffusers}
            units={units}
            speakerPlacements={speakerPlacements}
            subwooferPlacements={subwooferPlacements}
            speakerHeightFt={speakerHeightFt}
            earHeightFt={earHeightFt}
            // Walkthrough mode props
            isWalkthroughMode={isWalkthroughMode}
            showAvatar={showAvatar}
            showHeatmap={showHeatmap}
            heatmapOpacity={heatmapOpacity}
            avatarPosition={avatarPosition}
            onAvatarMove={handleAvatarMove}
            isFollowingAvatar={isFollowingAvatar}
            isSeated={listenerPosture === "seated"}
            zoneResults={zoneResults}
            // New SPL visualization props
            showContourLines={showContourLines}
            showCoverageQuality={showCoverageQuality}
            targetSpl={targetSpl}
            cameraCommand={cameraCommand}
            // Speaker position update callback
            onSpeakerPositionUpdate={onSpeakerPositionUpdate}
            // Orbit target mode
            orbitTargetMode={orbitTargetMode}
          />
        </Suspense>
      </Canvas>
    </div>
  );
}
