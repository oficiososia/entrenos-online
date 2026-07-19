// @vitest-environment jsdom

/**
 * Tests de PlanningChatEmptyState (Hallazgo #6, Review 2.0 — starters
 * conscientes del estado temporal del plan).
 *
 * El caso roto: en un plan TERMINADO (2 feb–12 abr 2026, hoy julio) el empty
 * state ofrecía "¿Cómo va la semana de X?" — pregunta condenada a fallar.
 * Ahora cada estado ('active' | 'finished' | 'not_started') ofrece starters
 * que SÍ pueden responderse.
 *
 * Sin mocks: el componente es presentacional puro (lucide-react renderiza SVGs
 * inline sin portales, OK en jsdom).
 */

import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

import { PlanningChatEmptyState } from "./planning-chat-empty-state";

describe("PlanningChatEmptyState — starters por estado del plan", () => {
  it("sin planStatus (default 'active') → starters operativos de siempre", () => {
    render(
      <PlanningChatEmptyState athleteFirstName="Ana" onPick={() => {}} />,
    );
    expect(screen.getByText("¿Qué quieres planificar hoy?")).toBeTruthy();
    expect(screen.getByText("¿Cómo va la semana de Ana?")).toBeTruthy();
    expect(
      screen.getByText(
        "Genera la semana de Ana de esta semana (microciclo activo) cumpliendo el target de horas",
      ),
    ).toBeTruthy();
  });

  it("'active' con weekRangeLabel → el starter de generación cita el rango real", () => {
    render(
      <PlanningChatEmptyState
        athleteFirstName="Ana"
        weekRangeLabel="21 jul al 27 jul"
        planStatus="active"
        onPick={() => {}}
      />,
    );
    expect(
      screen.getByText(
        "Genera la semana de Ana del 21 jul al 27 jul del microciclo activo cumpliendo el target de horas",
      ),
    ).toBeTruthy();
  });

  it("'finished' → starters retrospectivos, SIN '¿Cómo va la semana?'", () => {
    render(
      <PlanningChatEmptyState
        athleteFirstName="Ana"
        planStatus="finished"
        planEndLabel="12 abr 2026"
        onPick={() => {}}
      />,
    );
    expect(screen.getByText("Este plan ya terminó")).toBeTruthy();
    // El subtítulo dice CUÁNDO terminó.
    expect(screen.getByText(/Terminó el 12 abr 2026/)).toBeTruthy();
    expect(
      screen.getByText("Resume cómo fue el plan completo de Ana"),
    ).toBeTruthy();
    expect(
      screen.getByText("Compara lo planificado vs lo completado por Ana"),
    ).toBeTruthy();
    expect(
      screen.getByText("¿Qué mejorarías para el próximo bloque de Ana?"),
    ).toBeTruthy();
    expect(
      screen.getByText("Resume la última semana del plan de Ana"),
    ).toBeTruthy();
    // La pregunta condenada a fallar YA NO se ofrece.
    expect(screen.queryByText("¿Cómo va la semana de Ana?")).toBeNull();
    expect(screen.queryByText(/Genera la semana de Ana/)).toBeNull();
  });

  it("'not_started' → starters de arranque con la fecha de inicio", () => {
    render(
      <PlanningChatEmptyState
        athleteFirstName="Ana"
        planStatus="not_started"
        planStartLabel="2 feb 2026"
        onPick={() => {}}
      />,
    );
    expect(screen.getByText("Este plan aún no ha empezado")).toBeTruthy();
    expect(
      screen.getByText("Repasa la primera semana del plan de Ana"),
    ).toBeTruthy();
    expect(
      screen.getByText("¿Está todo listo para empezar el 2 feb 2026?"),
    ).toBeTruthy();
    expect(screen.queryByText("¿Cómo va la semana de Ana?")).toBeNull();
  });

  it("'not_started' sin planStartLabel → fallback sin fecha inventada", () => {
    render(
      <PlanningChatEmptyState
        athleteFirstName="Ana"
        planStatus="not_started"
        onPick={() => {}}
      />,
    );
    expect(
      screen.getByText("¿Está todo listo para empezar el plan?"),
    ).toBeTruthy();
  });

  it("clic en un starter → onPick recibe el texto EXACTO del prompt", () => {
    const onPick = vi.fn();
    render(
      <PlanningChatEmptyState
        athleteFirstName="Ana"
        planStatus="finished"
        onPick={onPick}
      />,
    );
    fireEvent.click(
      screen.getByText("Resume cómo fue el plan completo de Ana"),
    );
    expect(onPick).toHaveBeenCalledWith(
      "Resume cómo fue el plan completo de Ana",
    );
  });
});
