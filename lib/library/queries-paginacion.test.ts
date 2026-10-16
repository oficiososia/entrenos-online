/**
 * POSTGREST CORTA EN 1.000 FILAS Y NO AVISA — la prueba de que ya no nos corta.
 *
 * Hasta el 2026-08-20 las listas de calentamientos se leían de una sola tacada.
 * Con 233 segmentos no pasaba nada; a partir de mil, la pantalla habría
 * empezado a **esconder fichas en silencio** — el defecto que el panel de
 * calentamientos viene justo a desterrar.
 *
 * Estos tests fabrican un catálogo de MÁS de mil filas y comprueban dos cosas
 * que un `.limit()` no da: que se piden todas las páginas, y que no se para en
 * la primera. El fake devuelve exactamente lo que devolvería PostgREST — una
 * página como mucho de `TAMANO_DE_PAGINA`, y el corte sin ningún aviso.
 *
 * Mismo patrón de fake que `lib/library/queries.test.ts`: se sustituye
 * `createServerClient` de `@supabase/ssr` entero por un constructor de queries
 * encadenable y thenable.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const PAGINA = 1000;

interface Peticion {
  tabla: string;
  desde: number;
  hasta: number;
}

/** Las filas de cada tabla, paginadas como lo haría PostgREST. */
interface Catalogo {
  [tabla: string]: unknown[];
}

let catalogo: Catalogo = {};
let peticiones: Peticion[] = [];
/** Tabla → error a devolver, para probar que un fallo se dice. */
let errores: Record<string, { message: string }> = {};

function builder(tabla: string) {
  let desde = 0;
  let hasta = PAGINA - 1;
  const b: Record<string, unknown> = {
    select: () => b,
    eq: () => b,
    ilike: () => b,
    in: () => b,
    or: () => b,
    order: () => b,
    maybeSingle: () => Promise.resolve({ data: null, error: null }),
    range: (d: number, h: number) => {
      desde = d;
      hasta = h;
      return b;
    },
    then(
      onFulfilled?: (v: { data: unknown[] | null; error: unknown }) => unknown,
      onRejected?: (e: unknown) => unknown,
    ) {
      peticiones.push({ tabla, desde, hasta });
      const err = errores[tabla];
      if (err) {
        return Promise.resolve({ data: null, error: err }).then(
          onFulfilled,
          onRejected,
        );
      }
      const todas = catalogo[tabla] ?? [];
      // PostgREST NUNCA devuelve más de `db_max_rows`, aunque le pidas más.
      const tope = Math.min(hasta - desde + 1, PAGINA);
      const pagina = todas.slice(desde, desde + tope);
      return Promise.resolve({ data: pagina, error: null }).then(
        onFulfilled,
        onRejected,
      );
    },
  };
  return b;
}

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({ from: (tabla: string) => builder(tabla) }),
}));

import {
  getCatalogSheetRaw,
  getWarmupOrCooldownTemplatesRaw,
  getPiezasDeCalentamiento,
} from "@/lib/library/queries";
import { cargarReparto } from "@/lib/library/reparto-queries";

const COOKIES: Array<{ name: string; value: string }> = [
  { name: "sb", value: "x" },
];

/** `n` segmentos repartidos en `n` sesiones distintas. */
function segmentos(n: number, kind = "warmup") {
  return Array.from({ length: n }, (_, i) => ({
    session_id: `s-${String(i).padStart(5, "0")}`,
    position: 0,
    segment_kind: kind,
    custom_description: `400 Z1 nº${i}`,
    duration_seconds: null,
    volume_meters: 400,
    swim_role: null,
  }));
}

function sesiones(n: number) {
  return Array.from({ length: n }, (_, i) => ({
    id: `s-${String(i).padStart(5, "0")}`,
    name: `Pieza ${i}`,
    kind: "template",
    piece_kind: "warmup",
    owner_user_id: null,
    discipline_id: 1,
    total_duration_estimate_s: null,
  }));
}

const DISCIPLINAS = [
  { id: 1, code: "natacion", name: "Natación", order_index: 1 },
  { id: 2, code: "ciclismo", name: "Ciclismo", order_index: 2 },
];

