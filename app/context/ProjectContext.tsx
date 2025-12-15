"use client";

import {
  createContext,
  useContext,
  useReducer,
  useCallback,
  useMemo,
  type ReactNode,
} from "react";
import type {
  Units,
  ListenerPosture,
  Zone,
  BackgroundNoise,
  ProgramMaterial,
  ProjectResults,
  CoverageMode,
  Point2D,
  Rectangle,
  SpeakerPositionOverride,
  SubwooferPositionOverride,
} from "@/lib/types";
import {
  DEFAULT_BACKGROUND_NOISE,
  DEFAULT_PROGRAM_MATERIAL,
  DEFAULT_ROOM_LENGTH_FT,
  DEFAULT_ROOM_WIDTH_FT,
  DEFAULT_SPEAKER_HEIGHT_FT,
  DEFAULT_COVERAGE_MODE,
  getZoneColor,
  getOverlapFactor,
  M_TO_FT,
  FT_TO_M,
} from "@/lib/constants";
import { calculateProjectResults, toFeet } from "@/lib/calc";
import { speakers, getSpeakerById } from "@/data/speakers";
import { subwoofers, getSubwooferById } from "@/data/subwoofers";
import { generateUniqueZoneName } from "@/lib/calc/validation";

// ============================================================
// STATE TYPE
// ============================================================

interface ProjectState {
  units: Units;
  listenerPosture: ListenerPosture;
  speakerHeight: number;
  coverageMode: CoverageMode;
  roomLength: number;
  roomWidth: number;
  defaultBackgroundNoise: BackgroundNoise;
  defaultProgramMaterial: ProgramMaterial;
  zones: Zone[];
  activeZoneId: string | null;
}

// ============================================================
// ACTION TYPES
// ============================================================

type ProjectAction =
  | { type: "SET_UNITS"; payload: Units }
  | { type: "SET_LISTENER_POSTURE"; payload: ListenerPosture }
  | { type: "SET_SPEAKER_HEIGHT"; payload: number }
  | { type: "SET_COVERAGE_MODE"; payload: CoverageMode }
  | { type: "SET_ROOM_LENGTH"; payload: number }
  | { type: "SET_ROOM_WIDTH"; payload: number }
  | { type: "SET_DEFAULT_NOISE"; payload: BackgroundNoise }
  | { type: "SET_DEFAULT_PROGRAM"; payload: ProgramMaterial }
  | { type: "ADD_ZONE"; payload: Zone }
  | { type: "UPDATE_ZONE"; payload: { id: string; updates: Partial<Zone> } }
  | { type: "REMOVE_ZONE"; payload: string }
  | { type: "SET_ACTIVE_ZONE"; payload: string | null }
  | { type: "CONVERT_UNITS"; payload: Units }
  | { type: "UPDATE_SPEAKER_POSITION"; payload: { zoneId: string; speakerIndex: number; position: Point2D } }
  | { type: "UPDATE_SUBWOOFER_POSITION"; payload: { zoneId: string; subwooferIndex: number; position: Point2D } }
  | { type: "RESET_ZONE_PLACEMENTS"; payload: string }
  | { type: "UPDATE_ZONE_BOUNDARY"; payload: { zoneId: string; boundary: Rectangle } }
  | { type: "LOAD_PROJECT"; payload: ProjectState }
  | { type: "RESET_PROJECT" };

const clampPointToZone = (position: Point2D, zone: Zone): Point2D => {
  const padding = 0.5;
  return {
    x: Math.max(zone.boundary.x + padding, Math.min(zone.boundary.x + zone.boundary.width - padding, position.x)),
    y: Math.max(zone.boundary.y + padding, Math.min(zone.boundary.y + zone.boundary.height - padding, position.y)),
  };
};

// ============================================================
// INITIAL STATE
// ============================================================

// Counter for generating unique zone IDs (avoids hydration mismatch from Date.now())
let zoneIdCounter = 0;

