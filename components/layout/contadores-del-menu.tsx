"use client";

/**
 * Los CONTADORES del lateral: un número junto a una entrada (hoy, los
 * expedientes de «Competiciones» que esperan al entrenador, D10 de
 * MOTOR-UNICO.md). Los lee `app/(app)/layout.tsx` en el servidor, los reparte
 * `app-shell.tsx` con este contexto y los pinta `sidebar-nav.tsx` por `href`.
 */
import * as React from "react";

export type ContadoresDelMenu = Readonly<Record<string, number>>;

const Contexto = React.createContext<ContadoresDelMenu>({});

export function ProveedorDeContadores({ contadores, children }: { contadores: ContadoresDelMenu; children: React.ReactNode }) {
  return <Contexto.Provider value={contadores}>{children}</Contexto.Provider>;
}

export function useContador(href: string): number {
  return React.useContext(Contexto)[href] ?? 0;
}