beforeEach(() => {
  catalogo = {};
  peticiones = [];
  errores = {};
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("getWarmupOrCooldownTemplatesRaw · no se para en la fila 1.000", () => {
  it("trae las 1.250 piezas, no las 1.000 primeras", async () => {
    catalogo["session_segments"] = segmentos(1250);
    catalogo["workout_sessions"] = sesiones(1250);
    catalogo["disciplines"] = DISCIPLINAS;

    const r = await getWarmupOrCooldownTemplatesRaw(
      { segmentKind: "warmup", disciplines: [], q: "" },
      COOKIES,
    );

    expect(r.total).toBe(1250);
  });

  it("pide las páginas SIGUIENTES con .range(), no una sola tacada", async () => {
    catalogo["session_segments"] = segmentos(1250);
    catalogo["workout_sessions"] = sesiones(1250);
    catalogo["disciplines"] = DISCIPLINAS;

    await getWarmupOrCooldownTemplatesRaw(
      { segmentKind: "warmup", disciplines: [], q: "" },
      COOKIES,
    );

    const deSegmentos = peticiones.filter((p) => p.tabla === "session_segments");
    expect(deSegmentos.length).toBeGreaterThanOrEqual(2);
    expect(deSegmentos[0]).toMatchObject({ desde: 0, hasta: 999 });
    expect(deSegmentos[1]).toMatchObject({ desde: 1000, hasta: 1999 });
  });

  it("también pagina las SESIONES: el `.in()` acota el filtro, no el corte", async () => {
    catalogo["session_segments"] = segmentos(1400);
    catalogo["workout_sessions"] = sesiones(1400);
    catalogo["disciplines"] = DISCIPLINAS;

    await getWarmupOrCooldownTemplatesRaw(
      { segmentKind: "warmup", disciplines: [], q: "" },
      COOKIES,
    );

    const deSesiones = peticiones.filter((p) => p.tabla === "workout_sessions");
    expect(deSesiones.length).toBeGreaterThanOrEqual(2);
  });

  it("con menos de mil filas hace UNA sola petición: no pagina de más", async () => {
    catalogo["session_segments"] = segmentos(190);
    catalogo["workout_sessions"] = sesiones(190);
    catalogo["disciplines"] = DISCIPLINAS;

    await getWarmupOrCooldownTemplatesRaw(
      { segmentKind: "warmup", disciplines: [], q: "" },
      COOKIES,
    );

    expect(
      peticiones.filter((p) => p.tabla === "session_segments"),
    ).toHaveLength(1);
  });

  it("un catálogo vacío devuelve cero, no una página fantasma", async () => {
    catalogo["session_segments"] = [];
    const r = await getWarmupOrCooldownTemplatesRaw(
      { segmentKind: "warmup", disciplines: [], q: "" },
      COOKIES,
    );
    expect(r.total).toBe(0);
  });
});

describe("getPiezasDeCalentamiento · pagina, y un fallo se DICE", () => {
  it("trae las piezas con sus series, más allá de la fila 1.000", async () => {
    catalogo["workout_sessions"] = sesiones(1100);
    catalogo["session_segments"] = segmentos(1100);
    catalogo["disciplines"] = DISCIPLINAS;
    catalogo["workout_blocks"] = [];

    const r = await getPiezasDeCalentamiento(
      { tipo: "warmup", disciplina: "natacion" },
      COOKIES,
    );

    expect(r.piezas).toHaveLength(1100);
    expect(r.fallosDeLectura).toEqual([]);
  });

  it("cada pieza conserva SUS series, no la notación aplanada", async () => {
    catalogo["workout_sessions"] = sesiones(1);
    catalogo["session_segments"] = [
      {
        session_id: "s-00000",
        position: 1,
        segment_kind: "warmup",
        custom_description: 'la segunda: 4x100/15"',
        duration_seconds: null,
        volume_meters: 400,
        swim_role: "drill",
      },
      {
        session_id: "s-00000",
        position: 0,
        segment_kind: "warmup",
        custom_description: "la primera: 400 Z1",
        duration_seconds: null,
        volume_meters: 400,
        swim_role: null,
      },
    ];
    catalogo["disciplines"] = DISCIPLINAS;
    catalogo["workout_blocks"] = [];

    const r = await getPiezasDeCalentamiento(
      { tipo: "warmup", disciplina: "natacion" },
      COOKIES,
    );

    // Dos series, EN ORDEN DE `position` — no una cadena unida por " · ".
    expect(r.piezas[0]?.series.map((s) => s.texto)).toEqual([
      "la primera: 400 Z1",
      'la segunda: 4x100/15"',
    ]);
    expect(r.piezas[0]?.series[1]?.rol).toBe("drill");
    expect(r.piezas[0]?.metros).toBe(800);
  });

  it("un fallo al leer las series se dice con su mensaje, NUNCA como «no hay piezas»", async () => {
    catalogo["workout_sessions"] = sesiones(3);
    catalogo["disciplines"] = DISCIPLINAS;
    catalogo["workout_blocks"] = [];
    errores["session_segments"] = { message: "statement timeout" };

    const r = await getPiezasDeCalentamiento(
      { tipo: "warmup", disciplina: "natacion" },
      COOKIES,
    );

    expect(r.fallosDeLectura.join(" ")).toContain("statement timeout");
    // Las piezas siguen ahí: lo que falta es su contenido, y se dice cuál.
    expect(r.piezas).toHaveLength(3);
  });

  it("cuenta cuántos bloques usan cada pieza", async () => {
    catalogo["workout_sessions"] = sesiones(2);
    catalogo["session_segments"] = segmentos(2);
    catalogo["disciplines"] = DISCIPLINAS;
    catalogo["workout_blocks"] = [
      { default_warmup_session_id: "s-00000", default_cooldown_session_id: null },
      { default_warmup_session_id: "s-00000", default_cooldown_session_id: null },
      { default_warmup_session_id: null, default_cooldown_session_id: "s-00001" },
    ];

    const r = await getPiezasDeCalentamiento(
      { tipo: "warmup", disciplina: "natacion" },
      COOKIES,
    );

    const porId = new Map(r.piezas.map((p) => [p.id, p.bloquesQueLaUsan]));
    expect(porId.get("s-00000")).toBe(2);
    // El puntero de vuelta a la calma NO cuenta cuando se piden calentamientos.
    expect(porId.get("s-00001")).toBe(0);
  });
});

/* ========================================================================== */
/* LA HOJA DEL CATÁLOGO Y EL REPARTO — las dos que quedaban sin paginar       */
/*                                                                            */
/* Se arreglaron el 2026-08-22. `getCatalogSheetRaw` es LA hoja: alimenta     */
/* `/library?type=block`, la rejilla de la celda y los dos caminos del        */
/* copiloto, y encima vive detrás de un `"use cache"`, así que una lectura    */
/* truncada se quedaría cacheada minutos. `cargarReparto` lo pedía por su     */
/* propio docblock: «una consulta que esconde filas produce un recuento que   */
/* no cuadra con lo que se ve» — que es literalmente lo que hace el corte.    */
/* ========================================================================== */

/**
 * Bloques que respetan el UNIQUE de la coordenada: diez niveles por objetivo,
 * cada bloque en su propio nivel. (Con todos en el mismo nivel, la hoja los
 * uniría en una fila por nivel —el segundo bloque, segundo-bloque.ts—.)
 */
function bloquesDeHoja(n: number) {
  return Array.from({ length: n }, (_, i) => ({
    id: i + 1,
    name: `Bloque ${i}`,
    target_volume_meters: 1000,
    target_duration_seconds: null,
    zone_volume_seconds: null,
    zone_volume_meters: 800,
    family_id: null,
    level_locked: false,
    progression_mechanic: null,
    hardness_span: null,
    owner_user_id: null,
    discipline_id: 1,
    zone_id: 1,
    level_id: 1,
    default_warmup_session_id: null,
    default_cooldown_session_id: null,
    disciplines: { code: "natacion" },
    zones: { code: "Z6", order_index: 6 },
    objectives: {
      code: `mantenimiento-${Math.floor(i / 10)}`,
      name: "Mantenimiento",
      order_index: 1,
      parent_code: null,
    },
    athlete_levels: { n: (i % 10) + 1 },
    workouts: [],
  }));
}

describe("getCatalogSheetRaw · la hoja del catálogo no se queda en mil", () => {
  it("con 1.250 bloques devuelve los 1.250, y pide las páginas siguientes", async () => {
    catalogo["workout_blocks"] = bloquesDeHoja(1250);

    const r = await getCatalogSheetRaw("coach-a", "natacion", COOKIES);

    expect(r.readError).toBe(false);
    expect(r.rows).toHaveLength(1250);
    const deBloques = peticiones.filter((p) => p.tabla === "workout_blocks");
    expect(deBloques[0]).toMatchObject({ desde: 0, hasta: 999 });
    expect(deBloques[1]).toMatchObject({ desde: 1000, hasta: 1999 });
  });

  it("con menos de mil hace UNA petición: no pagina de más", async () => {
    catalogo["workout_blocks"] = bloquesDeHoja(226);

    const r = await getCatalogSheetRaw("coach-a", "natacion", COOKIES);

    expect(r.rows).toHaveLength(226);
    expect(peticiones.filter((p) => p.tabla === "workout_blocks")).toHaveLength(1);
  });

  it("UN FALLO SE VE COMO FALLO, no como «esta disciplina no tiene nada»", async () => {
    // Regla 2 de la casa: un `[]` con `readError: true` NO significa «sin
    // bloques», significa «no se pudo leer». La paginación no puede haberse
    // llevado por delante esa distinción.
    catalogo["workout_blocks"] = bloquesDeHoja(10);
    errores["workout_blocks"] = { message: "statement timeout" };

    const r = await getCatalogSheetRaw("coach-a", "natacion", COOKIES);

    expect(r.rows).toEqual([]);
    expect(r.readError).toBe(true);
  });
});

describe("cargarReparto · las tres consultas grandes paginan", () => {
  it("con 1.100 bloques y 1.100 piezas no se pierde ninguno por el camino", async () => {
    catalogo["disciplines"] = DISCIPLINAS;
    catalogo["zones"] = [{ id: 1, code: "Z6" }];
    catalogo["athlete_levels"] = [{ id: 1, n: 10 }];
    catalogo["workout_blocks"] = Array.from({ length: 1100 }, (_, i) => ({
      id: i + 1,
      name: `Bloque ${i}`,
      owner_user_id: null,
      discipline_id: 1,
      zone_id: 1,
      level_id: 1,
      default_warmup_session_id: null,
      default_cooldown_session_id: null,
      zone_volume_meters: 800,
      zone_volume_seconds: null,
      target_volume_meters: 1000,
      target_duration_seconds: null,
    }));
    catalogo["workout_sessions"] = sesiones(1100);
    catalogo["session_segments"] = segmentos(1100);

    const { filas, fallosDeLectura } = await cargarReparto(
      { from: (tabla: string) => builder(tabla) } as never,
      { kind: "warmup" },
    );

    expect(fallosDeLectura).toEqual([]);
    // Una fila por bloque: si la consulta se hubiera cortado, aquí faltarían
    // cien y el reparto propondría un recuento que no cuadra con la pantalla.
    expect(filas).toHaveLength(1100);
    for (const tabla of ["workout_blocks", "workout_sessions", "session_segments"]) {
      const suyas = peticiones.filter((p) => p.tabla === tabla);
      expect(suyas.length, `${tabla} debería paginar`).toBeGreaterThanOrEqual(2);
      expect(suyas[0]).toMatchObject({ desde: 0, hasta: 999 });
      expect(suyas[1]).toMatchObject({ desde: 1000, hasta: 1999 });
    }
  });

  it("un fallo al leer los bloques se DICE, no se sirve como reparto vacío", async () => {
    catalogo["disciplines"] = DISCIPLINAS;
    catalogo["zones"] = [{ id: 1, code: "Z6" }];
    catalogo["athlete_levels"] = [{ id: 1, n: 10 }];
    catalogo["workout_blocks"] = [];
    catalogo["workout_sessions"] = [];
    errores["workout_blocks"] = { message: "statement timeout" };

    const { fallosDeLectura } = await cargarReparto(
      { from: (tabla: string) => builder(tabla) } as never,
      { kind: "warmup" },
    );

    expect(fallosDeLectura.join(" ")).toContain("statement timeout");
    expect(fallosDeLectura.join(" ")).toContain("los bloques del catálogo");
  });
});
