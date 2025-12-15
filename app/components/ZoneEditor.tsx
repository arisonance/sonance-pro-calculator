"use client";

import { useEffect, useState } from "react";
import type { Zone, BackgroundNoise, ProgramMaterial, SubwooferSpecs, TapMode } from "@/lib/types";
import type { ProInCeilingSpeaker } from "@/data/speakers";
import { isPendantSpeaker } from "@/data/speakers";
import NoiseSelector from "./NoiseSelector";
import ProgramMaterialSelector from "./ProgramMaterialSelector";
import { NOISE_PRESETS, PROGRAM_PRESETS, getNoiseFloorDb, getTargetSplDb } from "@/lib/constants";

interface ZoneEditorProps {
  zone: Zone;
  speakers: ProInCeilingSpeaker[];
  subwoofers: SubwooferSpecs[];
  defaultNoise: BackgroundNoise;
  defaultProgram: ProgramMaterial;
  onUpdate: (updates: Partial<Zone>) => void;
  /** Recommended tap from calculations (for auto mode display) */
  recommendedTapWatts?: number;
}

export default function ZoneEditor({
  zone,
  speakers,
  subwoofers,
  defaultNoise,
  defaultProgram,
  onUpdate,
  recommendedTapWatts,
}: ZoneEditorProps) {
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameValue, setNameValue] = useState(zone.name);

  // Get current speaker
  const currentSpeaker = speakers.find((s) => s.id === zone.speakerId) ?? speakers[0];

  // Get current subwoofer (if selected)
  const currentSubwoofer = zone.subwooferId && zone.subwooferId !== "none"
    ? subwoofers.find((s) => s.id === zone.subwooferId)
    : undefined;

  // Check if current speaker is a woofer (skip subwoofer section if so)
  const isWooferSpeaker = currentSpeaker?.type === "woofer";
  
  // Check if current speaker is a pendant (show pendant offset field)
  const isPendant = currentSpeaker ? isPendantSpeaker(currentSpeaker) : false;

  // Check if zone has custom environment settings
  const hasCustomNoise = zone.backgroundNoise !== undefined;
  const hasCustomProgram = zone.programMaterial !== undefined;

  // Get effective values
  const effectiveNoise = zone.backgroundNoise ?? defaultNoise;
  const effectiveProgram = zone.programMaterial ?? defaultProgram;
  
  // Get tap mode (default to auto)
  const tapMode: TapMode = zone.tapMode ?? "auto";

  // Ensure tap is valid when speaker changes (only in manual mode)
  useEffect(() => {
    if (currentSpeaker && tapMode === "manual" && !currentSpeaker.tapsWatts.includes(zone.tapWatts)) {
      onUpdate({ tapWatts: currentSpeaker.tapsWatts[0] });
    }
  }, [zone.speakerId, currentSpeaker, zone.tapWatts, tapMode, onUpdate]);

  // Ensure subwoofer tap is valid when subwoofer changes
  useEffect(() => {
    if (currentSubwoofer && currentSubwoofer.tapsWatts) {
      const currentTap = zone.subwooferTapWatts;
      if (!currentTap || !currentSubwoofer.tapsWatts.includes(currentTap)) {
        onUpdate({ subwooferTapWatts: currentSubwoofer.tapsWatts[0] });
      }
    }
  }, [zone.subwooferId, currentSubwoofer, zone.subwooferTapWatts, onUpdate]);
  
  // Reset pendant offset when switching from pendant to ceiling speaker
  useEffect(() => {
    if (!isPendant && zone.pendantOffsetFt && zone.pendantOffsetFt > 0) {
      onUpdate({ pendantOffsetFt: 0 });
    }
  }, [isPendant, zone.pendantOffsetFt, onUpdate]);

  const handleNameSubmit = () => {
    if (nameValue.trim() && nameValue !== zone.name) {
      onUpdate({ name: nameValue.trim() });
    }
    setIsEditingName(false);
  };

  const handleNoiseToggle = () => {
    if (hasCustomNoise) {
      onUpdate({ backgroundNoise: undefined });
    } else {
      onUpdate({ backgroundNoise: defaultNoise });
    }
  };

  const handleProgramToggle = () => {
    if (hasCustomProgram) {
      onUpdate({ programMaterial: undefined });
    } else {
      onUpdate({ programMaterial: defaultProgram });
    }
  };
  
  const handleTapModeChange = (newMode: TapMode) => {
    if (newMode === "auto") {
      onUpdate({ tapMode: "auto" });
    } else {
      // When switching to manual, initialize with recommended tap or first available
      const initialTap = recommendedTapWatts ?? currentSpeaker?.tapsWatts[0] ?? 7.5;
      onUpdate({ tapMode: "manual", tapWatts: initialTap });
    }
  };

  return (
    <div className="zone-editor">
      {/* Zone Name */}
      <div className="zone-editor-header">
        <div
          className="zone-color-badge"
          style={{ backgroundColor: zone.color }}
        />
        {isEditingName ? (
          <input
            type="text"
            className="zone-name-input"
            value={nameValue}
            onChange={(e) => setNameValue(e.target.value)}
            onBlur={handleNameSubmit}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleNameSubmit();
              if (e.key === "Escape") {
                setNameValue(zone.name);
                setIsEditingName(false);
              }
            }}
            autoFocus
          />
        ) : (
          <h3
            className="zone-name-display"
            onClick={() => setIsEditingName(true)}
            title="Click to edit"
          >
            {zone.name}
          </h3>
        )}
      </div>

      {/* Speaker Selection */}
      <div className="zone-editor-section">
        <div className="section-title">Speaker</div>
        <div className="field-grid">
          <div className="field">
            <label>Loudspeaker</label>
            <select
              value={zone.speakerId}
              onChange={(e) => onUpdate({ speakerId: e.target.value })}
            >
              <optgroup label="Ceiling Speakers">
                {speakers
                  .filter((spk) => spk.type !== "pendant" && spk.type !== "woofer")
                  .map((spk) => (
                    <option key={spk.id} value={spk.id}>
                      {spk.name}
                    </option>
                  ))}
              </optgroup>
              <optgroup label="Pendant Speakers">
                {speakers
                  .filter((spk) => spk.type === "pendant")
                  .map((spk) => (
                    <option key={spk.id} value={spk.id}>
                      {spk.name}
                    </option>
                  ))}
              </optgroup>
              <optgroup label="Woofers">
                {speakers
                  .filter((spk) => spk.type === "woofer")
                  .map((spk) => (
                    <option key={spk.id} value={spk.id}>
                      {spk.name}
                    </option>
                  ))}
              </optgroup>
            </select>
          </div>

          {/* Pendant Offset - only show for pendant speakers */}
          {isPendant && (
            <div className="field">
              <label>Pendant Drop (ft)</label>
              <input
                type="number"
                min={0}
                max={20}
                step={0.5}
                value={zone.pendantOffsetFt ?? 0}
                onChange={(e) => onUpdate({ pendantOffsetFt: parseFloat(e.target.value) || 0 })}
                placeholder="0"
              />
            </div>
          )}
        </div>

        {/* Tap Selection */}
        <div className="field-grid" style={{ marginTop: "0.75rem" }}>
          <div className="field">
            <label>Tap Mode</label>
            <select
              value={tapMode}
              onChange={(e) => handleTapModeChange(e.target.value as TapMode)}
            >
              <option value="auto">Auto (Recommended)</option>
              <option value="manual">Manual Override</option>
            </select>
          </div>

          <div className="field">
            <label>
              Transformer Tap
              {tapMode === "auto" && recommendedTapWatts && (
                <span className="tap-auto-badge"> (Auto: {recommendedTapWatts}W)</span>
              )}
            </label>
            {tapMode === "manual" ? (
              <select
                value={zone.tapWatts}
                onChange={(e) => onUpdate({ tapWatts: parseFloat(e.target.value) })}
              >
                {currentSpeaker?.tapsWatts.map((tap) => (
                  <option key={tap} value={tap}>
                    {tap} W
                  </option>
                ))}
              </select>
            ) : (
              <div className="auto-tap-display">
                {recommendedTapWatts ? `${recommendedTapWatts} W` : "Calculating..."}
              </div>
            )}
          </div>
        </div>

        {currentSpeaker && (
          <div className="speaker-info">
            <div className="chip chip--primary">{currentSpeaker.name}</div>
            <div className="chip">{currentSpeaker.sensitivityDb} dB sensitivity</div>
            <div className="chip">{currentSpeaker.dispersionAngleDeg}° coverage</div>
            {currentSpeaker.type === "pendant" && (
              <div className="chip chip--accent">Pendant</div>
            )}
          </div>
        )}
      </div>

      {/* Subwoofer Selection - Only show if main speaker is not a woofer */}
      {!isWooferSpeaker && (
        <div className="zone-editor-section">
          <div className="section-title">Subwoofer</div>
          <div className="field-grid">
            <div className="field">
              <label>Subwoofer Model</label>
              <select
                value={zone.subwooferId ?? "none"}
                onChange={(e) => {
                  const value = e.target.value;
                  if (value === "none") {
                    onUpdate({ subwooferId: undefined, subwooferTapWatts: undefined, subwooferQuantity: undefined });
                  } else {
                    onUpdate({ subwooferId: value });
                  }
                }}
              >
                <option value="none">None (no subwoofer)</option>
                <optgroup label="Professional Series (70V/100V)">
                  {subwoofers
                    .filter((s) => s.series === "professional")
                    .map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.name}
                      </option>
                    ))}
                </optgroup>
                <optgroup label="Invisible Series (Residential)">
                  {subwoofers
                    .filter((s) => s.series === "invisible")
                    .map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.name}
                      </option>
                    ))}
                </optgroup>
              </select>
            </div>

            {currentSubwoofer && currentSubwoofer.tapsWatts && (
              <div className="field">
                <label>Subwoofer Tap (Watts)</label>
                <select
                  value={zone.subwooferTapWatts ?? currentSubwoofer.tapsWatts[0]}
                  onChange={(e) => onUpdate({ subwooferTapWatts: parseFloat(e.target.value) })}
                >
                  {currentSubwoofer.tapsWatts.map((tap) => (
                    <option key={tap} value={tap}>
                      {tap} W
                    </option>
                  ))}
                </select>
              </div>
            )}

            {currentSubwoofer && (
              <div className="field">
                <label>Quantity</label>
                <select
                  value={zone.subwooferQuantity ?? "auto"}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (value === "auto") {
                      onUpdate({ subwooferQuantity: undefined });
                    } else {
                      onUpdate({ subwooferQuantity: parseInt(value) });
                    }
                  }}
                >
                  <option value="auto">Auto (recommended)</option>
                  {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((qty) => (
                    <option key={qty} value={qty}>
                      {qty} subwoofer{qty > 1 ? "s" : ""}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {currentSubwoofer && (
            <div className="speaker-info">
              <div className="chip chip--primary">{currentSubwoofer.name}</div>
              {currentSubwoofer.description && (
                <div className="chip">{currentSubwoofer.description}</div>
              )}
              <div className="chip">
                {currentSubwoofer.frequencyResponseHz.low}Hz - {currentSubwoofer.frequencyResponseHz.high}Hz
              </div>
              {currentSubwoofer.amplifierType === "low-impedance" && (
                <div className="chip">{currentSubwoofer.impedanceOhms}Ω</div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Environment Settings */}
      <div className="zone-editor-section">
        <div className="section-title">Environment</div>

        {/* Background Noise */}
        <div className="environment-setting">
          <div className="setting-header">
            <label>Background Noise</label>
            <label className="toggle-label">
              <input
                type="checkbox"
                checked={hasCustomNoise}
                onChange={handleNoiseToggle}
              />
              <span>Custom for this zone</span>
            </label>
          </div>

          {hasCustomNoise ? (
            <NoiseSelector
              value={effectiveNoise}
              onChange={(noise) => onUpdate({ backgroundNoise: noise })}
              compact
            />
          ) : (
            <div className="default-value">
              Using project default: {NOISE_PRESETS[effectiveNoise.preset].label} ({getNoiseFloorDb(effectiveNoise)} dB)
            </div>
          )}
        </div>

        {/* Program Material */}
        <div className="environment-setting">
          <div className="setting-header">
            <label>Program Material</label>
            <label className="toggle-label">
              <input
                type="checkbox"
                checked={hasCustomProgram}
                onChange={handleProgramToggle}
              />
              <span>Custom for this zone</span>
            </label>
          </div>

          {hasCustomProgram ? (
            <ProgramMaterialSelector
              value={effectiveProgram}
              onChange={(program) => onUpdate({ programMaterial: program })}
              compact
            />
          ) : (
            <div className="default-value">
              Using project default: {PROGRAM_PRESETS[effectiveProgram.preset].label} ({getTargetSplDb(effectiveProgram)} dB target)
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
