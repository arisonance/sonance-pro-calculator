"use client";

import { useMemo, useState, useCallback, lazy, Suspense } from "react";
import { ProjectProvider, useProject } from "./context/ProjectContext";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { speakers, getSpeakerById } from "@/data/speakers";
import { unitLabel, convertFtToUnits } from "@/lib/calc";
import { NOISE_PRESETS, PROGRAM_PRESETS, OVERLAP_FACTORS, getNoiseFloorDb, getTargetSplDb } from "@/lib/constants";
import type { Units, ListenerPosture, NoisePreset, ProgramMaterialPreset, CoverageMode } from "@/lib/types";
import { createClient } from "@/lib/supabase/client";
import type { CalculatorProject } from "@/lib/supabase/types";

import DiagramContainer from "./components/DiagramContainer";
import ZoneList from "./components/ZoneList";
import ZoneEditor from "./components/ZoneEditor";
import ZoneResultsCard from "./components/ZoneResultsCard";
import WarningBanner from "./components/WarningBanner";
import NoiseSelector from "./components/NoiseSelector";
import ProgramMaterialSelector from "./components/ProgramMaterialSelector";
import { AuthModal, UserMenu, ProjectListModal } from "./components/Auth";

// Lazy load 3D visualization for better initial load
const Room3DVisualization = lazy(() => import("./components/Room3DVisualization"));

