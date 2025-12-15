"use client";

import { useState, useRef, useEffect } from "react";
import { useAuth } from "@/app/context/AuthContext";
import styles from "./Auth.module.css";

interface UserMenuProps {
  onOpenProjectList: () => void;
}

export default function UserMenu({ onOpenProjectList }: UserMenuProps) {
  const { user, signOut } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  if (!user) return null;

  const userInitial = user.email?.[0]?.toUpperCase() ?? "U";
  const userEmail = user.email ?? "User";

  return (
    <div className={styles.userMenuContainer} ref={menuRef}>
      <button
        className={styles.userButton}
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-haspopup="true"
      >
        <div className={styles.avatar}>{userInitial}</div>
        <span className={styles.userEmail}>{userEmail}</span>
        <svg
          className={`${styles.chevron} ${isOpen ? styles.chevronOpen : ""}`}
          width="12"
          height="12"
          viewBox="0 0 12 12"
          fill="none"
        >
          <path
            d="M2.5 4.5L6 8L9.5 4.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {isOpen && (
        <div className={styles.dropdown}>
          <div className={styles.dropdownHeader}>
            <div className={styles.avatarLarge}>{userInitial}</div>
            <div className={styles.userInfo}>
              <span className={styles.userName}>{userEmail}</span>
              <span className={styles.userLabel}>Signed in</span>
            </div>
          </div>

          <div className={styles.dropdownDivider} />

          <button
            className={styles.dropdownItem}
            onClick={() => {
              setIsOpen(false);
              onOpenProjectList();
            }}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path
                d="M2 4.5C2 3.67157 2.67157 3 3.5 3H6.29289C6.55611 3 6.80836 3.10536 6.99289 3.29289L7.70711 4.00711C7.89164 4.19464 8.14389 4.3 8.40711 4.3H12.5C13.3284 4.3 14 4.97157 14 5.8V11.5C14 12.3284 13.3284 13 12.5 13H3.5C2.67157 13 2 12.3284 2 11.5V4.5Z"
                stroke="currentColor"
                strokeWidth="1.25"
              />
            </svg>
            My Projects
          </button>

          <div className={styles.dropdownDivider} />

          <button
            className={styles.dropdownItem}
            onClick={() => {
              setIsOpen(false);
              signOut();
            }}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path
                d="M10.5 10.5L13.5 8M13.5 8L10.5 5.5M13.5 8H6M8.5 10.5V11.5C8.5 12.3284 7.82843 13 7 13H4C3.17157 13 2.5 12.3284 2.5 11.5V4.5C2.5 3.67157 3.17157 3 4 3H7C7.82843 3 8.5 3.67157 8.5 4.5V5.5"
                stroke="currentColor"
                strokeWidth="1.25"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            Sign Out
          </button>
        </div>
      )}
    </div>
  );
}

