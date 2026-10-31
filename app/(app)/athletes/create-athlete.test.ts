/**
 * Tests de `createAthlete` — la creación del atleta y sus niveles por
 * disciplina, como UNA SOLA cosa que sale entera o no sale.
 *
 * Qué se está fijando aquí (y por qué el fichero existe): antes el atleta se
 * insertaba primero y los niveles después, en modo "best effort" — si el
 * catálogo no se podía leer o el insert de niveles fallaba, sólo quedaba un
 * `console.error` y la acción seguía hasta `redirect()`. El atleta nacía SIN
 * el nivel que el entrenador acababa de elegir (el que gobierna qué entrenos
 * del catálogo recibe) y no había dónde decírselo: un `redirect()` no devuelve
 * nada que la pantalla pueda pintar. Estos tests cubren las cuatro salidas
 * nuevas —catálogo ilegible, nivel fuera del catálogo, rollback, y rollback
 * fallido— más los dos caminos felices (con niveles y sin ellos).
 *
 * Estrategia de mocks calcada de `app/(app)/periodization/template-actions.test.ts`
 * (el patrón de la casa): cliente Supabase falso genérico por tabla que
 * REGISTRA cada operación en `fx.ops`, con `selectErrors`/`insertErrors`/
 * `deleteErrors` por tabla para provocar cada avería. Las aserciones miran esas
 * operaciones, que es la única forma de demostrar "no se ha creado nada".
 *
 * `registrarError` va SIN mock a propósito: los mensajes que se comprueban aquí
 * son los que el entrenador lee de verdad, no una plantilla del test. Eso hace
 * que `logEvent` escriba por `console.error`, y por eso los tests de avería lo
 * silencian.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const ATHLETE_ID = "11111111-1111-4111-8111-111111111111";

/* -------------------------------------------------------------------------- */
/* Mocks                                                                       */
/* -------------------------------------------------------------------------- */

const { revalidatePathMock, redirectMock } = vi.hoisted(() => ({
  revalidatePathMock: vi.fn(),
  redirectMock: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}));

/*
 * `redirect` SOLO REGISTRA, no lanza (el de Next lanza un NEXT_REDIRECT para
 * cortar la ejecución). Se elige así porque en `createAthlete` el `redirect()`
 * es la última línea: no hay nada detrás que un mock no-lanzador pudiera dejar
 * correr de más, y a cambio los caminos felices se leen sin `try/catch` ni
 * `rejects.toThrow` alrededor de cada llamada. El precio —que la acción devuelva
 * `undefined` en vez de no volver— no se nota: en los caminos felices lo que se
 * comprueba es lo escrito y el destino, no el valor devuelto.
 */
vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(async () => ({ id: "coach-1" })),
  requireCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireCoachPage: vi.fn(async () => ({ id: "coach-1" })),
  getCurrentCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireUser: vi.fn(async () => ({ id: "coach-1" })),
}));

// No se usa en `createAthlete`, pero `actions.ts` lo importa: sin stub el
// módulo arrastraría medio dominio de atletas al test.
vi.mock("@/lib/athletes/field-actions", () => ({
  upsertAthleteField: vi.fn(async () => ({ ok: true })),
  fetchAthleteWithFieldOrigins: vi.fn(async () => null),
}));

/* -------------------------------------------------------------------------- */
/* Supabase falso — genérico por tabla, con registro de operaciones            */
/* -------------------------------------------------------------------------- */

interface PgErr {
  code?: string;
  message: string;
}

interface OpLog {
  table: string;
  kind: "select" | "insert" | "update" | "delete" | "upsert";
  values?: unknown;
  filters: Array<{ col: string; op: "eq" | "in"; val: unknown }>;
}

interface Fx {
  /** Filas por tabla que sirven los SELECT (tras aplicar filtros eq/in). */
  tables: Record<string, Array<Record<string, unknown>>>;
  selectErrors: Record<string, PgErr | null>;
  insertErrors: Record<string, PgErr | null>;
  deleteErrors: Record<string, PgErr | null>;
  /** id devuelto por `.insert().select("id").single()` por tabla. */
  insertedIdByTable: Record<string, string>;
  ops: OpLog[];
}

/** Catálogo de disciplinas tal y como está en BD: natacion=1, ciclismo=2, carrera=3. */
const DISCIPLINAS = [
  { id: 1, code: "natacion" },
  { id: 2, code: "ciclismo" },
  { id: 3, code: "carrera" },
];

/** Catálogo de niveles N1..N10. El id NO es el n — así un test que los confunda se cae. */
const NIVELES = Array.from({ length: 10 }, (_, i) => ({ id: 100 + i + 1, n: i + 1 }));

function makeFixture(over: Partial<Fx> = {}): Fx {
  return {
    tables: {
      disciplines: DISCIPLINAS.map((d) => ({ ...d })),
      athlete_levels: NIVELES.map((l) => ({ ...l })),
    },
    selectErrors: {},
    insertErrors: {},
    deleteErrors: {},
    insertedIdByTable: { athletes: ATHLETE_ID },
    ops: [],
    ...over,
  };
}

