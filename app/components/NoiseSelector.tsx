"use client";

import type { BackgroundNoise, NoisePreset } from "@/lib/types";
import { NOISE_PRESETS } from "@/lib/constants";

interface NoiseSelectorProps {
  value: BackgroundNoise;
  onChange: (value: BackgroundNoise) => void;
  compact?: boolean;
}

export default function NoiseSelector({
  value,
  onChange,
  compact = false,
}: NoiseSelectorProps) {
  const handlePresetChange = (preset: NoisePreset) => {
    onChange({
      preset,
      customDb: preset === "custom" ? (value.customDb ?? 50) : undefined,
    });
  };

  const handleCustomDbChange = (db: number) => {
    onChange({
      preset: "custom",
      customDb: db,
    });
  };

  const currentDb =
    value.preset === "custom"
      ? value.customDb ?? 50
      : NOISE_PRESETS[value.preset].db;

  if (compact) {
    return (
      <div className="noise-selector compact">
        <select
          value={value.preset}
          onChange={(e) => handlePresetChange(e.target.value as NoisePreset)}
          className="noise-select"
        >
          {Object.entries(NOISE_PRESETS).map(([key, config]) => (
            <option key={key} value={key}>
              {config.label} {key !== "custom" ? `(${config.db} dB)` : ""}
            </option>
          ))}
        </select>

        {value.preset === "custom" && (
          <div className="custom-input">
            <input
              type="number"
              min={20}
              max={100}
              value={value.customDb ?? 50}
              onChange={(e) => handleCustomDbChange(parseFloat(e.target.value) || 50)}
            />
            <span className="unit">dB</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="noise-selector">
      <div className="preset-grid">
        {Object.entries(NOISE_PRESETS).map(([key, config]) => (
          <button
            key={key}
            type="button"
            className={`preset-card ${value.preset === key ? "active" : ""}`}
            onClick={() => handlePresetChange(key as NoisePreset)}
          >
            <div className="preset-label">{config.label}</div>
            {key !== "custom" && (
              <div className="preset-db">{config.db} dB</div>
            )}
            <div className="preset-description">{config.description}</div>
          </button>
        ))}
      </div>

      {value.preset === "custom" && (
        <div className="custom-db-input">
          <label>Custom Noise Level</label>
          <div className="input-with-unit">
            <input
              type="number"
              min={20}
              max={100}
              value={value.customDb ?? 50}
              onChange={(e) =>
                handleCustomDbChange(parseFloat(e.target.value) || 50)
              }
            />
            <span className="unit">dB</span>
          </div>
        </div>
      )}

      <div className="current-value">
        <span className="label">Background Noise Level:</span>
        <span className="value">{currentDb} dB</span>
      </div>
    </div>
  );
}
