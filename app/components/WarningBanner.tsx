"use client";

import type { ProjectWarning } from "@/lib/types";

interface WarningBannerProps {
  warnings: ProjectWarning[];
  onDismiss?: (index: number) => void;
}

export default function WarningBanner({ warnings, onDismiss }: WarningBannerProps) {
  if (warnings.length === 0) return null;

  const getIcon = (type: ProjectWarning["type"]) => {
    switch (type) {
      case "low-snr":
        return "🔊";
      case "insufficient-spl":
        return "📉";
      case "zone-overlap":
        return "⚠️";
      case "zone-gap":
        return "📐";
      default:
        return "⚠️";
    }
  };

  const getSeverityClass = (severity: ProjectWarning["severity"]) => {
    switch (severity) {
      case "error":
        return "warning-error";
      case "warning":
        return "warning-warn";
      case "info":
        return "warning-info";
      default:
        return "warning-warn";
    }
  };

  return (
    <div className="warning-banner-container">
      {warnings.map((warning, index) => (
        <div
          key={`${warning.type}-${warning.zoneId ?? index}`}
          className={`warning-banner ${getSeverityClass(warning.severity)}`}
        >
          <span className="warning-icon">{getIcon(warning.type)}</span>
          <span className="warning-message">{warning.message}</span>
          {onDismiss && (
            <button
              className="warning-dismiss"
              onClick={() => onDismiss(index)}
              title="Dismiss"
            >
              ×
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
