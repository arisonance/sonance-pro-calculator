"use client";

import { useState, useEffect, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import type { CalculatorProject } from "@/lib/supabase/types";
import styles from "./ProjectList.module.css";

interface ProjectListModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoadProject: (project: CalculatorProject) => void;
  currentProjectId?: string | null;
}

export default function ProjectListModal({
  isOpen,
  onClose,
  onLoadProject,
  currentProjectId,
}: ProjectListModalProps) {
  const [projects, setProjects] = useState<CalculatorProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const supabase = createClient();

  const loadProjects = useCallback(async () => {
    setLoading(true);
    setError(null);

    const { data, error: fetchError } = await supabase
      .from("calculator_projects")
      .select("*")
      .order("updated_at", { ascending: false });

    if (fetchError) {
      setError(fetchError.message);
    } else {
      setProjects(data as CalculatorProject[]);
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    if (isOpen) {
      loadProjects();
    }
  }, [isOpen, loadProjects]);

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("Are you sure you want to delete this project?")) return;

    setDeletingId(id);
    const { error: deleteError } = await supabase
      .from("calculator_projects")
      .delete()
      .eq("id", id);

    if (deleteError) {
      setError(deleteError.message);
    } else {
      setProjects((prev) => prev.filter((p) => p.id !== id));
    }
    setDeletingId(null);
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  };

  if (!isOpen) return null;

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <button className={styles.closeButton} onClick={onClose}>
          ×
        </button>

        <div className={styles.header}>
          <h2>My Projects</h2>
          <p>Select a project to load or continue editing</p>
        </div>

        <div className={styles.content}>
          {loading ? (
            <div className={styles.loading}>
              <div className={styles.spinner} />
              <span>Loading projects...</span>
            </div>
          ) : error ? (
            <div className={styles.error}>
              <span>Error loading projects: {error}</span>
              <button onClick={loadProjects} className={styles.retryButton}>
                Try Again
              </button>
            </div>
          ) : projects.length === 0 ? (
            <div className={styles.empty}>
              <svg width="48" height="48" viewBox="0 0 48 48" fill="none">
                <path
                  d="M6 14C6 11.7909 7.79086 10 10 10H18.3431C19.404 10 20.4214 10.4214 21.1716 11.1716L23.8284 13.8284C24.5786 14.5786 25.596 15 26.6569 15H38C40.2091 15 42 16.7909 42 19V34C42 36.2091 40.2091 38 38 38H10C7.79086 38 6 36.2091 6 34V14Z"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <p>No saved projects yet</p>
              <span>Save your current project to see it here</span>
            </div>
          ) : (
            <div className={styles.projectList}>
              {projects.map((project) => (
                <button
                  key={project.id}
                  className={`${styles.projectCard} ${
                    project.id === currentProjectId ? styles.current : ""
                  }`}
                  onClick={() => {
                    onLoadProject(project);
                    onClose();
                  }}
                >
                  <div className={styles.projectInfo}>
                    <span className={styles.projectName}>{project.name}</span>
                    <span className={styles.projectMeta}>
                      {project.state.zones?.length ?? 0} zone
                      {(project.state.zones?.length ?? 0) !== 1 ? "s" : ""} •
                      Updated {formatDate(project.updated_at)}
                    </span>
                  </div>
                  <div className={styles.projectActions}>
                    {project.id === currentProjectId && (
                      <span className={styles.currentBadge}>Current</span>
                    )}
                    <button
                      className={styles.deleteButton}
                      onClick={(e) => handleDelete(project.id, e)}
                      disabled={deletingId === project.id}
                      title="Delete project"
                    >
                      {deletingId === project.id ? (
                        <div className={styles.spinnerSmall} />
                      ) : (
                        <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                          <path
                            d="M5.5 2V3H2.5V4H3V13C3 13.5523 3.44772 14 4 14H12C12.5523 14 13 13.5523 13 13V4H13.5V3H10.5V2H5.5ZM4 4H12V13H4V4ZM6 6V11H7V6H6ZM9 6V11H10V6H9Z"
                            fill="currentColor"
                          />
                        </svg>
                      )}
                    </button>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