function CalculatorContent() {
  const {
    state,
    results,
    subwoofers,
    setRoomLength,
    setRoomWidth,
    setSpeakerHeight,
    setCoverageMode,
    setListenerPosture,
    convertUnits,
    setDefaultNoise,
    setDefaultProgram,
    addZone,
    updateZone,
    removeZone,
    setActiveZone,
    getSpeaker,
    updateSpeakerPosition,
    updateSubwooferPosition,
    resetZonePlacements,
    updateZoneBoundary,
    loadProject,
    getSerializableState,
  } = useProject();

  const { user, loading: authLoading } = useAuth();

  const [showEnvironmentSettings, setShowEnvironmentSettings] = useState(false);
  const [show3DView, setShow3DView] = useState(false);
  
  // Auth and project management state
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showProjectList, setShowProjectList] = useState(false);
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(null);
  const [currentProjectName, setCurrentProjectName] = useState<string>("");
  const [saveProjectName, setSaveProjectName] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const supabase = createClient();

  // Save project handler
  const handleSaveProject = useCallback(async (name?: string) => {
    if (!user) {
      setShowAuthModal(true);
      return;
    }

    const projectName = name || currentProjectName || "Untitled Project";
    setSaving(true);
    setSaveError(null);

    try {
      const projectState = getSerializableState();

      if (currentProjectId) {
        // Update existing project
        const { error } = await supabase
          .from("calculator_projects")
          .update({
            name: projectName,
            state: projectState,
            updated_at: new Date().toISOString(),
          })
          .eq("id", currentProjectId);

        if (error) throw error;
        setCurrentProjectName(projectName);
      } else {
        // Create new project
        const { data, error } = await supabase
          .from("calculator_projects")
          .insert({
            user_id: user.id,
            name: projectName,
            state: projectState,
          })
          .select()
          .single();

        if (error) throw error;
        if (data) {
          setCurrentProjectId((data as { id: string }).id);
          setCurrentProjectName(projectName);
        }
      }

      setShowSaveDialog(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to save project");
    } finally {
      setSaving(false);
    }
  }, [user, currentProjectId, currentProjectName, getSerializableState, supabase]);

  // Load project handler
  const handleLoadProject = useCallback((project: CalculatorProject) => {
    loadProject(project.state);
    setCurrentProjectId(project.id);
    setCurrentProjectName(project.name);
  }, [loadProject]);

  // New project handler
  const handleNewProject = useCallback(() => {
    if (currentProjectId && !confirm("Start a new project? Unsaved changes will be lost.")) {
      return;
    }
    setCurrentProjectId(null);
    setCurrentProjectName("");
    // Reset to default state by reloading the page
    window.location.reload();
  }, [currentProjectId]);

  const activeZone = useMemo(
    () => state.zones.find((z) => z.id === state.activeZoneId),
    [state.zones, state.activeZoneId]
  );

  const formatDistance = (feet: number) => {
    const value = convertFtToUnits(feet, state.units);
    return `${value.toFixed(2)} ${unitLabel(state.units)}`;
  };

  const formatPower = (watts: number) => `${watts.toFixed(0)} W`;

  // Calculate totals from results
  const totals = useMemo(() => {
    if (!results) return { speakers: 0, ampSelectedTap: 0, ampMaxTap: 0, subwoofers: 0, subwooferAmpPower: 0 };
    return {
      speakers: results.totalSpeakers,
      ampSelectedTap: results.totalAmpPowerSelectedTap,
      ampMaxTap: results.totalAmpPowerMaxTap,
      subwoofers: results.totalSubwoofers,
      subwooferAmpPower: results.totalSubwooferAmpPower,
    };
  }, [results]);

  // Show 3D visualization if enabled
  if (show3DView) {
    return (
      <Suspense fallback={
        <div style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "linear-gradient(135deg, var(--sonance-navy-dark) 0%, var(--sonance-navy) 100%)",
          color: "white",
          fontSize: "18px",
        }}>
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: "48px", marginBottom: "16px" }}>🎧</div>
            <div>Loading 3D Visualization...</div>
          </div>
        </div>
      }>
        <Room3DVisualization
          roomLength={state.roomLength}
          roomWidth={state.roomWidth}
          roomHeight={state.speakerHeight}
          units={state.units}
          onClose={() => setShow3DView(false)}
          zones={state.zones}
          zoneResults={results?.zones}
          speakerHeight={state.speakerHeight}
          listenerPosture={state.listenerPosture}
          getSubwoofer={(id) => subwoofers.find(s => s.id === id)}
          onSpeakerPositionUpdate={updateSpeakerPosition}
        />
      </Suspense>
    );
  }

  return (
    <main>
      <div className="calculator-shell">
        <header className="calculator-header">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <img
                src="/sonance_logo_dark.png"
                alt="Sonance"
                style={{ height: "50px", marginBottom: "1.5rem" }}
              />
              <h1>Sonance Pro In-Ceiling Layout Calculator</h1>
              <p>
                Estimate coverage, speaker count, and amplifier power for
                rectangular rooms using Sonance Professional Series in-ceiling
                loudspeakers. Create multiple zones with different speaker and environment settings.
              </p>
            </div>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "0.75rem", marginTop: "0.5rem" }}>
              {/* Auth controls */}
              <div className="no-print" style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                {!authLoading && (
                  user ? (
                    <>
                      <button
                        className="btn btn-save"
                        onClick={() => {
                          if (currentProjectId) {
                            handleSaveProject();
                          } else {
                            setSaveProjectName("");
                            setShowSaveDialog(true);
                          }
                        }}
                        disabled={saving}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "0.5rem",
                          background: "linear-gradient(135deg, #10b981 0%, #059669 100%)",
                          border: "none",
                          borderRadius: "8px",
                          padding: "0.5rem 1rem",
                          color: "white",
                          fontSize: "0.875rem",
                          fontWeight: 500,
                          cursor: saving ? "not-allowed" : "pointer",
                          opacity: saving ? 0.7 : 1,
                        }}
                      >
                        {saving ? (
                          <span style={{ width: 16, height: 16, border: "2px solid rgba(255,255,255,0.3)", borderTopColor: "white", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
                        ) : (
                          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                            <path d="M12.5 14H3.5C2.67157 14 2 13.3284 2 12.5V3.5C2 2.67157 2.67157 2 3.5 2H10.2929C10.5561 2 10.8084 2.10536 10.9929 2.29289L13.7071 5.00711C13.8946 5.19464 14 5.44689 14 5.71011V12.5C14 13.3284 13.3284 14 12.5 14Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                            <path d="M11 14V9.5C11 9.22386 10.7761 9 10.5 9H5.5C5.22386 9 5 9.22386 5 9.5V14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                            <path d="M5 2V5H9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                          </svg>
                        )}
                        {currentProjectId ? "Save" : "Save Project"}
                      </button>
                      <UserMenu onOpenProjectList={() => setShowProjectList(true)} />
                    </>
                  ) : (
                    <button
                      onClick={() => setShowAuthModal(true)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "0.5rem",
                        background: "var(--accent-soft)",
                        border: "1px solid rgba(184, 115, 51, 0.2)",
                        borderRadius: "8px",
                        padding: "0.5rem 1rem",
                        color: "var(--sonance-copper)",
                        fontSize: "0.875rem",
                        fontWeight: 500,
                        cursor: "pointer",
                      }}
                    >
                      <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                        <circle cx="8" cy="5" r="3" stroke="currentColor" strokeWidth="1.5"/>
                        <path d="M2 14C2 11.2386 4.68629 9 8 9C11.3137 9 14 11.2386 14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                      </svg>
                      Sign In to Save
                    </button>
                  )
                )}
              </div>

              {/* Current project name */}
              {currentProjectName && (
                <div className="no-print" style={{ fontSize: "0.8125rem", color: "var(--text-muted)" }}>
                  Project: <span style={{ color: "var(--text-primary)", fontWeight: 500 }}>{currentProjectName}</span>
                </div>
              )}

              {/* Action buttons */}
              <div style={{ display: "flex", gap: "0.75rem" }}>
                <button
                  className="btn btn-3d no-print"
                  onClick={() => setShow3DView(true)}
                >
                  <span style={{ fontSize: "1.1rem" }}>🎧</span>
                  3D Acoustic View
                </button>
                <button
                  className="btn btn-outline no-print"
                  onClick={() => window.print()}
                >
                  Print / Save PDF
                </button>
              </div>
            </div>
          </div>
        </header>

        {/* Warnings */}
        {results && results.warnings.length > 0 && (
          <WarningBanner warnings={results.warnings} />
        )}

        <div className="calculator-grid-3col">
          {/* LEFT: Room & Environment Settings */}
          <section className="card">
            <div style={{ marginBottom: "2rem" }}>
              <div className="section-title">Room & Listener</div>

              <div className="field-grid">
                <div className="field">
                  <label>Unit of Measure</label>
                  <select
                    value={state.units}
                    onChange={(e) => convertUnits(e.target.value as Units)}
                  >
                    <option value="feet">Feet</option>
                    <option value="meters">Meters</option>
                  </select>
                </div>

                <div className="field">
                  <label>Room Length ({unitLabel(state.units)})</label>
                  <input
                    type="number"
                    min={0}
                    value={state.roomLength}
                    onChange={(e) => setRoomLength(parseFloat(e.target.value) || 0)}
                  />
                </div>

                <div className="field">
                  <label>Room Width ({unitLabel(state.units)})</label>
                  <input
                    type="number"
                    min={0}
                    value={state.roomWidth}
                    onChange={(e) => setRoomWidth(parseFloat(e.target.value) || 0)}
                  />
                </div>

                <div className="field">
                  <label>Speaker Height ({unitLabel(state.units)})</label>
                  <input
                    type="number"
                    min={0}
                    value={state.speakerHeight}
                    onChange={(e) => setSpeakerHeight(parseFloat(e.target.value) || 0)}
                  />
                </div>

                <div className="field">
                  <label>Listener Level</label>
                  <select
                    value={state.listenerPosture}
                    onChange={(e) => setListenerPosture(e.target.value as ListenerPosture)}
                  >
                    <option value="standing">Standing</option>
                    <option value="seated">Seated</option>
                  </select>
                </div>

                <div className="field">
                  <label>Coverage Mode</label>
                  <select
                    value={state.coverageMode}
                    onChange={(e) => setCoverageMode(e.target.value as CoverageMode)}
                    title={OVERLAP_FACTORS[state.coverageMode].description}
                  >
                    {Object.entries(OVERLAP_FACTORS).map(([key, config]) => (
                      <option key={key} value={key} title={config.description}>
                        {config.label} ({config.uniformity})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Environment Defaults */}
            <div>
              <div
                className="section-title clickable"
                onClick={() => setShowEnvironmentSettings(!showEnvironmentSettings)}
                style={{ cursor: "pointer" }}
              >
                <span>Environment Defaults</span>
                <span className="collapse-indicator no-print">
                  {showEnvironmentSettings ? "▼" : "►"}
                </span>
              </div>

              {showEnvironmentSettings && (
                <div className="environment-defaults">
                  <div className="field" style={{ marginBottom: "1rem" }}>
                    <label>Background Noise</label>
                    <select
                      value={state.defaultBackgroundNoise.preset}
                      onChange={(e) => {
                        const preset = e.target.value as NoisePreset;
                        setDefaultNoise({
                          preset,
                          customDb: preset === "custom" ? 50 : undefined,
                        });
                      }}
                    >
                      {Object.entries(NOISE_PRESETS).map(([key, config]) => (
                        <option key={key} value={key}>
                          {config.label} {key !== "custom" ? `(${config.db} dB)` : ""}
                        </option>
                      ))}
                    </select>
                    {state.defaultBackgroundNoise.preset === "custom" && (
                      <input
                        type="number"
                        min={20}
                        max={100}
                        value={state.defaultBackgroundNoise.customDb ?? 50}
                        onChange={(e) =>
                          setDefaultNoise({
                            preset: "custom",
                            customDb: parseFloat(e.target.value) || 50,
                          })
                        }
                        style={{ marginTop: "0.5rem" }}
                      />
                    )}
                  </div>

                  <div className="field">
                    <label>Program Material</label>
                    <select
                      value={state.defaultProgramMaterial.preset}
                      onChange={(e) => {
                        const preset = e.target.value as ProgramMaterialPreset;
                        setDefaultProgram({
                          preset,
                          customTargetDb: preset === "custom" ? 80 : undefined,
                        });
                      }}
                    >
                      {Object.entries(PROGRAM_PRESETS).map(([key, config]) => (
                        <option key={key} value={key}>
                          {config.label} {key !== "custom" ? `(${config.targetDb} dB)` : ""}
                        </option>
                      ))}
                    </select>
                    {state.defaultProgramMaterial.preset === "custom" && (
                      <input
                        type="number"
                        min={60}
                        max={100}
                        value={state.defaultProgramMaterial.customTargetDb ?? 80}
                        onChange={(e) =>
                          setDefaultProgram({
                            preset: "custom",
                            customTargetDb: parseFloat(e.target.value) || 80,
                          })
                        }
                        style={{ marginTop: "0.5rem" }}
                      />
                    )}
                  </div>

                  <div className="environment-summary">
                    <div className="summary-item">
                      <span>Noise Floor:</span>
                      <strong>{getNoiseFloorDb(state.defaultBackgroundNoise)} dB</strong>
                    </div>
                    <div className="summary-item">
                      <span>Target SPL:</span>
                      <strong>{getTargetSplDb(state.defaultProgramMaterial)} dB</strong>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Zone List */}
            <div style={{ marginTop: "2rem" }}>
              <ZoneList
                zones={state.zones}
                activeZoneId={state.activeZoneId}
                zoneResults={results?.zones}
                onSelectZone={setActiveZone}
                onAddZone={addZone}
                onRemoveZone={removeZone}
              />
            </div>
          </section>

          {/* CENTER: Zone Editor & Layout Preview */}
          <section className="card">
            {/* Zone Editor */}
            {activeZone && (
              <div style={{ marginBottom: "2rem" }}>
                <ZoneEditor
                  zone={activeZone}
                  speakers={speakers}
                  subwoofers={subwoofers}
                  defaultNoise={state.defaultBackgroundNoise}
                  defaultProgram={state.defaultProgramMaterial}
                  onUpdate={(updates) => updateZone(activeZone.id, updates)}
                />
              </div>
            )}

            {/* Layout Preview */}
            <div>
              <div className="section-title">Layout Preview</div>
              <div className="layout-wrapper">
                <DiagramContainer
                  units={state.units}
                  roomLength={state.roomLength}
                  roomWidth={state.roomWidth}
                  speakerHeight={state.speakerHeight}
                  listenerPosture={state.listenerPosture}
                  zones={state.zones}
                  zoneResults={results?.zones}
                  activeZoneId={state.activeZoneId}
                  onZoneClick={setActiveZone}
                  getSubwoofer={(id) => subwoofers.find(s => s.id === id)}
                  onSpeakerPositionChange={updateSpeakerPosition}
                  onSubwooferPositionChange={updateSubwooferPosition}
                  onResetPlacements={resetZonePlacements}
                  onZoneBoundaryChange={updateZoneBoundary}
                />
              </div>
            </div>
          </section>

          {/* RIGHT: Results */}
          <section className="card">
            <div className="section-title">Results</div>

            {/* Totals */}
            <div className="totals-card">
              <div className="total-item">
                <span className="total-label">Total Speakers</span>
                <span className="total-value">{totals.speakers}</span>
              </div>
              <div className="total-item">
                <span className="total-label">Speaker Amp Power</span>
                <span className="total-value">{formatPower(totals.ampSelectedTap)}</span>
              </div>
              <div className="total-item">
                <span className="total-label">Max Tap Power</span>
                <span className="total-value">{formatPower(totals.ampMaxTap)}</span>
              </div>
            </div>

            {/* Subwoofer Totals - only show if there are subwoofers */}
            {totals.subwoofers > 0 && (
              <div className="totals-card" style={{ marginTop: "0.75rem", background: "linear-gradient(135deg, #10b981 0%, #059669 100%)" }}>
                <div className="total-item">
                  <span className="total-label">Total Subwoofers</span>
                  <span className="total-value">{totals.subwoofers}</span>
                </div>
                <div className="total-item">
                  <span className="total-label">Sub Amp Power</span>
                  <span className="total-value">{formatPower(totals.subwooferAmpPower)}</span>
                </div>
                <div className="total-item">
                  <span className="total-label">Combined Power</span>
                  <span className="total-value">{formatPower(totals.ampSelectedTap + totals.subwooferAmpPower)}</span>
                </div>
              </div>
            )}

            {/* Zone Results */}
            <div className="zone-results-list">
              {state.zones.map((zone) => {
                const zoneResults = results?.zones[zone.id];
                const speaker = getSpeaker(zone.speakerId);
                const zoneSubwoofer = zone.subwooferId && zone.subwooferId !== "none"
                  ? subwoofers.find(s => s.id === zone.subwooferId)
                  : undefined;

                if (!zoneResults) return null;

                return (
                  <ZoneResultsCard
                    key={zone.id}
                    zone={zone}
                    results={zoneResults}
                    units={state.units}
                    speakerName={speaker?.name}
                    subwoofer={zoneSubwoofer}
                  />
                );
              })}
            </div>
          </section>
        </div>

        <footer
          style={{
            marginTop: "4rem",
            paddingTop: "2.5rem",
            paddingBottom: "1.5rem",
            textAlign: "center",
            position: "relative",
          }}
        >
          <div style={{
            position: "absolute",
            top: 0,
            left: "50%",
            transform: "translateX(-50%)",
            width: "200px",
            height: "1px",
            background: "linear-gradient(90deg, transparent, var(--sonance-copper), transparent)",
          }} />
          <p style={{
            fontSize: "0.9375rem",
            color: "var(--sonance-copper)",
            fontStyle: "italic",
            fontWeight: 500,
            letterSpacing: "0.02em",
            margin: 0,
          }}>
            Life is Better with Music
          </p>
          <p style={{
            fontSize: "0.75rem",
            color: "var(--text-subtle)",
            marginTop: "0.75rem",
          }}>
            © {new Date().getFullYear()} Sonance Pro Series Layout Calculator
          </p>
        </footer>
      </div>

      {/* Auth Modal */}
      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
      />

      {/* Project List Modal */}
      <ProjectListModal
        isOpen={showProjectList}
        onClose={() => setShowProjectList(false)}
        onLoadProject={handleLoadProject}
        currentProjectId={currentProjectId}
      />

      {/* Save Dialog */}
      {showSaveDialog && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "rgba(0, 0, 0, 0.6)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
          }}
          onClick={() => setShowSaveDialog(false)}
        >
          <div
            style={{
              background: "var(--card-bg)",
              border: "1px solid var(--border)",
              borderRadius: "16px",
              padding: "2rem",
              width: "100%",
              maxWidth: "400px",
              boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.5)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: "0 0 0.5rem", fontSize: "1.25rem", fontWeight: 600 }}>
              Save Project
            </h3>
            <p style={{ margin: "0 0 1.5rem", color: "var(--text-muted)", fontSize: "0.9375rem" }}>
              Give your project a name to save it
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSaveProject(saveProjectName || "Untitled Project");
              }}
            >
              <div style={{ marginBottom: "1rem" }}>
                <label
                  htmlFor="projectName"
                  style={{ display: "block", marginBottom: "0.5rem", fontSize: "0.875rem", fontWeight: 500, color: "var(--text-secondary)" }}
                >
                  Project Name
                </label>
                <input
                  id="projectName"
                  type="text"
                  value={saveProjectName}
                  onChange={(e) => setSaveProjectName(e.target.value)}
                  placeholder="My Room Design"
                  autoFocus
                  style={{
                    width: "100%",
                    padding: "0.75rem 1rem",
                    border: "1px solid var(--border)",
                    borderRadius: "8px",
                    background: "rgba(0, 0, 0, 0.2)",
                    color: "var(--text-primary)",
                    fontSize: "1rem",
                  }}
                />
              </div>

              {saveError && (
                <div style={{
                  background: "rgba(239, 68, 68, 0.1)",
                  border: "1px solid rgba(239, 68, 68, 0.3)",
                  color: "#f87171",
                  padding: "0.75rem 1rem",
                  borderRadius: "8px",
                  fontSize: "0.875rem",
                  marginBottom: "1rem",
                }}>
                  {saveError}
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem" }}>
                <button
                  type="button"
                  onClick={() => setShowSaveDialog(false)}
                  style={{
                    padding: "0.625rem 1.25rem",
                    background: "rgba(0, 0, 0, 0.2)",
                    border: "1px solid var(--border)",
                    borderRadius: "8px",
                    color: "var(--text-secondary)",
                    fontSize: "0.875rem",
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  style={{
                    padding: "0.625rem 1.25rem",
                    background: "linear-gradient(135deg, var(--sonance-copper) 0%, var(--sonance-copper-dark) 100%)",
                    border: "none",
                    borderRadius: "8px",
                    color: "white",
                    fontSize: "0.875rem",
                    fontWeight: 500,
                    cursor: saving ? "not-allowed" : "pointer",
                    opacity: saving ? 0.7 : 1,
                  }}
                >
                  {saving ? "Saving..." : "Save Project"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}

export default function Page() {
  return (
    <AuthProvider>
      <ProjectProvider>
        <CalculatorContent />
      </ProjectProvider>
    </AuthProvider>
  );
}
