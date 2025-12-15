// ============================================================
// PROJECT MIGRATIONS & HELPERS
// ============================================================
// Pure functions for creating, wrapping, and manipulating project documents.
// These enable future UI wiring for save/load/variants without changing calcs.

import type { ProjectState, ProjectResults } from "@/lib/types";
import type {
  ProjectDocument,
  ProjectRoom,
  RoomVariant,
  ProjectMetadata,
} from "./types";
import { CURRENT_SCHEMA_VERSION } from "./types";

// ============================================================
// ID GENERATION
// ============================================================

/**
 * Generate a simple unique ID.
 * Uses timestamp + random suffix for uniqueness without crypto dependency.
 */
export function generateId(prefix: string = ""): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 8);
  return prefix ? `${prefix}-${timestamp}-${random}` : `${timestamp}-${random}`;
}

/**
 * Generate ISO timestamp string
 */
export function timestamp(): string {
  return new Date().toISOString();
}

// ============================================================
// CREATE FROM LEGACY STATE
// ============================================================

/**
 * Create a new ProjectDocument from an existing single-room ProjectState.
 * Use this to wrap the current in-memory state into the new document structure.
 * 
 * @param name - Project name
 * @param state - Existing ProjectState from the calculator
 * @param options - Optional metadata fields
 */
export function createProjectFromLegacyState(
  name: string,
  state: ProjectState,
  options?: {
    client?: string;
    location?: string;
    roomName?: string;
    variantLabel?: string;
    savedOutputs?: ProjectResults;
  }
): ProjectDocument {
  const now = timestamp();
  
  const variantId = generateId("var");
  const roomId = generateId("room");
  const projectId = generateId("proj");
  
  const variant: RoomVariant = {
    variant_id: variantId,
    label: options?.variantLabel ?? "Initial Design",
    created_at: now,
    state: state,
    saved_outputs: options?.savedOutputs ?? null,
  };
  
  const room: ProjectRoom = {
    room_id: roomId,
    name: options?.roomName ?? "Room 1",
    variants: [variant],
    active_variant_id: variantId,
  };
  
  const metadata: ProjectMetadata = {
    name: name,
    client: options?.client,
    location: options?.location,
    created_at: now,
    updated_at: now,
  };
  
  return {
    project_id: projectId,
    schema_version: CURRENT_SCHEMA_VERSION,
    metadata: metadata,
    rooms: [room],
    active_room_id: roomId,
  };
}

// ============================================================
// EXTRACT STATE
// ============================================================

/**
 * Extract the active ProjectState from a project document.
 * Returns the state from the active variant of the active room.
 * 
 * @param project - The project document
 * @returns ProjectState or undefined if no active room/variant
 */
export function extractActiveState(project: ProjectDocument): ProjectState | undefined {
  const activeRoom = project.rooms.find((r) => r.room_id === project.active_room_id);
  if (!activeRoom) {
    return project.rooms[0]?.variants[0]?.state;
  }
  
  const activeVariant = activeRoom.variants.find(
    (v) => v.variant_id === activeRoom.active_variant_id
  );
  
  return activeVariant?.state ?? activeRoom.variants[0]?.state;
}

/**
 * Extract ProjectState for a specific room and variant.
 * 
 * @param project - The project document
 * @param roomId - Room ID
 * @param variantId - Variant ID (optional, uses active if not provided)
 */
export function extractStateByIds(
  project: ProjectDocument,
  roomId: string,
  variantId?: string
): ProjectState | undefined {
  const room = project.rooms.find((r) => r.room_id === roomId);
  if (!room) return undefined;
  
  const targetVariantId = variantId ?? room.active_variant_id;
  const variant = room.variants.find((v) => v.variant_id === targetVariantId);
  
  return variant?.state;
}

// ============================================================
// VARIANT OPERATIONS
// ============================================================

/**
 * Create a new variant from the current state (manual revision).
 * Returns a new project document with the variant added to the specified room.
 * 
 * This is a pure function - it does not mutate the input.
 * 
 * @param project - Current project document
 * @param roomId - Room to add variant to
 * @param label - Label for the new variant
 * @param state - The ProjectState for the new variant
 * @param savedOutputs - Optional saved calculation results
 */