function createDefaultZone(
  roomLengthFt: number,
  roomWidthFt: number,
  existingZones: Zone[] = [],
  stableId?: string
): Zone {
  // Calculate a sensible default boundary for new zones
  let boundary: Rectangle;

  if (existingZones.length === 0) {
    // First zone covers the entire room
    boundary = {
      x: 0,
      y: 0,
      width: roomLengthFt,
      height: roomWidthFt,
    };
  } else {
    // Subsequent zones: try to split the room intelligently
    // Default to right half if there's one zone, or a quarter if more
    const numZones = existingZones.length;
    if (numZones === 1) {
      // Split room in half along the longer dimension
      if (roomLengthFt >= roomWidthFt) {
        boundary = {
          x: roomLengthFt / 2,
          y: 0,
          width: roomLengthFt / 2,
          height: roomWidthFt,
        };
      } else {
        boundary = {
          x: 0,
          y: roomWidthFt / 2,
          width: roomLengthFt,
          height: roomWidthFt / 2,
        };
      }
    } else {
      // For 3+ zones, create a smaller zone in an unused corner
      // Default to bottom-right quadrant
      boundary = {
        x: roomLengthFt / 2,
        y: roomWidthFt / 2,
        width: roomLengthFt / 2,
        height: roomWidthFt / 2,
      };
    }
  }

  return {
    id: stableId ?? `zone-${++zoneIdCounter}`,
    name: generateUniqueZoneName(existingZones),
    color: getZoneColor(existingZones.length),
    boundary,
    speakerId: speakers[0]?.id ?? "",
    tapWatts: speakers[0]?.tapsWatts[0] ?? 7.5,
  };
}

const initialState: ProjectState = {
  units: "feet",
  listenerPosture: "standing",
  speakerHeight: DEFAULT_SPEAKER_HEIGHT_FT,
  coverageMode: DEFAULT_COVERAGE_MODE,
  roomLength: DEFAULT_ROOM_LENGTH_FT,
  roomWidth: DEFAULT_ROOM_WIDTH_FT,
  defaultBackgroundNoise: DEFAULT_BACKGROUND_NOISE,
  defaultProgramMaterial: DEFAULT_PROGRAM_MATERIAL,
  zones: [createDefaultZone(DEFAULT_ROOM_LENGTH_FT, DEFAULT_ROOM_WIDTH_FT, [], "zone-default-1")],
  activeZoneId: null,
};

// ============================================================
// REDUCER
// ============================================================

