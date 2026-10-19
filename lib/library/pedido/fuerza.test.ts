/**
 * La fuerza de «Pide un entreno» sale del CÓDIGO: lo que dice `fuerza.ts` es lo
 * que dicen `buildStrengthSessionPlan` y `strengthStepForWeek` (ni una dosis
 * escrita aquí), y las plantillas, `buildComplementarySession`.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("./buscar-queries", () => ({ buscarPedido: vi.fn(), objetivoDelPedido: () => "x", NIVEL_DE_REFERENCIA: 10 }));

import { strengthStepForWeek } from "@/lib/periodization/strength-volume";
import { buildComplementarySession } from "@/lib/strength/plantillas-complementarias";
import { buildStrengthSessionPlan, formatStrengthItem } from "@/lib/strength/session-plan";
import { BLOQUE_DE_FUERZA_POR_DEFECTO, propuestaDeFuerza } from "./fuerza";
import { leerPedido } from "./leer-pedido";
import { buscar, proponer, proponerFuerza } from "./pedir";
import { semanaQueContiene } from "./fuerza-del-hueco-queries";

const SESION = { plantilla: null } as const;

describe("propuestaDeFuerza: la sesión de la fase y el peldaño de la semana", () => {
  it("es la del motor: mismo plan, mismas líneas", () => {
    const p = propuestaDeFuerza(SESION, { fase: "mxs", semana: 3, descarga: false });
    const plan = buildStrengthSessionPlan("mxs", { stepIndex: 2, rotationWeek: 2, sessionIndexInWeek: 0 });
    expect(p.tipo).toBe("sesion");
    expect(p.titulo).toBe(plan.title);
    expect(p.descripcion).toBe(plan.description);
    expect(p.lineas).toEqual(plan.items.map(formatStrengthItem));
    expect(p.titulo).toContain("~75% 1RM");
    expect(p.etiqueta).toContain("peldaño 3");
  });

  it("la semana de descarga vuelve al primer peldaño (regla del 19-oct), salvo en mantenimiento", () => {
    expect(strengthStepForWeek(3, { deload: true })).toBe(0);
    const d = propuestaDeFuerza(SESION, { fase: "mxs", semana: 4, descarga: true });
    expect(d.titulo).toBe(buildStrengthSessionPlan("mxs", { stepIndex: 0, rotationWeek: 3 }).title);
    expect(d.titulo).toContain("~65% 1RM");
    expect(d.etiqueta).toContain("(descarga)");
    // Mantenimiento: la descarga conserva el peldaño de su posición.
    const m = propuestaDeFuerza(SESION, { fase: "mantenimiento", semana: 4, descarga: true });
    expect(m.titulo).toBe(buildStrengthSessionPlan("mantenimiento", { stepIndex: 3, rotationWeek: 3 }).title);
  });

  it("la carga queda en %1RM: no se inventan kilos", () => {
    for (let semana = 1; semana <= 4; semana++) {
      const p = propuestaDeFuerza(SESION, { fase: "mxs", semana, descarga: false });
      expect(p.titulo).toMatch(/% 1RM/);
      expect(p.lineas.join(" ")).not.toMatch(/\bkg\b/i);
    }
  });

  it("sin bloque, lo más conservador del motor", () => {
    const p = propuestaDeFuerza(SESION, null);
    expect(p.sinBloque).toBe(true);
    expect(p.titulo).toBe(propuestaDeFuerza(SESION, BLOQUE_DE_FUERZA_POR_DEFECTO).titulo);
    expect(propuestaDeFuerza(SESION, { fase: "aa", semana: 1, descarga: false }).sinBloque).toBe(false);
  });

  it("las plantillas, por su nombre y tal cual, sin depender del bloque", () => {
    for (const k of ["core", "autocargas", "potencia", "gomas_hombro"] as const) {
      const p = propuestaDeFuerza({ plantilla: k }, { fase: "mxs", semana: 3, descarga: false });
      const t = buildComplementarySession(k);
      expect(p).toMatchObject({ tipo: "plantilla", titulo: t.title, descripcion: t.description, duracionS: t.durationS });
      expect(p.lineas).toEqual(t.items.map(formatStrengthItem));
      expect(p).toEqual({ ...propuestaDeFuerza({ plantilla: k }, null), sinBloque: false });
    }
  });
});

describe("proponerFuerza / buscar / proponer (pedir.ts)", () => {
  it("«gimnasio» da la sesión del código; un pedido de bici, no", () => {
    const r = proponerFuerza({ texto: "gimnasio", fuerza: { fase: "conversion", semana: 2, descarga: false } });
    expect(r.ok && r.data.tipo).toBe("sesion");
    const mal = proponerFuerza({ texto: "2h bici Z4" });
    expect(mal.ok).toBe(false);
  });

  it("buscar no toca la biblioteca y proponer no llama a la IA con fuerza", async () => {
    const supabase = {} as never;
    const b = await buscar(supabase, { texto: "gimnasio" });
    expect(b).toMatchObject({ ok: true, data: { encontrados: [] } });
    const proponerIA = vi.fn();
    const p = await proponer(supabase, { texto: "fuerza" }, { proponer: proponerIA });
    expect(p.ok).toBe(false);
    expect(proponerIA).not.toHaveBeenCalled();
  });
});

describe("semanaQueContiene", () => {
  const semanas = [{ week_start: "2026-10-05" }, { week_start: "2026-10-12" }, { week_start: "2026-10-19" }];
  it("la semana cuyos siete días incluyen la fecha", () => {
    expect(semanaQueContiene(semanas, "2026-10-14")?.week_start).toBe("2026-10-12");
    expect(semanaQueContiene(semanas, "2026-10-19")?.week_start).toBe("2026-10-19");
    expect(semanaQueContiene(semanas, "2026-10-25")?.week_start).toBe("2026-10-19");
  });
  it("fuera del plan, nada", () => {
    expect(semanaQueContiene(semanas, "2026-10-26")).toBeNull();
    expect(semanaQueContiene(semanas, "2026-10-01")).toBeNull();
    expect(semanaQueContiene(semanas, "mal")).toBeNull();
  });
});

describe("el lector entiende la fuerza", () => {
  it("«gimnasio» y compañía: fuerza, sin disciplina ni zona ni nada que preguntar ni sin leer", () => {
    for (const t of ["gimnasio", "Gym", "sesión de pesas", "fuerza", "entreno de fuerza", "gimnasio 1h"]) {
      const p = leerPedido(t);
      expect(p.fuerza, t).toEqual({ plantilla: null });
      expect(p).toMatchObject({ disciplina: null, zona: null, falta: [], sinLeer: "" });
    }
  });

  it("gana al deporte que trae quien monta el pedido (el pop-up)", () => {
    expect(leerPedido("gimnasio", { disciplina: "ciclismo", zona: "Z2" })).toMatchObject({ fuerza: { plantilla: null }, disciplina: null, zona: null, falta: [] });
  });

  it("las plantillas por su nombre", () => {
    expect(leerPedido("core").fuerza).toEqual({ plantilla: "core" });
    expect(leerPedido("circuito de core").fuerza).toEqual({ plantilla: "core" });
    expect(leerPedido("autocargas").fuerza).toEqual({ plantilla: "autocargas" });
    expect(leerPedido("gimnasio potencia").fuerza).toEqual({ plantilla: "potencia" });
    expect(leerPedido("gomas hombro").fuerza).toEqual({ plantilla: "gomas_hombro" });
    expect(leerPedido("gimnasio core").sinLeer).toBe("");
  });

  it("no pisa a los deportes: «fuerza en bici» y «bici potencia» siguen siendo de bici", () => {
    expect(leerPedido("2h bici fuerza Z3").fuerza).toBeNull();
    expect(leerPedido("1h bici potencia Z4").fuerza).toBeNull();
    expect(leerPedido("natación 2000 m Z2 gomas").fuerza).toBeNull();
    expect(leerPedido("2 h bici series Z4").fuerza).toBeNull();
  });
});
