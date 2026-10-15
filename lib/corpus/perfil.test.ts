import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { BdFalsa } from "@/lib/importacion-tp/bd-falsa";
import { asegurarPerfil, fotoAnonima, olvidarPerfilSiVacio, perfilDelAtleta, perfilEntoncesSeguro } from "./perfil";

// Ids y nombres INVENTADOS.
const COACH = "coach-1";
const ATLETA = "atleta-1";

const base = () =>
  new BdFalsa({
    athletes: [{ id: ATLETA, coach_id: COACH, first_name: "Ana", last_name: "Muestra", email: null }],
    corpus_perfiles: [],
    corpus_identidad: [],
  });

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("asegurarPerfil — un seudónimo por atleta, reutilizado", () => {
  it("si no lo tiene, crea el perfil del entrenador y su identidad; la segunda vez, el mismo", async () => {
    const bd = base();
    const a = await asegurarPerfil(bd.cliente(), COACH, ATLETA);
    expect(a).toMatchObject({ ok: true, creado: true });
    const b = await asegurarPerfil(bd.cliente(), COACH, ATLETA);
    expect(b).toMatchObject({ ok: true, creado: false });
    if (a.ok && b.ok) expect(b.perfilId).toBe(a.perfilId);
    expect(bd.filas("corpus_perfiles")).toEqual([expect.objectContaining({ coach_id: COACH })]);
    expect(bd.filas("corpus_identidad")).toEqual([expect.objectContaining({ athlete_id: ATLETA })]);
    // El seudónimo no es el id del atleta.
    if (a.ok) expect(a.perfilId).not.toBe(ATLETA);
  });

  it("otra pestaña lo crea a la vez (23505): usa el suyo y borra el perfil recién creado (no queda un perfil huérfano)", async () => {
    const bd = base();
    const real = bd.cliente();
    let inserts = 0;
    const cliente = {
      from: (tabla: string) => {
        const q = real.from(tabla as never) as unknown as Record<string, (...a: unknown[]) => unknown>;
        if (tabla !== "corpus_identidad") return q;
        return new Proxy(q, {
          get: (obj, prop) =>
            prop === "insert"
              ? (v: unknown) => {
                  if (++inserts === 1) {
                    bd.tablas.corpus_perfiles.push({ id: "p-de-la-otra", coach_id: COACH });
                    bd.tablas.corpus_identidad.push({ perfil_id: "p-de-la-otra", athlete_id: ATLETA });
                  }
                  return (obj.insert as (v: unknown) => unknown)(v);
                }
              : obj[prop as string],
        });
      },
    } as unknown as SupabaseClient<Database>;
    const r = await asegurarPerfil(cliente, COACH, ATLETA);
    expect(r).toEqual({ ok: true, perfilId: "p-de-la-otra", creado: false });
    expect(bd.filas("corpus_perfiles").map((p) => p.id)).toEqual(["p-de-la-otra"]);
  });

  it("si el atleta ya tiene seudónimo de OTRO entrenador (23505 y no lo ve), lo dice y no deja nada", async () => {
    const bd = base();
    bd.fallar("corpus_identidad", "insert", { code: "23505", message: 'duplicate key value violates unique constraint "corpus_identidad_un_perfil_por_atleta"' });
    const r = await asegurarPerfil(bd.cliente(), COACH, ATLETA);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/corpus de otro entrenador/);
    expect(bd.filas("corpus_perfiles")).toHaveLength(0);
  });

  it("cualquier otro fallo: error normal y anotado, y sin perfil huérfano", async () => {
    const bd = base();
    bd.fallar("corpus_identidad", "insert", { code: "42501", message: "new row violates row-level security policy" });
    const r = await asegurarPerfil(bd.cliente(), COACH, ATLETA);
    expect(r.ok).toBe(false);
    expect(console.error).toHaveBeenCalled();
    expect(bd.filas("corpus_perfiles")).toHaveLength(0);
  });

  it("sin las tablas del corpus: error (no «no tiene seudónimo»)", async () => {
    const bd = base();
    bd.ausentes.add("corpus_identidad");
    expect((await perfilDelAtleta(bd.cliente(), ATLETA)).ok).toBe(false);
    expect((await asegurarPerfil(bd.cliente(), COACH, ATLETA)).ok).toBe(false);
  });
});