function projectReducer(state: ProjectState, action: ProjectAction): ProjectState {
  switch (action.type) {
    case "SET_UNITS":
      return { ...state, units: action.payload };

    case "SET_LISTENER_POSTURE":
      return { ...state, listenerPosture: action.payload };

    case "SET_SPEAKER_HEIGHT":
      return { ...state, speakerHeight: action.payload };

    case "SET_COVERAGE_MODE":
      return { ...state, coverageMode: action.payload };

    case "SET_ROOM_LENGTH": {
      const newLength = action.payload;
      const lengthFt = toFeet(newLength, state.units);
      const oldLengthFt = toFeet(state.roomLength, state.units);

      // Update zone boundaries to fit within new room
      const updatedZones = state.zones.map((zone) => {
        const newBoundary = { ...zone.boundary };

        // If zone fills the room length, expand/contract with the room
        if (zone.boundary.x === 0 && Math.abs(zone.boundary.width - oldLengthFt) < 0.01) {
          newBoundary.width = lengthFt;
        }
        // Clamp zone to room bounds if it exceeds
        else if (newBoundary.x + newBoundary.width > lengthFt) {
          newBoundary.width = Math.max(1, lengthFt - newBoundary.x);
        }

        return { ...zone, boundary: newBoundary };
      });

      return { ...state, roomLength: newLength, zones: updatedZones };
    }

    case "SET_ROOM_WIDTH": {
      const newWidth = action.payload;
      const widthFt = toFeet(newWidth, state.units);
      const oldWidthFt = toFeet(state.roomWidth, state.units);

      // Update zone boundaries to fit within new room
      const updatedZones = state.zones.map((zone) => {
        const newBoundary = { ...zone.boundary };

        // If zone fills the room width, expand/contract with the room
        if (zone.boundary.y === 0 && Math.abs(zone.boundary.height - oldWidthFt) < 0.01) {
          newBoundary.height = widthFt;
        }
        // Clamp zone to room bounds if it exceeds
        else if (newBoundary.y + newBoundary.height > widthFt) {
          newBoundary.height = Math.max(1, widthFt - newBoundary.y);
        }

        return { ...zone, boundary: newBoundary };
      });

      return { ...state, roomWidth: newWidth, zones: updatedZones };
    }

    case "SET_DEFAULT_NOISE":
      return { ...state, defaultBackgroundNoise: action.payload };

    case "SET_DEFAULT_PROGRAM":
      return { ...state, defaultProgramMaterial: action.payload };

    case "ADD_ZONE":
      return {
        ...state,
        zones: [...state.zones, action.payload],
        activeZoneId: action.payload.id,
      };

    case "UPDATE_ZONE":
      return {
        ...state,
        zones: state.zones.map((zone) =>
          zone.id === action.payload.id
            ? { ...zone, ...action.payload.updates }
            : zone
        ),
      };

    case "REMOVE_ZONE": {
      const newZones = state.zones.filter((z) => z.id !== action.payload);
      const newActiveId =
        state.activeZoneId === action.payload
          ? newZones[0]?.id ?? null
          : state.activeZoneId;

      return {
        ...state,
        zones: newZones,
        activeZoneId: newActiveId,
      };
    }

    case "SET_ACTIVE_ZONE":
      return { ...state, activeZoneId: action.payload };

    case "CONVERT_UNITS": {
      const newUnits = action.payload;
      if (newUnits === state.units) return state;

      const convert = newUnits === "meters"
        ? (v: number) => Math.round(v * FT_TO_M * 100) / 100
        : (v: number) => Math.round(v * M_TO_FT * 100) / 100;

      return {
        ...state,
        units: newUnits,
        roomLength: convert(state.roomLength),
        roomWidth: convert(state.roomWidth),
        speakerHeight: convert(state.speakerHeight),
      };
    }

    case "UPDATE_SPEAKER_POSITION": {
      const { zoneId, speakerIndex, position } = action.payload;
      return {
        ...state,
        zones: state.zones.map((zone) => {
          if (zone.id !== zoneId) return zone;
          const clampedPosition = clampPointToZone(position, zone);
          
          // Get existing overrides or create empty array
          const existingOverrides = zone.speakerOverrides ?? [];
          
          // Check if override for this speaker already exists
          const existingIdx = existingOverrides.findIndex(
            (o) => o.speakerIndex === speakerIndex
          );
          
          let newOverrides: SpeakerPositionOverride[];
          if (existingIdx >= 0) {
            // Update existing override
            newOverrides = existingOverrides.map((o, i) =>
              i === existingIdx ? { speakerIndex, position: clampedPosition } : o
            );
          } else {
            // Add new override
            newOverrides = [...existingOverrides, { speakerIndex, position: clampedPosition }];
          }
          
          return { ...zone, speakerOverrides: newOverrides };
        }),
      };
    }

    case "UPDATE_SUBWOOFER_POSITION": {
      const { zoneId, subwooferIndex, position } = action.payload;
      return {
        ...state,
        zones: state.zones.map((zone) => {
          if (zone.id !== zoneId) return zone;
          const clampedPosition = clampPointToZone(position, zone);
          
          // Get existing overrides or create empty array
          const existingOverrides = zone.subwooferOverrides ?? [];
          
          // Check if override for this subwoofer already exists
          const existingIdx = existingOverrides.findIndex(
            (o) => o.subwooferIndex === subwooferIndex
          );
          
          let newOverrides: SubwooferPositionOverride[];
          if (existingIdx >= 0) {
            // Update existing override
            newOverrides = existingOverrides.map((o, i) =>
              i === existingIdx ? { subwooferIndex, position: clampedPosition } : o
            );
          } else {
            // Add new override
            newOverrides = [...existingOverrides, { subwooferIndex, position: clampedPosition }];
          }
          
          return { ...zone, subwooferOverrides: newOverrides };
        }),
      };
    }

    case "RESET_ZONE_PLACEMENTS": {
      const zoneId = action.payload;
      return {
        ...state,
        zones: state.zones.map((zone) =>
          zone.id === zoneId
            ? { ...zone, speakerOverrides: undefined, subwooferOverrides: undefined }
            : zone
        ),
      };
    }

    case "UPDATE_ZONE_BOUNDARY": {
      const { zoneId, boundary } = action.payload;
      const roomLengthFt = toFeet(state.roomLength, state.units);
      const roomWidthFt = toFeet(state.roomWidth, state.units);

      // Clamp boundary to room dimensions with minimum size of 2ft
      const minSize = 2;
      const clampedBoundary: Rectangle = {
        x: Math.max(0, Math.min(boundary.x, roomLengthFt - minSize)),
        y: Math.max(0, Math.min(boundary.y, roomWidthFt - minSize)),
        width: Math.max(minSize, Math.min(boundary.width, roomLengthFt - boundary.x)),
        height: Math.max(minSize, Math.min(boundary.height, roomWidthFt - boundary.y)),
      };

      return {
        ...state,
        zones: state.zones.map((zone) =>
          zone.id === zoneId
            ? {
                ...zone,
                boundary: clampedBoundary,
                // Clear speaker/subwoofer overrides when boundary changes
                // since positions may no longer be valid
                speakerOverrides: undefined,
                subwooferOverrides: undefined,
              }
            : zone
        ),
      };
    }

    case "LOAD_PROJECT":
      return {
        ...action.payload,
        activeZoneId: action.payload.zones[0]?.id ?? null,
      };

    case "RESET_PROJECT":
      return initialState;

    default:
      return state;
  }
}

