import { describe, expect, it } from "vitest";

import {
  PHASE_TOKENS,
  ZONE_ROW_TINT,
  ZONE_SESSION_TINT,
  isZoneCode,
  phaseBorderFromHex,
  phaseSurfaceFromHex,
  phaseTokenFromCode,
  zoneCodeFromString,
} from "./zone-tokens";

const ZONE_CODES = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"] as const;

describe("tokens de zona", () => {
  it("cubre las 8 zonas en los dos mapas", () => {
    for (const z of ZONE_CODES) {
      expect(ZONE_ROW_TINT[z]).toContain(`zone-${z.toLowerCase()}`);
      expect(ZONE_SESSION_TINT[z]).toContain(`zone-${z.toLowerCase()}`);
    }
  });

  it("el chip de sesión deja el texto en foreground (contraste garantizado)", () => {
    for (const z of ZONE_CODES) {
      expect(ZONE_SESSION_TINT[z]).toContain("text-foreground");
    }
  });

  it("cada zona tiene un tinte DISTINTO — el bug era agrupar Z3/Z4 en una banda", () => {
    const tints = new Set(ZONE_CODES.map((z) => ZONE_SESSION_TINT[z]));
    expect(tints.size).toBe(ZONE_CODES.length);
  });

  it("normaliza el código de zona que traen bloques y asignaciones", () => {
    expect(zoneCodeFromString("Z4")).toBe("Z4");
    expect(zoneCodeFromString("z4")).toBe("Z4");
    expect(zoneCodeFromString("4")).toBe("Z4");
    expect(zoneCodeFromString("")).toBeNull();
    expect(zoneCodeFromString(null)).toBeNull();
    expect(zoneCodeFromString(undefined)).toBeNull();
    // Fuera de rango: no hay Z9 en el modelo.
    expect(zoneCodeFromString("Z9")).toBeNull();
  });

  it("isZoneCode discrimina los códigos que llegan de BD como string", () => {
    expect(isZoneCode("Z1")).toBe(true);
    expect(isZoneCode("Z9")).toBe(false);
    expect(isZoneCode("toString")).toBe(false);
  });
});

describe("tokens de fase", () => {
  it("resuelve TODOS los training_phases.code sembrados en BD", () => {
    // Este era el fallo: el mapa anterior se indexaba por la etiqueta en
    // castellano y solo acertaba con `base` y `transicion`; el resto de fases
    // salían sin color en la Foto.
    const byCode: Record<string, string> = {
      base: "phase-base",
      especifico: "phase-build",
      pico: "phase-peak",
      descarga: "phase-taper",
      mantenimiento: "phase-maintenance",
      transicion: "phase-transition",
    };
    for (const [code, token] of Object.entries(byCode)) {
      expect(phaseTokenFromCode(code).tint).toContain(token);
      expect(phaseTokenFromCode(code).accentBorder).toContain(token);
    }
  });

  it("sin código cae a base, igual que el motor", () => {
    expect(phaseTokenFromCode(null).tint).toBe(PHASE_TOKENS.base.tint);
    expect(phaseTokenFromCode(undefined).tint).toBe(PHASE_TOKENS.base.tint);
  });

  it("cada fase tiene un color propio (no se repiten)", () => {
    const dots = new Set(Object.values(PHASE_TOKENS).map((p) => p.dot));
    expect(dots.size).toBe(Object.keys(PHASE_TOKENS).length);
  });

  it("el tinte de fase lleva el texto en la TINTA de su fase (-ink, AA), nunca en el relleno", () => {
    for (const [fase, token] of Object.entries(PHASE_TOKENS)) {
      expect(token.tint).toContain(`text-phase-${fase}-ink`);
      expect(token.tint).not.toMatch(new RegExp(`text-phase-${fase}(\\s|$)`));
    }
  });
});

describe("color-mix a partir del color_hex de BD", () => {
  it("produce un color-mix válido en vez de concatenar alpha al hex", () => {
    expect(phaseSurfaceFromHex("#94A3B8")).toBe(
      "color-mix(in oklab, #94A3B8 12%, transparent)",
    );
    expect(phaseBorderFromHex("#94A3B8")).toBe(
      "color-mix(in oklab, #94A3B8 35%, transparent)",
    );
  });

  it("acepta notaciones que `${hex}1a` rompía en silencio", () => {
    expect(phaseSurfaceFromHex("oklch(0.7 0.1 286)")).toBe(
      "color-mix(in oklab, oklch(0.7 0.1 286) 12%, transparent)",
    );
  });
});