let fx: Fx = makeFixture();

function makeSupabase(fixture: Fx) {
  return {
    from(table: string) {
      const op: OpLog = { table, kind: "select", filters: [] };
      let wantSingle: "single" | "maybe" | null = null;

      function applyFilters(rows: Array<Record<string, unknown>>) {
        let out = rows;
        for (const f of op.filters) {
          out =
            f.op === "in"
              ? out.filter((r) => (f.val as unknown[]).includes(r[f.col]))
              : out.filter((r) => r[f.col] === f.val);
        }
        return out;
      }

      function exec(): { data: unknown; error: unknown } {
        if (op.kind === "insert") {
          const err = fixture.insertErrors[table] ?? null;
          if (err) return { data: null, error: err };
          if (wantSingle === "single") {
            return {
              data: { id: fixture.insertedIdByTable[table] ?? "generated-id" },
              error: null,
            };
          }
          return { data: null, error: null };
        }
        if (op.kind === "delete") {
          return { data: null, error: fixture.deleteErrors[table] ?? null };
        }
        // select
        const err = fixture.selectErrors[table] ?? null;
        if (err) return { data: null, error: err };
        const rows = applyFilters(fixture.tables[table] ?? []);
        if (wantSingle) return { data: rows[0] ?? null, error: null };
        return { data: rows, error: null };
      }

      const api = {
        select(_cols?: string) {
          void _cols;
          return api;
        },
        insert(values: unknown) {
          op.kind = "insert";
          op.values = values;
          return api;
        },
        delete() {
          op.kind = "delete";
          return api;
        },
        eq(col: string, val: unknown) {
          op.filters.push({ col, op: "eq", val });
          return api;
        },
        async single() {
          wantSingle = "single";
          fixture.ops.push(op);
          return exec();
        },
        async maybeSingle() {
          wantSingle = "maybe";
          fixture.ops.push(op);
          return exec();
        },
        then<T>(
          onFulfilled?: (v: { data: unknown; error: unknown }) => T,
          onRejected?: (e: unknown) => T,
        ) {
          fixture.ops.push(op);
          return Promise.resolve(exec()).then(onFulfilled, onRejected);
        },
      };
      return api;
    },
  };
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase(fx)),
}));

/* -------------------------------------------------------------------------- */
/* Import under test (después de los mocks)                                   */
/* -------------------------------------------------------------------------- */

import { createAthlete } from "./actions";

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * FormData mínima que pasa `athleteCreateSchema`: nombre, apellidos y AL MENOS
 * un día disponible (`available_days` sólo coge su default cuando el campo no
 * viaja; desde un `<form>` real viaja siempre, así que vacío es error de
 * validación, no default). Todo lo demás es opcional.
 *
 * Cada clave de `campos` sustituye a la de base; un array manda varios valores
 * con el mismo `name`, como hacen los `<input type="hidden">` de disponibilidad.
 */
function formDataDe(campos: Record<string, string | string[]> = {}): FormData {
  const fd = new FormData();
  fd.set("first_name", "Ana");
  fd.set("last_name", "Pérez");
  for (const dia of ["1", "3", "5"]) fd.append("available_days", dia);

  for (const [clave, valor] of Object.entries(campos)) {
    fd.delete(clave);
    for (const v of Array.isArray(valor) ? valor : [valor]) fd.append(clave, v);
  }
  return fd;
}

/** Operaciones registradas de un tipo y tabla concretos. */
function opsDe(kind: OpLog["kind"], table: string): OpLog[] {
  return fx.ops.filter((o) => o.kind === kind && o.table === table);
}

function silenciarConsola(): void {
  vi.spyOn(console, "error").mockImplementation(() => {});
}

beforeEach(() => {
  fx = makeFixture();
  vi.clearAllMocks();
});

/* -------------------------------------------------------------------------- */
/* Catálogo ilegible o incompleto → no se escribe NADA                        */
/* -------------------------------------------------------------------------- */