// ============================================================
// CONTEXT TYPE
// ============================================================

interface ProjectContextType {
  state: ProjectState;
  results: ProjectResults | null;
  subwoofers: typeof subwoofers;

  // Actions
  setUnits: (units: Units) => void;
  setListenerPosture: (posture: ListenerPosture) => void;
  setSpeakerHeight: (height: number) => void;
  setCoverageMode: (mode: CoverageMode) => void;
  setRoomLength: (length: number) => void;
  setRoomWidth: (width: number) => void;
  setDefaultNoise: (noise: BackgroundNoise) => void;
  setDefaultProgram: (program: ProgramMaterial) => void;
  addZone: () => void;
  updateZone: (id: string, updates: Partial<Zone>) => void;
  removeZone: (id: string) => void;
  setActiveZone: (id: string | null) => void;
  convertUnits: (units: Units) => void;

  // Position override actions (drag-and-drop)
  updateSpeakerPosition: (zoneId: string, speakerIndex: number, position: Point2D) => void;
  updateSubwooferPosition: (zoneId: string, subwooferIndex: number, position: Point2D) => void;
  resetZonePlacements: (zoneId: string) => void;

  // Zone boundary editing
  updateZoneBoundary: (zoneId: string, boundary: Rectangle) => void;

  // Project persistence
  loadProject: (state: ProjectState) => void;
  resetProject: () => void;
  getSerializableState: () => ProjectState;

  // Helpers
  getActiveZone: () => Zone | undefined;
  getSpeaker: (id: string) => ReturnType<typeof getSpeakerById>;
  getSubwoofer: (id: string) => ReturnType<typeof getSubwooferById>;
}

// ============================================================
// CONTEXT
// ============================================================

const ProjectContext = createContext<ProjectContextType | null>(null);

// ============================================================
// PROVIDER
// ============================================================

