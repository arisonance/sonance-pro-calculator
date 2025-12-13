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

  const formatPower = (watts: number) => `${watts.toFixed(0)} W`;

  const getSnrStatusClass = (snr: number) => {
    if (snr >= 15) return "good";
    if (snr >= 10) return "marginal";
    return "poor";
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
        {/* Layout */}
        <div className="result-group">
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
        </div>

        {/* Subwoofers */}
        {(results.subwoofersRecommended > 0 || results.subwoofersSelected > 0) && (
          <div className="result-group subwoofer-results">
            <div className="result-item">
              <span className="result-label">Subwoofers</span>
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

        {/* Subwoofer Recommendations - only show if subwoofer is selected */}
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

        {/* SPL */}
        <div className="result-group">
          <div className="result-item">
            <span className="result-label">SPL (Direct)</span>
            <span className="result-value">{results.splDirectDb.toFixed(0)} dB</span>
          </div>
          <div className="result-item">
            <span className="result-label">Uniformity</span>
            <span className="result-value">±{results.uniformityDb.toFixed(1)} dB</span>
            <span className="result-note" title={`Drop to edge: ${results.varianceDb.toFixed(1)} dB, Overlap: ${results.splAtOverlapDb.toFixed(0)} dB`}>
              {results.uniformityDb <= 1.5 ? "Excellent" : results.uniformityDb <= 3 ? "Good" : "Marginal"}
            </span>
          </div>
          <div className="result-item">
            <span className="result-label">Max SPL</span>
            <span className="result-value">{results.splMaxTapDb.toFixed(0)} dB</span>
          </div>
        </div>

        {/* Environment */}
        <div className="result-group">
          <div className="result-item">
            <span className="result-label">Noise Floor</span>
            <span className="result-value">{results.backgroundNoiseDb.toFixed(0)} dB</span>
          </div>
          <div className="result-item">
            <span className="result-label">Target SPL</span>
            <span className="result-value">{results.targetSplDb.toFixed(0)} dB</span>
          </div>
          <div className="result-item">
            <span className="result-label">SNR</span>
            <span className={`result-value snr-${getSnrStatusClass(results.signalToNoiseRatio)}`}>
              {results.signalToNoiseRatio.toFixed(0)} dB
            </span>
            <span className="result-note">
              {results.signalToNoiseRatio >= 15
                ? "Excellent"
                : results.signalToNoiseRatio >= 10
                  ? "Acceptable"
                  : "May be masked"}
            </span>
          </div>
          <div className="result-item">
            <span className="result-label">Headroom</span>
            <span className="result-value">{results.headroomDb.toFixed(0)} dB</span>
          </div>
        </div>

        {/* Power */}
        <div className="result-group">
          <div className="result-item">
            <span className="result-label">Amp Power (Selected)</span>
            <span className="result-value">{formatPower(results.ampPowerSelectedTapW)}</span>
          </div>
          <div className="result-item">
            <span className="result-label">Amp Power (Max Tap)</span>
            <span className="result-value">{formatPower(results.ampPowerMaxTapW)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
