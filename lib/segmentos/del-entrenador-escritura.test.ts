import { beforeEach, describe, expect, it, vi } from "vitest";

import { decodificarPolilinea } from "@/lib/actividades/traza";
import { filaDeLaTraza, trazaResumidaDeLaSerie } from "@/lib/actividades/traza-resumida";

import { baseDePrueba, type BaseDePrueba } from "./base-de-prueba";
import { camino, salidaPor } from "./salida-inventada";

let base: BaseDePrueba;
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => base.cliente }));

import { archivarSegmentoDelEntrenador, borrarSegmentoDelEntrenador, insertarSegmentoDelEntrenador, renombrarSegmentoDelEntrenador } from "./del-entrenador-escritura";

const COACH = "00000000-0000-0000-0000-000000000001";
const ANA = "00000000-0000-0000-0000-000000000021";

// Una salida de 6 km: 2 km llanos, una cuesta de 1,8 km al 6,5 % y llano.
const TRAZA = trazaResumidaDeLaSerie(
  salidaPor(camino([[0, 0], [6000, 0]]), { velocidad: () => 5, altitud: (m) => 900 + Math.max(0, Math.min(1800, m - 2000)) * 0.065 }),
)!;

const tablas = (type = "Ride"): Record<string, Array<Record<string, unknown>>> => ({
  actividad_trazas: [{ ...filaDeLaTraza(TRAZA, "i100", ANA) }],
  intervals_activities: [{ id: "i100", athlete_id: ANA, type, trainer: false }],
  segmentos: [],
});
const nuevo = (extra: Record<string, unknown> = {}) => ({ coachId: COACH, athleteId: ANA, actividadId: "i100", desdeM: 2000, hastaM: 3800, nombre: "Puerto", ...extra });

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("insertarSegmentoDelEntrenador", () => {
  it("corta la forma de la traza guardada y lo guarda A SU NOMBRE, sin decir de qué actividad salió", async () => {
    base = baseDePrueba(tablas());
    const r = await insertarSegmentoDelEntrenador(nuevo());
    expect(r.ok).toBe(true);
    const fila = base.tablas.segmentos[0];
    expect(fila).toMatchObject({ coach_id: COACH, nombre: "Puerto", deporte: "bici", tipo: "subida", origen: "actividad", origen_ref: null, tolerancia_m: 25 });
    // Ni rastro del atleta de cuya salida se cortó.
    expect(fila.athlete_id).toBeUndefined();
    expect(JSON.stringify(fila)).not.toContain(ANA);
    expect(JSON.stringify(fila)).not.toContain("i100");
    expect(Math.abs((fila.largo_m as number) - 1800)).toBeLessThan(30);
    expect(decodificarPolilinea(fila.puntos as string).length).toBeGreaterThanOrEqual(2);
    expect(fila.min_lat as number).toBeLessThanOrEqual(fila.max_lat as number);
  });

  it("una subida detectada nace como subida aunque sea suave", async () => {
    base = baseDePrueba(tablas());
    // Un trozo llano: por sus medidas sería «otro».
    await insertarSegmentoDelEntrenador(nuevo({ desdeM: 200, hastaM: 1500 }));
    await insertarSegmentoDelEntrenador(nuevo({ desdeM: 200, hastaM: 1500, subidaDetectada: true }));
    expect(base.tablas.segmentos.map((s) => [s.tipo, s.origen])).toEqual([
      ["otro", "actividad"],
      ["subida", "subida_detectada"],
    ]);
  });

  it("un trozo demasiado corto, una actividad de otro atleta o que no es de bici ni carrera: no se guarda y se dice por qué", async () => {
    base = baseDePrueba(tablas());
    expect(await insertarSegmentoDelEntrenador(nuevo({ desdeM: 2000, hastaM: 2100 }))).toEqual({ ok: false, motivo: "Demasiado corto: como poco 200 m." });
    expect(await insertarSegmentoDelEntrenador(nuevo({ athleteId: "otra" }))).toEqual({ ok: false, motivo: "Esa actividad no tiene un recorrido del que sacar un segmento." });
    base = baseDePrueba(tablas("Swim"));
    expect((await insertarSegmentoDelEntrenador(nuevo())).ok).toBe(false);
    expect(base.tablas.segmentos).toEqual([]);
  });

  it("el tope de la base y una cuenta que no puede, dichos al entrenador", async () => {
    base = baseDePrueba(tablas(), { errores: { segmentos: { code: "P0001", message: "Como mucho 300 segmentos" } } });
    expect(await insertarSegmentoDelEntrenador(nuevo())).toEqual({ ok: false, motivo: "Como mucho 300 segmentos. Borra uno para guardar otro." });
    base = baseDePrueba(tablas(), { errores: { segmentos: { code: "42501", message: "row-level security" } } });
    expect(await insertarSegmentoDelEntrenador(nuevo())).toEqual({ ok: false, motivo: "Tu cuenta no puede guardar segmentos." });
  });
});

describe("renombrar, archivar y borrar", () => {
  const suyos = () => ({
    segmentos: [
      { id: "c1", coach_id: COACH, athlete_id: null, nombre: "Puerto", archivado_at: null, buscado_at: "2026-10-12T09:00:00Z" },
      { id: "a1", coach_id: null, athlete_id: ANA, nombre: "El de Ana", archivado_at: null, buscado_at: null },
    ],
  });

  it("solo toca los SUYOS: el de un atleta (o el de otro entrenador) «ya no está»", async () => {
    base = baseDePrueba(suyos());
    expect(await renombrarSegmentoDelEntrenador(COACH, "c1", "Puerto nuevo")).toEqual({ ok: true, datos: undefined });
    expect(await renombrarSegmentoDelEntrenador(COACH, "a1", "Mío")).toEqual({ ok: false, motivo: "Ese segmento ya no está." });
    expect(await renombrarSegmentoDelEntrenador("otro", "c1", "Suyo")).toEqual({ ok: false, motivo: "Ese segmento ya no está." });
    expect(await borrarSegmentoDelEntrenador(COACH, "a1")).toEqual({ ok: false, motivo: "Ese segmento ya no está." });
    expect(base.tablas.segmentos.map((s) => s.nombre)).toEqual(["Puerto nuevo", "El de Ana"]);
  });

  it("archivar pone la fecha; recuperar la quita y deja la búsqueda a medias", async () => {
    base = baseDePrueba(suyos());
    await archivarSegmentoDelEntrenador(COACH, "c1", true, new Date("2026-11-19T10:00:00Z"));
    expect(base.tablas.segmentos[0]).toMatchObject({ archivado_at: "2026-11-19T10:00:00.000Z", buscado_at: "2026-10-12T09:00:00Z" });
    await archivarSegmentoDelEntrenador(COACH, "c1", false);
    expect(base.tablas.segmentos[0]).toMatchObject({ archivado_at: null, buscado_at: null });
  });

  it("borrar quita el suyo", async () => {
    base = baseDePrueba(suyos());
    expect(await borrarSegmentoDelEntrenador(COACH, "c1")).toEqual({ ok: true, datos: undefined });
    expect(base.tablas.segmentos.map((s) => s.id)).toEqual(["a1"]);
  });
});