export function ProjectProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(projectReducer, initialState);

  // Calculate results whenever state changes
  const results = useMemo(() => {
    if (state.zones.length === 0) return null;

    const roomLengthFt = toFeet(state.roomLength, state.units);
    const roomWidthFt = toFeet(state.roomWidth, state.units);
    const speakerHeightFt = toFeet(state.speakerHeight, state.units);
    const overlapFactor = getOverlapFactor(state.coverageMode);

    return calculateProjectResults(
      state.zones,
      (id) => getSpeakerById(id),
      roomLengthFt,
      roomWidthFt,
      speakerHeightFt,
      state.listenerPosture,
      state.defaultBackgroundNoise,
      state.defaultProgramMaterial,
      (id) => getSubwooferById(id),
      overlapFactor
    );
  }, [state]);

  // Actions
  const setUnits = useCallback((units: Units) => {
    dispatch({ type: "SET_UNITS", payload: units });
  }, []);

  const setListenerPosture = useCallback((posture: ListenerPosture) => {
    dispatch({ type: "SET_LISTENER_POSTURE", payload: posture });
  }, []);

  const setSpeakerHeight = useCallback((height: number) => {
    dispatch({ type: "SET_SPEAKER_HEIGHT", payload: height });
  }, []);

  const setCoverageMode = useCallback((mode: CoverageMode) => {
    dispatch({ type: "SET_COVERAGE_MODE", payload: mode });
  }, []);

  const setRoomLength = useCallback((length: number) => {
    dispatch({ type: "SET_ROOM_LENGTH", payload: length });
  }, []);

  const setRoomWidth = useCallback((width: number) => {
    dispatch({ type: "SET_ROOM_WIDTH", payload: width });
  }, []);

  const setDefaultNoise = useCallback((noise: BackgroundNoise) => {
    dispatch({ type: "SET_DEFAULT_NOISE", payload: noise });
  }, []);

  const setDefaultProgram = useCallback((program: ProgramMaterial) => {
    dispatch({ type: "SET_DEFAULT_PROGRAM", payload: program });
  }, []);

  const addZone = useCallback(() => {
    const roomLengthFt = toFeet(state.roomLength, state.units);
    const roomWidthFt = toFeet(state.roomWidth, state.units);

    // Create a new zone that takes up remaining space or a portion of the room
    const newZone = createDefaultZone(roomLengthFt, roomWidthFt, state.zones);

    dispatch({ type: "ADD_ZONE", payload: newZone });
  }, [state.roomLength, state.roomWidth, state.units, state.zones]);

  const updateZone = useCallback((id: string, updates: Partial<Zone>) => {
    dispatch({ type: "UPDATE_ZONE", payload: { id, updates } });
  }, []);

  const removeZone = useCallback((id: string) => {
    dispatch({ type: "REMOVE_ZONE", payload: id });
  }, []);

  const setActiveZone = useCallback((id: string | null) => {
    dispatch({ type: "SET_ACTIVE_ZONE", payload: id });
  }, []);

  const convertUnits = useCallback((units: Units) => {
    dispatch({ type: "CONVERT_UNITS", payload: units });
  }, []);

  const updateSpeakerPosition = useCallback(
    (zoneId: string, speakerIndex: number, position: Point2D) => {
      dispatch({
        type: "UPDATE_SPEAKER_POSITION",
        payload: { zoneId, speakerIndex, position },
      });
    },
    []
  );

  const updateSubwooferPosition = useCallback(
    (zoneId: string, subwooferIndex: number, position: Point2D) => {
      dispatch({
        type: "UPDATE_SUBWOOFER_POSITION",
        payload: { zoneId, subwooferIndex, position },
      });
    },
    []
  );

  const resetZonePlacements = useCallback((zoneId: string) => {
    dispatch({ type: "RESET_ZONE_PLACEMENTS", payload: zoneId });
  }, []);

  const updateZoneBoundary = useCallback(
    (zoneId: string, boundary: Rectangle) => {
      dispatch({
        type: "UPDATE_ZONE_BOUNDARY",
        payload: { zoneId, boundary },
      });
    },
    []
  );

  // Project persistence
  const loadProject = useCallback((projectState: ProjectState) => {
    dispatch({ type: "LOAD_PROJECT", payload: projectState });
  }, []);

  const resetProject = useCallback(() => {
    dispatch({ type: "RESET_PROJECT" });
  }, []);

  const getSerializableState = useCallback((): ProjectState => {
    // Return a clean copy of the state suitable for serialization
    return {
      units: state.units,
      listenerPosture: state.listenerPosture,
      speakerHeight: state.speakerHeight,
      coverageMode: state.coverageMode,
      roomLength: state.roomLength,
      roomWidth: state.roomWidth,
      defaultBackgroundNoise: state.defaultBackgroundNoise,
      defaultProgramMaterial: state.defaultProgramMaterial,
      zones: state.zones,
      activeZoneId: state.activeZoneId,
    };
  }, [state]);

  // Helpers
  const getActiveZone = useCallback(() => {
    return state.zones.find((z) => z.id === state.activeZoneId);
  }, [state.zones, state.activeZoneId]);

  const getSpeaker = useCallback((id: string) => {
    return getSpeakerById(id);
  }, []);

  const getSubwoofer = useCallback((id: string) => {
    return getSubwooferById(id);
  }, []);

  const value: ProjectContextType = {
    state,
    results,
    subwoofers,
    setUnits,
    setListenerPosture,
    setSpeakerHeight,
    setCoverageMode,
    setRoomLength,
    setRoomWidth,
    setDefaultNoise,
    setDefaultProgram,
    addZone,
    updateZone,
    removeZone,
    setActiveZone,
    convertUnits,
    updateSpeakerPosition,
    updateSubwooferPosition,
    resetZonePlacements,
    updateZoneBoundary,
    loadProject,
    resetProject,
    getSerializableState,
    getActiveZone,
    getSpeaker,
    getSubwoofer,
  };

  return (
    <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>
  );
}

// ============================================================
// HOOK
// ============================================================

export function useProject() {
  const context = useContext(ProjectContext);
  if (!context) {
    throw new Error("useProject must be used within a ProjectProvider");
  }
  return context;
}