describe("olvidarPerfilSiVacio — el olvido", () => {
  it("con sesiones o temporadas no olvida nada", async () => {
    const bd = base();
    const p = await asegurarPerfil(bd.cliente(), COACH, ATLETA);
    if (!p.ok) throw new Error(p.error);
    bd.tablas.corpus_temporadas = [{ id: "t1", perfil_id: p.perfilId, desde: "2025-07-01", hasta: "2026-06-30" }];
    expect(await olvidarPerfilSiVacio(bd.cliente(), p.perfilId)).toEqual({ ok: true, olvidado: false });
    expect(bd.filas("corpus_identidad")).toHaveLength(1);
  });

  it("vacío: borra la identidad y el trigger se lleva el perfil", async () => {
    const bd = base();
    const p = await asegurarPerfil(bd.cliente(), COACH, ATLETA);
    if (!p.ok) throw new Error(p.error);
    expect(await olvidarPerfilSiVacio(bd.cliente(), p.perfilId)).toEqual({ ok: true, olvidado: true });
    expect(bd.filas("corpus_identidad")).toHaveLength(0);
    expect(bd.filas("corpus_perfiles")).toHaveLength(0);
  });

  it("si no puede contar, no borra y lo dice", async () => {
    const bd = base();
    const p = await asegurarPerfil(bd.cliente(), COACH, ATLETA);
    if (!p.ok) throw new Error(p.error);
    bd.fallar("corpus_sesiones", "select", { code: "XX000", message: "boom" });
    expect((await olvidarPerfilSiVacio(bd.cliente(), p.perfilId)).ok).toBe(false);
    expect(bd.filas("corpus_identidad")).toHaveLength(1);
  });

  it("borrar la ficha del atleta se lleva su identidad y, con el trigger, el perfil, sus sesiones y sus temporadas", async () => {
    const bd = base();
    const p = await asegurarPerfil(bd.cliente(), COACH, ATLETA);
    if (!p.ok) throw new Error(p.error);
    bd.tablas.corpus_sesiones = [{ id: "s1", perfil_id: p.perfilId, huella: `${p.perfilId}|x` }];
    bd.tablas.corpus_temporadas = [{ id: "t1", perfil_id: p.perfilId }];
    await bd.cliente().from("athletes").delete().eq("id", ATLETA);
    for (const t of ["corpus_identidad", "corpus_perfiles", "corpus_sesiones", "corpus_temporadas"]) expect(bd.filas(t)).toHaveLength(0);
  });
});

describe("la foto anónima (perfil_entonces)", () => {
  it("de la ficha de hoy: niveles por disciplina, horas, días y limitador; «none» no es un limitador", () => {
    expect(
      fotoAnonima({
        weekly_hours_target: 9.5,
        min_weekly_hours: null,
        max_weekly_hours: 12,
        available_days: [1, 3, 3, 5],
        performance_limiter_swim: "economy",
        performance_limiter_bike: "none",
        performance_limiter_run: null,
        athlete_discipline_levels: [
          { disciplines: { code: "carrera" }, athlete_levels: { n: 7 } },
          { disciplines: [{ code: "natacion" }], athlete_levels: [{ n: 5 }] },
        ],
      }),
    ).toEqual({
      niveles: { natacion: 5, carrera: 7 },
      horas_semana: 9.5,
      horas_semana_max: 12,
      dias_semana: 3,
      limitador: { natacion: "economy" },
    });
  });

  it("una ficha sin nada: {}", () => {
    expect(fotoAnonima({})).toEqual({});
  });

  it("la LISTA BLANCA: lo que no es del perfil anónimo no sale (nombre, email, grupo, fechas, fisiología…)", () => {
    const sucio = {
      niveles: { natacion: 6, ciclismo: 11, carrera: "N4", otra: 3 },
      horas_semana: 8,
      dias_semana: 9,
      limitador: { ciclismo: "strength", carrera: "<script>" },
      distancia_objetivo: "70.3",
      nombre: "Ana Muestra",
      email: "ana@ejemplo.test",
      grupo: "Club Norte",
      fecha_nacimiento: "1990-05-04",
      fc_max: 191,
      athlete_id: "atleta-1",
    };
    expect(perfilEntoncesSeguro(sucio)).toEqual({
      niveles: { natacion: 6 },
      horas_semana: 8,
      limitador: { ciclismo: "strength" },
      distancia_objetivo: "70.3",
    });
  });

  it("una distancia objetivo que parece una fecha o un email no sale", () => {
    expect(perfilEntoncesSeguro({ distancia_objetivo: "IM 2025-07-06" })).toEqual({});
    expect(perfilEntoncesSeguro({ distancia_objetivo: "ana@ejemplo.test" })).toEqual({});
    expect(perfilEntoncesSeguro({ distancia_objetivo: "maratón" })).toEqual({ distancia_objetivo: "maratón" });
    for (const malo of [null, [], "x", 3]) expect(perfilEntoncesSeguro(malo)).toEqual({});
  });
});
