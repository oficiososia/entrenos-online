/**
 * LA PREVISIÓN del PMC del análisis (`leerPrevisionDelPmc`): la misma carga
 * que la Foto y el mapa, el ancla con su compuerta, y los fallos DICHOS.
 *
 * Antes la página hacía `leerFormaDelPlan(...).then(forma => getAthletePmcForecast(..., {
 * cargaPorDia: forma.estado === "ok" ? … : null }))`: si el plan no se podía
 * leer, la previsión CAMBIABA EN SILENCIO a otra carga (lo puesto), y sin carga
 * real proyectaba desde un CTL 0.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const forma = vi.hoisted(() => ({ respuesta: null as unknown, llamadas: 0 }));
vi.mock("./forma-del-plan-queries", () => ({
  leerFormaDelPlan: vi.fn(async () => {
    forma.llamadas += 1;
    return forma.respuesta;
  }),
}));

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { formaPrevista, type PmcPoint } from "@/lib/actividades/metrics";
import { leerPrevisionDelPmc } from "./prevision-del-pmc-queries";
import { shiftIso, todayIso } from "./utils";

// `HOY` se fija por test (los 7 días de la semana, a las 00:30 LOCAL: ahí el día
// local y el UTC difieren en España, que es donde se rompió).
let HOY = todayIso();
const sb = { from: () => null } as unknown as SupabaseClient<Database>;

function pmc(): { global: PmcPoint[]; porDisciplina: Record<1 | 2 | 3, PmcPoint[]> } {
  const global: PmcPoint[] = Array.from({ length: 60 }, (_, i) => ({
    date: shiftIso(HOY, i - 59),
    tss: 50,
    ctl: 30,
    atl: 40,
    tsb: -10,
  }));
  return { global, porDisciplina: { 1: [], 2: [], 3: [] } };
}
const anclaDeHoy = () => ({ fecha: HOY, ctl: 30, atl: 40 });
const opts = (p: ReturnType<typeof pmc> | null) => ({ pmc: p, hoy: HOY, diasReales: 30, diasPrevistos: 20 });

beforeEach(() => {
  forma.llamadas = 0;
  HOY = todayIso();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("leerPrevisionDelPmc", () => {
  it("la carga real no se pudo leer: `error` y ni se lee el plan", async () => {
    const r = await leerPrevisionDelPmc(sb, "a1", opts(null));
    expect(r.estado).toBe("error");
    expect(forma.llamadas).toBe(0);
  });

  it("el plan no se pudo leer: `error` DICHO, no otra carga en silencio", async () => {
    forma.respuesta = { estado: "error", mensaje: "57014 statement timeout" };
    const r = await leerPrevisionDelPmc(sb, "a1", opts(pmc()));
    expect(r).toMatchObject({ estado: "error", mensaje: "57014 statement timeout", forecast: [] });
    expect(r.historical).toHaveLength(30);
  });

  it("sin ancla (la compuerta dijo que no): `sin_ancla`, sin previsión", async () => {
    forma.respuesta = { estado: "sin_plan", ancla: null, formaDeHoy: { estado: "desconocido", razon: "respaldo_insuficiente" }, avisos: [] };
    const r = await leerPrevisionDelPmc(sb, "a1", opts(pmc()));
    expect(r.estado).toBe("sin_ancla");
    expect(r.forecast).toEqual([]);
  });

  // 2026-10-19 es lunes: 7 días consecutivos = los 7 días de la semana.
  it.each(Array.from({ length: 7 }, (_, i) => shiftIso("2026-10-19", i)))(
    "dentro del mapa, la carga del mapa; después de su último domingo, lo puesto en cualquier plan (hoy = %s, 00:30 local)",
    async (dia) => {
    const [y, m, d] = dia.split("-").map(Number);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(y, m - 1, d, 0, 30));
    HOY = todayIso();
    expect(HOY).toBe(dia);
    const finDelPlan = shiftIso(HOY, 5);
    const domingo = (() => {
      const d = new Date(`${finDelPlan}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + ((7 - d.getUTCDay()) % 7));
      return d.toISOString().slice(0, 10);
    })();
    const delMapa = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [shiftIso(HOY, i + 1), 70]));
    const despues = shiftIso(domingo, 2);
    forma.respuesta = {
      estado: "ok",
      planId: "p1",
      ancla: anclaDeHoy(),
      formaDeHoy: { estado: "ok", ancla: anclaDeHoy() },
      avisos: ["No se pudieron leer las carreras del atleta (x)."],
      // Lo puesto fuera del mapa: un día después de su último domingo.
      puestoPorDia: { [despues]: 120, [shiftIso(HOY, 1)]: 999 },
      mapa: { fin: finDelPlan, carga_forma: delMapa, semanas: [], dias: [] },
    };
    const r = await leerPrevisionDelPmc(sb, "a1", opts(pmc()));
    expect(r.estado).toBe("ok");
    expect(r.avisos).toEqual(["No se pudieron leer las carreras del atleta (x)."]);
    const tss = new Map(r.forecast.map((p) => [p.date, p.tss] as const));
    // Dentro del mapa manda el mapa (lo puesto ya está en él), no lo puesto suelto.
    expect(tss.get(shiftIso(HOY, 1))).toBe(70);
    // Después del último domingo del mapa: lo puesto.
    expect(tss.get(despues)).toBe(120);
    expect(tss.get(shiftIso(domingo, 1))).toBe(0);
    // Y la curva es `formaPrevista` desde el ancla con esa carga.
    const carga = new Map([...tss].filter(([, v]) => v > 0));
    const ultimo = formaPrevista(anclaDeHoy(), carga, shiftIso(HOY, 1), shiftIso(HOY, 20)).at(-1)!;
    expect(r.forecast.at(-1)!.ctl).toBe(Math.round(ultimo.ctl * 10) / 10);
    },
  );
});
