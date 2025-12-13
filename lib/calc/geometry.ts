import type { Point2D, Rectangle, Units } from "../types";
import { FT_TO_M, M_TO_FT } from "../constants";

/**
 * Convert a value from the specified units to feet (internal unit)
 */
export function toFeet(value: number, units: Units): number {
  return units === "feet" ? value : value * M_TO_FT;
}

/**
 * Convert a value from feet (internal unit) to the specified units
 */
export function fromFeet(valueFt: number, units: Units): number {
  return units === "feet" ? valueFt : valueFt * FT_TO_M;
}

/**
 * Get the unit label for display
 */
export function unitLabel(units: Units): string {
  return units === "feet" ? "ft" : "m";
}

/**
 * Calculate area of a rectangle in square feet
 */
export function rectangleArea(rect: Rectangle): number {
  return rect.width * rect.height;
}

/**
 * Check if a point is inside a rectangle
 */
export function pointInRectangle(point: Point2D, rect: Rectangle): boolean {
  return (
    point.x >= rect.x &&
    point.x <= rect.x + rect.width &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.height
  );
}

/**
 * Check if two rectangles overlap
 */
export function rectanglesOverlap(a: Rectangle, b: Rectangle): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

/**
 * Calculate the intersection of two rectangles
 * Returns null if they don't overlap
 */
export function rectangleIntersection(a: Rectangle, b: Rectangle): Rectangle | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const width = Math.min(a.x + a.width, b.x + b.width) - x;
  const height = Math.min(a.y + a.height, b.y + b.height) - y;

  if (width <= 0 || height <= 0) {
    return null;
  }

  return { x, y, width, height };
}

/**
 * Calculate the center point of a rectangle
 */
export function rectangleCenter(rect: Rectangle): Point2D {
  return {
    x: rect.x + rect.width / 2,
    y: rect.y + rect.height / 2,
  };
}

/**
 * Check if a rectangle is fully contained within another rectangle
 */
export function rectangleContains(outer: Rectangle, inner: Rectangle): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

/**
 * Create a rectangle that represents the entire room
 */
export function createRoomRectangle(lengthFt: number, widthFt: number): Rectangle {
  return {
    x: 0,
    y: 0,
    width: lengthFt,
    height: widthFt,
  };
}

/**
 * Clamp a rectangle to fit within bounds
 */
export function clampRectangle(rect: Rectangle, bounds: Rectangle): Rectangle {
  const x = Math.max(bounds.x, Math.min(rect.x, bounds.x + bounds.width - rect.width));
  const y = Math.max(bounds.y, Math.min(rect.y, bounds.y + bounds.height - rect.height));
  const width = Math.min(rect.width, bounds.width);
  const height = Math.min(rect.height, bounds.height);

  return { x, y, width, height };
}

/**
 * Calculate distance between two points
 */
export function distance(a: Point2D, b: Point2D): number {
  return Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2);
}
