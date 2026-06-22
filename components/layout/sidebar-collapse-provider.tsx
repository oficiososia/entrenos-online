"use client";

import * as React from "react";

interface SidebarCollapseContextValue {
  collapsed: boolean;
  toggle: () => void;
}

const SidebarCollapseContext = React.createContext<SidebarCollapseContextValue>(
  {
    collapsed: false,
    toggle: () => {},
  },
);

/**
 * Reads the sidebar-collapsed preference from localStorage.
 * Returns `false` during SSR / when localStorage is unavailable.
 */
function readStoredCollapsed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem("app-sidebar-collapsed") === "true";
  } catch {
    return false;
  }
}

export function SidebarCollapseProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  // Lazy initializer: runs once on the client, safely skipped on SSR.
  const [collapsed, setCollapsed] = React.useState<boolean>(readStoredCollapsed);

  const toggle = React.useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("app-sidebar-collapsed", String(next));
      } catch {
        // ignore — localStorage unavailable (e.g. private browsing)
      }
      return next;
    });
  }, []);

  return (
    <SidebarCollapseContext.Provider value={{ collapsed, toggle }}>
      {children}
    </SidebarCollapseContext.Provider>
  );
}

export function useSidebarCollapse(): SidebarCollapseContextValue {
  return React.useContext(SidebarCollapseContext);
}