describe("createAthlete — el catálogo se resuelve antes de crear nada", () => {
  it("si el catálogo de niveles no se puede LEER, no se crea el atleta y se dice por qué", async () => {
    silenciarConsola();
    fx.selectErrors.athlete_levels = {
      code: "42501",
      message: "permission denied for table athlete_levels",
    };

    const res = await createAthlete(formDataDe({ level_natacion: "4" }));

    expect(res.ok).toBe(false);
    if (res.ok) return;
    // Lo que de verdad se está probando: el atleta NO llegó a existir.
    expect(opsDe("insert", "athletes")).toEqual([]);
    expect(opsDe("insert", "athlete_discipline_levels")).toEqual([]);
    // Y el motivo está traducido: nada de SQLSTATE ni inglés en su cara.
    expect(res.error).not.toContain("permission denied");
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("si un nivel pedido no está en el catálogo, no se crea el atleta y el mensaje nombra la disciplina", async () => {
    // El catálogo se lee bien pero sólo llega a N3; él ha pedido N9 en carrera.
    fx.tables.athlete_levels = NIVELES.slice(0, 3).map((l) => ({ ...l }));

    const res = await createAthlete(
      formDataDe({ level_natacion: "2", level_carrera: "9" }),
    );

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toContain("carrera");
    expect(res.error).toContain("No se ha creado el atleta");
    expect(opsDe("insert", "athletes")).toEqual([]);
    expect(opsDe("insert", "athlete_discipline_levels")).toEqual([]);
    expect(redirectMock).not.toHaveBeenCalled();
  });
});

/* -------------------------------------------------------------------------- */
/* El insert de niveles falla DESPUÉS de crear el atleta → se deshace          */
/* -------------------------------------------------------------------------- */

describe("createAthlete — rollback del atleta a medio crear", () => {
  it("si el INSERT de niveles falla, se BORRA el atleta recién creado y se devuelve error", async () => {
    silenciarConsola();
    fx.insertErrors.athlete_discipline_levels = {
      code: "23503",
      message: "insert or update violates foreign key constraint",
    };

    const res = await createAthlete(formDataDe({ level_ciclismo: "6" }));

    expect(res.ok).toBe(false);
    if (res.ok) return;

    // El atleta llegó a insertarse...
    expect(opsDe("insert", "athletes")).toHaveLength(1);
    // ...y se deshizo por su id, no por cualquier otro filtro.
    const rollback = opsDe("delete", "athletes");
    expect(rollback).toHaveLength(1);
    expect(rollback[0]!.filters).toEqual([{ col: "id", op: "eq", val: ATHLETE_ID }]);

    expect(res.error).toContain("El atleta no se ha creado");
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("si además falla el BORRADO, el mensaje dice que el atleta se ha quedado creado (es el único caso en que queda una fila suelta)", async () => {
    silenciarConsola();
    fx.insertErrors.athlete_discipline_levels = { message: "boom" };
    fx.deleteErrors.athletes = {
      code: "42501",
      message: "permission denied for table athletes",
    };

    const res = await createAthlete(formDataDe({ level_ciclismo: "6" }));

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toContain("se ha quedado creado SIN niveles");
    // El mensaje NOMBRA al atleta: sin nombre, "búscalo en la lista" no dice
    // cuál de los 28 hay que buscar.
    expect(res.error).toContain("Ana Pérez");
    expect(res.error).toContain("Búscalo en la lista de atletas");
    // Y NO puede prometer "no se ha guardado nada a medias" (la frase genérica
    // de la puerta única): aquí sí queda una fila suelta, y ahí esa promesa
    // sería una contradicción en la frase siguiente.
    expect(res.error).not.toContain("No se ha guardado nada a medias");
    // La fila existe de verdad, así que la lista tiene que refrescarse para que
    // él la encuentre y la borre.
    expect(revalidatePathMock).toHaveBeenCalledWith("/athletes", "page");
    expect(redirectMock).not.toHaveBeenCalled();
  });
});

/* -------------------------------------------------------------------------- */
/* Caminos felices                                                             */
/* -------------------------------------------------------------------------- */

describe("createAthlete — camino feliz", () => {
  it("con los tres niveles: escribe las 3 filas con su discipline_id/level_id y aterriza en la ficha", async () => {
    await createAthlete(
      formDataDe({
        level_natacion: "4",
        level_ciclismo: "7",
        level_carrera: "2",
      }),
    );

    const niveles = opsDe("insert", "athlete_discipline_levels");
    expect(niveles).toHaveLength(1);
    expect(niveles[0]!.values).toEqual([
      { athlete_id: ATHLETE_ID, discipline_id: 1, level_id: 104 },
      { athlete_id: ATHLETE_ID, discipline_id: 2, level_id: 107 },
      { athlete_id: ATHLETE_ID, discipline_id: 3, level_id: 102 },
    ]);

    // Nada que deshacer y destino correcto.
    expect(opsDe("delete", "athletes")).toEqual([]);
    expect(revalidatePathMock).toHaveBeenCalledWith("/athletes", "page");
    expect(redirectMock).toHaveBeenCalledWith(`/athletes/${ATHLETE_ID}`);
  });

  it("SIN niveles: ni se lee el catálogo ni se escribe en athlete_discipline_levels", async () => {
    await createAthlete(formDataDe());

    expect(opsDe("insert", "athletes")).toHaveLength(1);
    // Leer catálogos que no hacen falta son dos viajes a la BD por cada alta.
    expect(fx.ops.filter((o) => o.table === "athlete_levels")).toEqual([]);
    expect(fx.ops.filter((o) => o.table === "disciplines")).toEqual([]);
    expect(opsDe("insert", "athlete_discipline_levels")).toEqual([]);
    expect(redirectMock).toHaveBeenCalledWith(`/athletes/${ATHLETE_ID}`);
  });
});
