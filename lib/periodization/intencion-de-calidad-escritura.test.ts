// @vitest-environment node
/**
 * El énfasis de calidad (`guardarIntencionDeCalidad`) y la casilla del mapa
 * (`guardarCasillas`) escriben las MISMAS filas de `mesocycle_discipline_intent`.
 * Contra un Postgres de verdad en memoria (PGlite), lo que se exige:
 *   · lo que escribió el mapa sobrevive: ni se borra una fila ni se tocan su
 *     nota, su fase, su zona ni su carga;
 *   · de una fila que ya existe solo cambian énfasis y banda;
 *   · una fila nueva entra con su frase;
 *   · en un bloque sin filas («los cuatro entran en blanco» para el mapa) se
 *     crean las cuatro, y el mapa sigue leyendo que entran todos.
 */
import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, bdEnMemoria, clienteDe, type ClienteDePrueba } from "@/lib/periodization/mapa-temporada/bd-pglite";
import { guardarCasillas, leerCasillas } from "@/lib/periodization/mapa-temporada/casillas-queries";
import { guardarIntencionDeCalidad } from "./intencion-de-calidad-escritura";

vi.setConfig(TIEMPOS_PGLITE);

const MESO = "40000000-0000-0000-0000-0000000000b1";
const MESO_VACIO = "40000000-0000-0000-0000-0000000000b2";

const ESQUEMA = `
create table public.mesocycles (id uuid primary key);
create table public.mesocycle_discipline_intent (
  mesocycle_id     uuid     not null references public.mesocycles(id) on delete cascade,
  discipline_code  text     not null,
  intent_text      text     null,
  quality_emphasis smallint not null default 0,
  quality_band     text     null,
  phase_code       text     null,
  focus_zone       text     null,
  load_mode        text     null,
  updated_at       timestamptz not null default now(),
  primary key (mesocycle_id, discipline_code),
  check (discipline_code in ('natacion','ciclismo','carrera','gimnasio'))
);
insert into public.mesocycles (id) values ('${MESO}'), ('${MESO_VACIO}');
`;

let db: PGlite;
let sb: ClienteDePrueba;

beforeEach(async () => {
  db = await bdEnMemoria(ESQUEMA);
  sb = clienteDe(db);
});

async function filas(meso: string) {
  const r = await db.query<Record<string, unknown>>(
    `select discipline_code, intent_text, quality_emphasis, quality_band, phase_code, focus_zone, load_mode
       from mesocycle_discipline_intent where mesocycle_id = $1 order by discipline_code`,
    [meso],
  );
  return r.rows;
}

describe("guardarIntencionDeCalidad junto al mapa", () => {
  it("lo que escribió el mapa sobrevive: sin borrar y sin tocar su casilla", async () => {
    // El mapa: nado, bici y carrera entran (carrera con fase, zona y nota); fuerza NO entra.
    const mapa = await guardarCasillas(sb, [
      {
        mesocycleId: MESO,
        tipos: { carrera: { fase: "especifico", zona_foco: "Z5", nota: "pista" }, gimnasio: null },
      },
    ]);
    expect(mapa).toEqual({ ok: true, aviso: null });
    const antes = await filas(MESO);
    expect(antes.map((f) => f.discipline_code)).toEqual(["carrera", "ciclismo", "natacion"]);

    // El énfasis solo trae la carrera: antes esto borraba nado y bici.
    const r = await guardarIntencionDeCalidad(sb, [
      { mesocycle_id: MESO, discipline_code: "carrera", intent_text: "otra frase", quality_emphasis: 2, quality_band: "high" },
    ]);
    expect(r).toEqual({ ok: true });

    const despues = await filas(MESO);
    expect(despues.map((f) => f.discipline_code)).toEqual(["carrera", "ciclismo", "natacion"]);
    expect(despues.find((f) => f.discipline_code === "carrera")).toEqual({
      discipline_code: "carrera",
      intent_text: "pista",
      quality_emphasis: 2,
      quality_band: "high",
      phase_code: "especifico",
      focus_zone: "Z5",
      load_mode: null,
    });
    // Y el mapa lee lo mismo que había escrito.
    const leidas = await leerCasillas(sb, [MESO]);
    expect(leidas.porBloque.get(MESO)).toEqual({
      carrera: { fase: "especifico", zona_foco: "Z5", carga: null, nota: "pista" },
      gimnasio: null,
    });
  });

  it("un deporte que no tenía fila entra con su frase; los demás ni se tocan", async () => {
    await guardarCasillas(sb, [{ mesocycleId: MESO, tipos: { carrera: { zona_foco: "Z4" }, gimnasio: null } }]);
    const r = await guardarIntencionDeCalidad(sb, [
      { mesocycle_id: MESO, discipline_code: "gimnasio", intent_text: "Fuerza máxima", quality_emphasis: 1, quality_band: null },
    ]);
    expect(r).toEqual({ ok: true });
    const despues = await filas(MESO);
    expect(despues.map((f) => f.discipline_code)).toEqual(["carrera", "ciclismo", "gimnasio", "natacion"]);
    expect(despues.find((f) => f.discipline_code === "gimnasio")).toMatchObject({ intent_text: "Fuerza máxima", quality_emphasis: 1 });
    expect(despues.find((f) => f.discipline_code === "carrera")).toMatchObject({ focus_zone: "Z4", quality_emphasis: 0 });
  });

  it("en un bloque sin filas crea las cuatro: para el mapa siguen entrando todos", async () => {
    expect((await leerCasillas(sb, [MESO_VACIO])).porBloque.get(MESO_VACIO)).toEqual({});
    const r = await guardarIntencionDeCalidad(sb, [
      { mesocycle_id: MESO_VACIO, discipline_code: "natacion", intent_text: "Técnica", quality_emphasis: -1, quality_band: null },
    ]);
    expect(r).toEqual({ ok: true });
    const despues = await filas(MESO_VACIO);
    expect(despues.map((f) => f.discipline_code)).toEqual(["carrera", "ciclismo", "gimnasio", "natacion"]);
    expect(despues.find((f) => f.discipline_code === "natacion")).toMatchObject({ intent_text: "Técnica", quality_emphasis: -1 });
    // La nota de nado es nueva; los demás deportes, en blanco y DENTRO.
    expect((await leerCasillas(sb, [MESO_VACIO])).porBloque.get(MESO_VACIO)).toEqual({
      natacion: { fase: null, zona_foco: null, carga: null, nota: "Técnica" },
    });
  });

  it("sin nada que guardar no escribe", async () => {
    expect(await guardarIntencionDeCalidad(sb, [])).toEqual({ ok: true });
    expect(sb.escrituras()).toBe(0);
  });

  it("sin la tabla (migración sin aplicar) lo dice, sin lanzar", async () => {
    await db.exec("drop table public.mesocycle_discipline_intent");
    const r = await guardarIntencionDeCalidad(sb, [
      { mesocycle_id: MESO, discipline_code: "carrera", intent_text: null, quality_emphasis: 1, quality_band: null },
    ]);
    expect(r).toMatchObject({ ok: false, tablaAusente: true });
  });
});
