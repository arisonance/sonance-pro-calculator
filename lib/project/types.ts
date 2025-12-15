// ============================================================
// PROJECT DOCUMENT SCHEMA
// ============================================================
// Wraps the existing single-room ProjectState into a multi-room,
// multi-variant project structure for future save/load/compare features.
//
// Design goals:
// - JSON-serializable for localStorage/Supabase storage
// - Wraps existing ProjectState (no breaking changes to calculations)
// - Supports multi-room projects
// - Supports manual variants/revisions per room for comparison

import type { ProjectState, ProjectResults } from "@/lib/types";

// ============================================================
// PROJECT METADATA
// ============================================================

/**
 * Project metadata - name, client info, timestamps
 */
export interface ProjectMetadata {
  /** User-provided project name */
  name: string;
  
  /** Optional client/customer name */
  client?: string;
  
  /** Optional project location */
  location?: string;
  
  /** ISO timestamp when project was created */
  created_at: string;
  
  /** ISO timestamp when project was last modified */
  updated_at: string;
  
  /** Optional notes/description */
  notes?: string;
}

// ============================================================
// ROOM VARIANT (Manual Revisions)
// ============================================================

/**
 * A single design variant for a room.
 * Users can create multiple variants to compare different speaker layouts,
 * tap settings, or configurations for the same room.
 */
export interface RoomVariant {
  /** Unique identifier for this variant */
  variant_id: string;
  
  /** User-provided label (e.g., "Ceiling 120° layout", "Max SPL config") */
  label: string;
  
  /** ISO timestamp when variant was created */
  created_at: string;
  
  /**
   * The full room design state.
   * This is the existing ProjectState from lib/types.ts.
   * Contains all zone configs, speaker selections, room dimensions, etc.
   */
  state: ProjectState;
  
  /**
   * Optional snapshot of calculated outputs.
   * Useful for comparison views and PDF export without recalculation.
   * Can be null if results haven't been computed/saved yet.
   */
  saved_outputs?: ProjectResults | null;
}

// ============================================================
// PROJECT ROOM
// ============================================================

/**
 * A single room within a project.
 * Each room can have multiple design variants for comparison.
 */
export interface ProjectRoom {
  /** Unique identifier for this room */
  room_id: string;
  
  /** User-provided room name (e.g., "Main Dining", "Bar Area") */
  name: string;
  
  /** All design variants for this room */
  variants: RoomVariant[];
  
  /** Currently active variant ID (for editing/display) */
  active_variant_id: string;
  
  /** Optional room description/notes */
  notes?: string;
}

// ============================================================
// PROJECT DOCUMENT
// ============================================================

/**
 * Top-level project document.
 * Contains project metadata and a list of rooms, each with variants.
 * 
 * Structure:
 * ProjectDocument
 *   └── metadata (name, client, timestamps)
 *   └── rooms[]
 *         └── ProjectRoom
 *               └── variants[]
 *                     └── RoomVariant
 *                           └── state: ProjectState (existing calc state)
 *                           └── saved_outputs?: ProjectResults
 */
export interface ProjectDocument {
  /** Unique identifier for this project (UUID-ish string) */
  project_id: string;
  
  /** Schema version for future migrations */
  schema_version: number;
  
  /** Project metadata */
  metadata: ProjectMetadata;
  
  /** List of rooms in this project */
  rooms: ProjectRoom[];
  
  /** Currently active room ID (for editing/display) */
  active_room_id?: string;
}

// ============================================================
// SCHEMA VERSION
// ============================================================

/**
 * Current schema version.
 * Increment this when making breaking changes to the schema.
 */
export const CURRENT_SCHEMA_VERSION = 1;

// ============================================================
// HELPER TYPES
// ============================================================

/**
 * Minimal project info for list views (without full room data)
 */
export interface ProjectListItem {
  project_id: string;
  name: string;
  client?: string;
  location?: string;
  room_count: number;
  created_at: string;
  updated_at: string;
}

/**
 * Room summary for project overview
 */
export interface RoomSummary {
  room_id: string;
  name: string;
  variant_count: number;
  active_variant_label: string;
  total_speakers?: number;
  total_subwoofers?: number;
}

/**
 * Extract summary info from a project document
 */
export function extractProjectListItem(project: ProjectDocument): ProjectListItem {
  return {
    project_id: project.project_id,
    name: project.metadata.name,
    client: project.metadata.client,
    location: project.metadata.location,
    room_count: project.rooms.length,
    created_at: project.metadata.created_at,
    updated_at: project.metadata.updated_at,
  };
}

/**
 * Extract room summary from a project room
 */
export function extractRoomSummary(room: ProjectRoom): RoomSummary {
  const activeVariant = room.variants.find((v) => v.variant_id === room.active_variant_id);
  
  return {
    room_id: room.room_id,
    name: room.name,
    variant_count: room.variants.length,
    active_variant_label: activeVariant?.label ?? "Default",
    total_speakers: activeVariant?.saved_outputs?.totalSpeakers,
    total_subwoofers: activeVariant?.saved_outputs?.totalSubwoofers,
  };
}

/**
 * Get the active room from a project
 */
export function getActiveRoom(project: ProjectDocument): ProjectRoom | undefined {
  if (!project.active_room_id) {
    return project.rooms[0];
  }
  return project.rooms.find((r) => r.room_id === project.active_room_id);
}

/**
 * Get the active variant from a room
 */
export function getActiveVariant(room: ProjectRoom): RoomVariant | undefined {
  return room.variants.find((v) => v.variant_id === room.active_variant_id);
}

/**
 * Get the active ProjectState from a project (for calculations)
 */
export function getActiveState(project: ProjectDocument): ProjectState | undefined {
  const room = getActiveRoom(project);
  if (!room) return undefined;
  
  const variant = getActiveVariant(room);
  return variant?.state;
}
