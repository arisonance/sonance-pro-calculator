"use client";

import type { Zone, ZoneResults, Units, SubwooferSpecs } from "@/lib/types";
import { convertFtToUnits, unitLabel, getPlacementRecommendation, getCrossoverRecommendation } from "@/lib/calc";

interface ZoneResultsCardProps {
  zone: Zone;
  results: ZoneResults;
  units: Units;
  speakerName?: string;
  subwoofer?: SubwooferSpecs;
}

export default function ZoneResultsCard({
  zone,
  results,
  units,
  speakerName,
  subwoofer,
}: ZoneResultsCardProps) {
  const formatDistance = (feet: number) => {
    const value = convertFtToUnits(feet, units);
    return `${value.toFixed(2)} ${unitLabel(units)}`;
  };

  const formatArea = (sqFt: number) => {
    if (units === "meters") {
      const sqM = sqFt * 0.0929; // sq ft to sq m
      return `${sqM.toFixed(1)} m²`;
    }
    return `${sqFt.toFixed(1)} sq ft`;
  };

  const formatPower = (watts: number) => `${watts.toFixed(0)} W`;
  
  const formatTap = (watts: number) => {
    if (watts < 1) {
      return `${(watts * 1000).toFixed(0)} mW`;
    }
    return `${watts.toFixed(2)} W`;
  };

  const getSnrStatusClass = (snr: number) => {
    if (snr >= 25) return "excellent";
    if (snr >= 15) return "good";
    if (snr >= 10) return "marginal";
    return "poor";
  };
  
  const getSnrLabel = (snr: number) => {
    if (snr >= 25) return "Excellent";
    if (snr >= 15) return "Good";
    if (snr >= 10) return "Marginal";
    return "Poor";
  };

  if (!results.valid) {
    return (
      <div className="zone-results-card error" style={{ borderLeftColor: zone.color }}>
        <div className="zone-results-header">
          <div className="zone-color-dot" style={{ backgroundColor: zone.color }} />
          <span className="zone-name">{zone.name}</span>
        </div>
        <div className="error-message">{results.error || "Invalid configuration"}</div>
      </div>
    );
  }

  return (
    <div className="zone-results-card" style={{ borderLeftColor: zone.color }}>
      <div className="zone-results-header">
        <div className="zone-color-dot" style={{ backgroundColor: zone.color }} />
        <span className="zone-name">{zone.name}</span>
        {speakerName && <span className="zone-speaker">{speakerName}</span>}
      </div>

      <div className="zone-results-grid">
        {/* Coverage (CSV outputs) */}
        <div className="result-group">
          <div className="result-group-title">Coverage</div>
          <div className="result-item">
            <span className="result-label">Listener Distance</span>
            <span className="result-value">{formatDistance(results.listenerDistanceFt)}</span>
          </div>
          <div className="result-item">
            <span className="result-label">Coverage Diameter</span>
            <span className="result-value">{formatDistance(results.coverageDiameterFt)}</span>
          </div>
          <div className="result-item">
            <span className="result-label">Coverage Area</span>
            <span className="result-value">{formatArea(results.coverageAreaSqFt)}</span>
          </div>
        </div>

        {/* Layout */}
        <div className="result-group">
          <div className="result-group-title">Layout</div>
          <div className="result-item">
            <span className="result-label">Speakers</span>
            <span className="result-value">{results.totalSpeakers}</span>
            <span className="result-note">
              {results.rows} × {results.columns}
            </span>
          </div>
          <div className="result-item">
            <span className="result-label">Spacing</span>
            <span className="result-value">{formatDistance(results.spacingFt)}</span>
          </div>
          <div className="result-item">
            <span className="result-label">Layout Status</span>
            <span className={`result-value ${results.layoutValid ? "valid" : "warning"}`}>
              {results.layoutValidationMessage}
            </span>
          </div>
        </div>

        {/* Subwoofers */}
        {(results.subwoofersRecommended > 0 || results.subwoofersSelected > 0) && (
          <div className="result-group subwoofer-results">
            <div className="result-group-title">Subwoofers</div>
            <div className="result-item">
              <span className="result-label">Quantity</span>
              <span className="result-value">
                {results.subwoofersSelected > 0 ? results.subwoofersSelected : results.subwoofersRecommended}
              </span>
              <span className="result-note">
                {results.subwoofersSelected > 0 
                  ? (results.subwoofersSelected !== results.subwoofersRecommended 
                      ? `Custom (${results.subwoofersRecommended} recommended)` 
                      : "Selected")
                  : "Recommended"}
              </span>
            </div>
            {results.subwooferModel && (
              <div className="result-item" style={{ gridColumn: "1 / -1" }}>
                <span className="result-label">Model</span>
                <span className="result-value" style={{ fontSize: "0.85rem" }}>
                  {results.subwooferModel}
                </span>
              </div>
            )}
            {results.subwooferAmpPowerW > 0 && (
              <div className="result-item">
                <span className="result-label">Sub Amp Power</span>
                <span className="result-value">{formatPower(results.subwooferAmpPowerW)}</span>
              </div>
            )}
          </div>
        )}

        {/* Subwoofer Recommendations */}
        {subwoofer && results.subwoofersSelected > 0 && (() => {
          const placement = getPlacementRecommendation(subwoofer, results.subwoofersSelected);
          const crossover = getCrossoverRecommendation(subwoofer);
          
          return (
            <div className="result-group subwoofer-recommendations">
              <div className="recommendation-tip">
                <div className="tip-header">
                  <span className="tip-icon">📍</span>
                  <span className="tip-title">Placement</span>
                </div>
                <div className="tip-content">
                  <strong style={{ textTransform: "capitalize" }}>
                    {placement.strategy.replace("-", " ")}
                  </strong>
                  <p>{placement.description}</p>
                </div>
              </div>
              
              <div className="recommendation-tip">
                <div className="tip-header">
                  <span className="tip-icon">🎚️</span>
                  <span className="tip-title">Crossover</span>
                </div>
                <div className="tip-content">
                  <strong>{crossover.frequencyHz} Hz</strong>
                  <p>{crossover.description}</p>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Power/Tap Settings (CSV outputs) */}
        <div className="result-group">
          <div className="result-group-title">Power Settings</div>
          <div className="result-item">
            <span className="result-label">Required Tap</span>
            <span className="result-value">{formatTap(results.requiredTapWatts)}</span>
            <span className="result-note">Exact for target SPL</span>
          </div>
          <div className="result-item">
            <span className="result-label">Recommended Tap</span>
            <span className="result-value highlight">{results.recommendedTapWatts} W</span>
            <span className="result-note">With 20% headroom</span>
          </div>
          <div className="result-item">
            <span className="result-label">Selected Tap</span>
            <span className="result-value">
              {results.selectedTapWatts} W
              <span className={`tap-mode-badge ${results.tapMode}`}>
                {results.tapMode === "auto" ? "Auto" : "Manual"}
              </span>
            </span>
          </div>
          <div className="result-item" style={{ gridColumn: "1 / -1" }}>
            <span className="result-label">Power Status</span>
            <span className={`result-value ${results.powerValidation.startsWith("✓") ? "valid" : "warning"}`}>
              {results.powerValidation}
            </span>
          </div>
        </div>

        {/* SPL (CSV outputs) */}
        <div className="result-group">
          <div className="result-group-title">SPL Performance</div>
          <div className="result-item">
            <span className="result-label">Single Speaker SPL</span>
            <span className="result-value">{results.splSingleSpeakerDb} dB</span>
            <span className="result-note">At listener distance</span>
          </div>
          <div className="result-item">
            <span className="result-label">Max SPL Total</span>
            <span className="result-value highlight">{results.splMaxTapDb} dB</span>
            <span className="result-note">Combined from all speakers</span>
          </div>
          <div className="result-item">
            <span className="result-label">Target SPL</span>
            <span className="result-value">{results.targetSplDb} dB</span>
          </div>
          <div className="result-item">
            <span className="result-label">SPL Headroom</span>
            <span className={`result-value ${results.headroomDb >= 10 ? "good" : results.headroomDb >= 0 ? "marginal" : "poor"}`}>
              {results.headroomDb > 0 ? "+" : ""}{results.headroomDb} dB
            </span>
            <span className="result-note">
              {results.headroomDb >= 10 ? "Excellent" : results.headroomDb >= 0 ? "Adequate" : "Insufficient"}
            </span>
          </div>
        </div>

        {/* Environment/SNR */}
        <div className="result-group">
          <div className="result-group-title">Environment</div>
          <div className="result-item">
            <span className="result-label">Ambient Noise</span>
            <span className="result-value">{results.backgroundNoiseDb} dB</span>
          </div>
          <div className="result-item">
            <span className="result-label">Signal-to-Noise Ratio</span>
            <span className={`result-value snr-${getSnrStatusClass(results.signalToNoiseRatio)}`}>
              {results.signalToNoiseRatio} dB
            </span>
            <span className="result-note">
              {getSnrLabel(results.signalToNoiseRatio)}
              {results.signalToNoiseRatio >= 25 && " (25+ dB ideal)"}
            </span>
          </div>
        </div>

        {/* Amplifier Requirements */}
        <div className="result-group">
          <div className="result-group-title">Amplifier</div>
          <div className="result-item">
            <span className="result-label">Selected Tap Power</span>
            <span className="result-value">{formatPower(results.ampPowerSelectedTapW)}</span>
          </div>
          <div className="result-item">
            <span className="result-label">Max Tap Power</span>
            <span className="result-value">{formatPower(results.ampPowerMaxTapW)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
