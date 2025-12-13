"use client";

import type { Zone, ZoneResults } from "@/lib/types";

interface ZoneListProps {
  zones: Zone[];
  activeZoneId: string | null;
  zoneResults?: Record<string, ZoneResults>;
  onSelectZone: (id: string) => void;
  onAddZone: () => void;
  onRemoveZone: (id: string) => void;
  canRemove?: boolean;
}

export default function ZoneList({
  zones,
  activeZoneId,
  zoneResults,
  onSelectZone,
  onAddZone,
  onRemoveZone,
  canRemove = true,
}: ZoneListProps) {
  return (
    <div className="zone-list">
      <div className="zone-list-header">
        <span className="zone-list-title">Zones</span>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={onAddZone}
        >
          + Add Zone
        </button>
      </div>

      <div className="zone-cards">
        {zones.map((zone) => {
          const results = zoneResults?.[zone.id];
          const isActive = zone.id === activeZoneId;

          return (
            <div
              key={zone.id}
              className={`zone-card ${isActive ? "active" : ""}`}
              onClick={() => onSelectZone(zone.id)}
              style={{ borderLeftColor: zone.color }}
            >
              <div className="zone-card-header">
                <div
                  className="zone-color-indicator"
                  style={{ backgroundColor: zone.color }}
                />
                <span className="zone-name">{zone.name}</span>
                {canRemove && zones.length > 1 && (
                  <button
                    type="button"
                    className="zone-remove-btn no-print"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveZone(zone.id);
                    }}
                    title="Remove zone"
                  >
                    ×
                  </button>
                )}
              </div>

              {results && results.valid && (
                <div className="zone-card-stats">
                  <div className="stat">
                    <span className="stat-value">{results.totalSpeakers}</span>
                    <span className="stat-label">speakers</span>
                  </div>
                  <div className="stat">
                    <span className="stat-value">
                      {results.splDirectDb.toFixed(0)}
                    </span>
                    <span className="stat-label">dB SPL</span>
                  </div>
                  <div className="stat">
                    <span
                      className={`stat-value ${
                        results.signalToNoiseRatio < 10
                          ? "warning"
                          : results.signalToNoiseRatio < 15
                          ? "marginal"
                          : "good"
                      }`}
                    >
                      {results.signalToNoiseRatio.toFixed(0)}
                    </span>
                    <span className="stat-label">dB SNR</span>
                  </div>
                </div>
              )}

              {results && !results.valid && (
                <div className="zone-card-error">
                  {results.error || "Invalid configuration"}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