export function createVariantFromCurrent(
  project: ProjectDocument,
  roomId: string,
  label: string,
  state: ProjectState,
  savedOutputs?: ProjectResults
): ProjectDocument {
  const now = timestamp();
  const newVariantId = generateId("var");
  
  const newVariant: RoomVariant = {
    variant_id: newVariantId,
    label: label,
    created_at: now,
    state: state,
    saved_outputs: savedOutputs ?? null,
  };
  
  return {
    ...project,
    metadata: {
      ...project.metadata,
      updated_at: now,
    },
    rooms: project.rooms.map((room) => {
      if (room.room_id !== roomId) return room;
      
      return {
        ...room,
        variants: [...room.variants, newVariant],
        active_variant_id: newVariantId, // Switch to the new variant
      };
    }),
  };
}

/**
 * Duplicate an existing variant with a new label.
 * 
 * @param project - Current project document
 * @param roomId - Room containing the variant
 * @param sourceVariantId - Variant to duplicate
 * @param newLabel - Label for the duplicated variant
 */
export function duplicateVariant(
  project: ProjectDocument,
  roomId: string,
  sourceVariantId: string,
  newLabel: string
): ProjectDocument {
  const room = project.rooms.find((r) => r.room_id === roomId);
  const sourceVariant = room?.variants.find((v) => v.variant_id === sourceVariantId);
  
  if (!room || !sourceVariant) {
    return project; // No change if room/variant not found
  }
  
  // Deep clone the state to avoid shared references
  const clonedState = JSON.parse(JSON.stringify(sourceVariant.state)) as ProjectState;
  
  return createVariantFromCurrent(
    project,
    roomId,
    newLabel,
    clonedState,
    sourceVariant.saved_outputs ?? undefined
  );
}

/**
 * Update the state of an existing variant.
 * Returns a new project document with the updated variant.
 * 
 * @param project - Current project document
 * @param roomId - Room ID
 * @param variantId - Variant ID to update
 * @param state - New ProjectState
 * @param savedOutputs - Optional new saved outputs
 */
export function updateVariantState(
  project: ProjectDocument,
  roomId: string,
  variantId: string,
  state: ProjectState,
  savedOutputs?: ProjectResults | null
): ProjectDocument {
  const now = timestamp();
  
  return {
    ...project,
    metadata: {
      ...project.metadata,
      updated_at: now,
    },
    rooms: project.rooms.map((room) => {
      if (room.room_id !== roomId) return room;
      
      return {
        ...room,
        variants: room.variants.map((variant) => {
          if (variant.variant_id !== variantId) return variant;
          
          return {
            ...variant,
            state: state,
            saved_outputs: savedOutputs !== undefined ? savedOutputs : variant.saved_outputs,
          };
        }),
      };
    }),
  };
}

/**
 * Delete a variant from a room.
 * Cannot delete the last variant in a room.
 * 
 * @param project - Current project document
 * @param roomId - Room ID
 * @param variantId - Variant ID to delete
 */
export function deleteVariant(
  project: ProjectDocument,
  roomId: string,
  variantId: string
): ProjectDocument {
  const room = project.rooms.find((r) => r.room_id === roomId);
  
  if (!room || room.variants.length <= 1) {
    return project; // Cannot delete last variant
  }
  
  const now = timestamp();
  
  return {
    ...project,
    metadata: {
      ...project.metadata,
      updated_at: now,
    },
    rooms: project.rooms.map((r) => {
      if (r.room_id !== roomId) return r;
      
      const newVariants = r.variants.filter((v) => v.variant_id !== variantId);
      const newActiveId =
        r.active_variant_id === variantId
          ? newVariants[0]?.variant_id ?? r.active_variant_id
          : r.active_variant_id;
      
      return {
        ...r,
        variants: newVariants,
        active_variant_id: newActiveId,
      };
    }),
  };
}

/**
 * Set the active variant for a room.
 */
export function setActiveVariant(
  project: ProjectDocument,
  roomId: string,
  variantId: string
): ProjectDocument {
  return {
    ...project,
    rooms: project.rooms.map((room) => {
      if (room.room_id !== roomId) return room;
      
      // Verify variant exists
      const variantExists = room.variants.some((v) => v.variant_id === variantId);
      if (!variantExists) return room;
      
      return {
        ...room,
        active_variant_id: variantId,
      };
    }),
  };
}

// ============================================================
// ROOM OPERATIONS
// ============================================================

/**
 * Add a new room to the project.
 * 
 * @param project - Current project document
 * @param roomName - Name for the new room
 * @param initialState - Initial ProjectState for the room
 */
