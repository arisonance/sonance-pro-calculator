"use client";

import type { ProgramMaterial, ProgramMaterialPreset } from "@/lib/types";
import { PROGRAM_PRESETS } from "@/lib/constants";

interface ProgramMaterialSelectorProps {
  value: ProgramMaterial;
  onChange: (value: ProgramMaterial) => void;
  compact?: boolean;
}

export default function ProgramMaterialSelector({
  value,
  onChange,
  compact = false,
}: ProgramMaterialSelectorProps) {
  const handlePresetChange = (preset: ProgramMaterialPreset) => {
    onChange({
      preset,
      customTargetDb: preset === "custom" ? (value.customTargetDb ?? 80) : undefined,
    });
  };

  const handleCustomDbChange = (db: number) => {
    onChange({
      preset: "custom",
      customTargetDb: db,
    });
  };

  const currentTarget =
    value.preset === "custom"
      ? value.customTargetDb ?? 80
      : PROGRAM_PRESETS[value.preset].targetDb;

  if (compact) {
    return (
      <div className="program-selector compact">
        <select
          value={value.preset}
          onChange={(e) => handlePresetChange(e.target.value as ProgramMaterialPreset)}
          className="program-select"
        >
          {Object.entries(PROGRAM_PRESETS).map(([key, config]) => (
            <option key={key} value={key}>
              {config.label} {key !== "custom" ? `(${config.targetDb} dB)` : ""}
            </option>
          ))}
        </select>

        {value.preset === "custom" && (
          <div className="custom-input">
            <input
              type="number"
              min={60}
              max={100}
              value={value.customTargetDb ?? 80}
              onChange={(e) => handleCustomDbChange(parseFloat(e.target.value) || 80)}
            />
            <span className="unit">dB</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="program-selector">
      <div className="preset-grid">
        {Object.entries(PROGRAM_PRESETS).map(([key, config]) => (
          <button
            key={key}
            type="button"
            className={`preset-card ${value.preset === key ? "active" : ""}`}
            onClick={() => handlePresetChange(key as ProgramMaterialPreset)}
          >
            <div className="preset-label">{config.label}</div>
            {key !== "custom" && (
              <div className="preset-db">{config.targetDb} dB</div>
            )}
            <div className="preset-description">{config.description}</div>
          </button>
        ))}
      </div>

      {value.preset === "custom" && (
        <div className="custom-db-input">
          <label>Custom Target SPL</label>
          <div className="input-with-unit">
            <input
              type="number"
              min={60}
              max={100}
              value={value.customTargetDb ?? 80}
              onChange={(e) =>
                handleCustomDbChange(parseFloat(e.target.value) || 80)
              }
            />
            <span className="unit">dB</span>
          </div>
        </div>
      )}

      <div className="current-value">
        <span className="label">Target SPL:</span>
        <span className="value">{currentTarget} dB</span>
      </div>
    </div>
  );
}