export function addRoom(
  project: ProjectDocument,
  roomName: string,
  initialState: ProjectState
): ProjectDocument {
  const now = timestamp();
  const roomId = generateId("room");
  const variantId = generateId("var");
  
  const variant: RoomVariant = {
    variant_id: variantId,
    label: "Initial Design",
    created_at: now,
    state: initialState,
    saved_outputs: null,
  };
  
  const newRoom: ProjectRoom = {
    room_id: roomId,
    name: roomName,
    variants: [variant],
    active_variant_id: variantId,
  };
  
  return {
    ...project,
    metadata: {
      ...project.metadata,
      updated_at: now,
    },
    rooms: [...project.rooms, newRoom],
    active_room_id: roomId, // Switch to the new room
  };
}

/**
 * Delete a room from the project.
 * Cannot delete the last room.
 */
export function deleteRoom(
  project: ProjectDocument,
  roomId: string
): ProjectDocument {
  if (project.rooms.length <= 1) {
    return project; // Cannot delete last room
  }
  
  const now = timestamp();
  const newRooms = project.rooms.filter((r) => r.room_id !== roomId);
  const newActiveRoomId =
    project.active_room_id === roomId
      ? newRooms[0]?.room_id
      : project.active_room_id;
  
  return {
    ...project,
    metadata: {
      ...project.metadata,
      updated_at: now,
    },
    rooms: newRooms,
    active_room_id: newActiveRoomId,
  };
}

/**
 * Rename a room.
 */
export function renameRoom(
  project: ProjectDocument,
  roomId: string,
  newName: string
): ProjectDocument {
  const now = timestamp();
  
  return {
    ...project,
    metadata: {
      ...project.metadata,
      updated_at: now,
    },
    rooms: project.rooms.map((room) => {
      if (room.room_id !== roomId) return room;
      return { ...room, name: newName };
    }),
  };
}

/**
 * Set the active room.
 */
export function setActiveRoom(
  project: ProjectDocument,
  roomId: string
): ProjectDocument {
  const roomExists = project.rooms.some((r) => r.room_id === roomId);
  if (!roomExists) return project;
  
  return {
    ...project,
    active_room_id: roomId,
  };
}

// ============================================================
// METADATA OPERATIONS
// ============================================================

/**
 * Update project metadata.
 */
export function updateMetadata(
  project: ProjectDocument,
  updates: Partial<Omit<ProjectMetadata, "created_at" | "updated_at">>
): ProjectDocument {
  const now = timestamp();
  
  return {
    ...project,
    metadata: {
      ...project.metadata,
      ...updates,
      updated_at: now,
    },
  };
}

// ============================================================
// VALIDATION
// ============================================================

/**
 * Validate a project document structure.
 * Returns an array of error messages (empty if valid).
 */
export function validateProjectDocument(project: unknown): string[] {
  const errors: string[] = [];
  
  if (!project || typeof project !== "object") {
    return ["Project must be an object"];
  }
  
  const doc = project as Record<string, unknown>;
  
  if (typeof doc.project_id !== "string") {
    errors.push("Missing or invalid project_id");
  }
  
  if (typeof doc.schema_version !== "number") {
    errors.push("Missing or invalid schema_version");
  }
  
  if (!doc.metadata || typeof doc.metadata !== "object") {
    errors.push("Missing or invalid metadata");
  }
  
  if (!Array.isArray(doc.rooms)) {
    errors.push("Missing or invalid rooms array");
  } else if (doc.rooms.length === 0) {
    errors.push("Project must have at least one room");
  } else {
    // Validate each room
    (doc.rooms as unknown[]).forEach((room, index) => {
      if (!room || typeof room !== "object") {
        errors.push(`Room ${index}: Invalid room object`);
        return;
      }
      
      const r = room as Record<string, unknown>;
      
      if (typeof r.room_id !== "string") {
        errors.push(`Room ${index}: Missing room_id`);
      }
      
      if (!Array.isArray(r.variants)) {
        errors.push(`Room ${index}: Missing variants array`);
      } else if (r.variants.length === 0) {
        errors.push(`Room ${index}: Must have at least one variant`);
      }
    });
  }
  
  return errors;
}

/**
 * Check if an object is a valid ProjectDocument.
 */
export function isValidProjectDocument(project: unknown): project is ProjectDocument {
  return validateProjectDocument(project).length === 0;
}
