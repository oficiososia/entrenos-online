/**
 * Tests de las server actions del catálogo de Gimnasio (gym-catalog-actions.ts).
 *
 * Mismo patrón de mocks que strength-actions.test.ts (vi.hoisted + cliente
 * Supabase fake inyectable) y create-ladder-piece.test.ts (`@/lib/auth`
 * mockeado). Lo que se fija aquí:
 *
 *  1. Validación de forma (zod): nombre vacío, nota demasiado larga, régimen
 *     fuera del enum, campo desconocido (`.strict()`) — todo antes de tocar
 *     Supabase.
 *  2. El GUARD de integridad: cambiar `regimen` se bloquea si el ejercicio ya
 *     tiene `strength_session_items` prescritos, y NO se bloquea si no los
 *     tiene (ni si la tabla de items no está desplegada — fail-soft).
 *  3. Sin sesión → mensaje de sesión expirada, sin llamar a Supabase.
 *  4. Media: mime no soportado y límites de tamaño por tipo (5 MB foto / 80 MB
 *     vídeo) se rechazan ANTES de subir nada.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

/* -------------------------------------------------------------------------- */
/* Mocks                                                                       */
/* -------------------------------------------------------------------------- */

const userRef = vi.hoisted(() => ({
  current: { id: "coach-1" } as { id: string } | null,
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(async () => userRef.current),
  getCurrentCoach: vi.fn(async () => userRef.current),
  requireCoach: vi.fn(async () => {
    if (!userRef.current) throw new Error("REDIRECT:/login");
    return userRef.current;
  }),
}));

const supabaseRef = vi.hoisted(() => ({ client: null as unknown }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => supabaseRef.client),
}));

import {
  getGymCatalogSnapshot,
  listGymExercises,
  updateGymExercise,
  uploadGymExerciseMedia,
  removeGymExerciseMedia,
} from "./gym-catalog-actions";

/* -------------------------------------------------------------------------- */
/* Fake Supabase                                                               */
/* -------------------------------------------------------------------------- */

type TableResult = { data?: unknown; error?: unknown; count?: number | null };

/**
 * Cliente fake mínimo: cada tabla tiene una COLA de respuestas (FIFO) que las
 * llamadas sucesivas a `.from(tabla)` van consumiendo. El builder que
 * devuelve `.from()` es "thenable" (se puede `await` directo, como
 * `listGymExercises`) y también soporta `.maybeSingle()` (como
 * `updateGymExercise`/`resolveExerciseCode`).
 */
function makeFakeSupabase(opts: {
  tableQueues?: Record<string, TableResult[]>;
  storage?: {
    list?: (folder: string) => Promise<{ data: Array<{ name: string }> | null; error: unknown }>;
    remove?: (paths: string[]) => Promise<{ error: unknown }>;
    upload?: (
      path: string,
      file: unknown,
      options: unknown,
    ) => Promise<{ error: unknown }>;
    getPublicUrl?: (path: string) => { data: { publicUrl: string } };
  };
} = {}) {
  const queues: Record<string, TableResult[]> = {};
  for (const [table, rows] of Object.entries(opts.tableQueues ?? {})) {
    queues[table] = [...rows];
  }
  const defaultResult: TableResult = { data: null, error: null, count: 0 };

  const from = vi.fn((table: string) => {
    const queue = queues[table];
    const result = queue && queue.length > 0 ? queue.shift()! : defaultResult;

    const builder: Record<string, unknown> = {};
    // `range` está aquí porque las lecturas del catálogo PAGINAN: PostgREST
    // corta en 1.000 filas sin avisar y `.limit()` no lo levanta.
    const passthrough = ["select", "eq", "order", "insert", "update", "delete", "range"];
    for (const m of passthrough) {
      builder[m] = vi.fn(() => builder);
    }
    builder.maybeSingle = vi.fn(async () => ({ data: result.data, error: result.error }));
    builder.single = vi.fn(async () => ({ data: result.data, error: result.error }));
    builder.then = (onFulfilled: (v: TableResult) => unknown, onRejected?: (e: unknown) => unknown) =>
      Promise.resolve(result).then(onFulfilled, onRejected);
    return builder;
  });

  const storage = {
    from: vi.fn(() => ({
      list: opts.storage?.list ?? vi.fn(async () => ({ data: [], error: null })),
      remove: opts.storage?.remove ?? vi.fn(async () => ({ error: null })),
      upload: opts.storage?.upload ?? vi.fn(async () => ({ error: null })),
      getPublicUrl:
        opts.storage?.getPublicUrl ??
        vi.fn(() => ({ data: { publicUrl: "https://example.test/strength-media/x/media.jpg" } })),
    })),
  };

  return { from, storage };
}

beforeEach(() => {
  userRef.current = { id: "coach-1" };
  supabaseRef.client = null;
});

/* -------------------------------------------------------------------------- */
/* listGymExercises                                                            */
/* -------------------------------------------------------------------------- */

describe("listGymExercises", () => {
  it("devuelve las filas del catálogo", async () => {
    const rows = [
      {
        id: 1,
        code: "sentadilla_trasera",
        name: "Sentadilla trasera",
        pattern: "rodilla_dominante",
        priority: 1,
        equipment: "barra",
        regimen: "carga",
        phases: ["aa", "mxs"],
        note: null,
        media_url: null,
      },
    ];
    supabaseRef.client = makeFakeSupabase({
      tableQueues: { strength_exercises: [{ data: rows, error: null }] },
    });

    const res = await listGymExercises();
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toEqual(rows);
  });

  it("sin sesión, devuelve error de sesión expirada", async () => {
    userRef.current = null;
    supabaseRef.client = makeFakeSupabase();

    const res = await listGymExercises();
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/sesión expirada/i);
  });
});

/* -------------------------------------------------------------------------- */
/* updateGymExercise — validación de forma                                     */
/* -------------------------------------------------------------------------- */

describe("updateGymExercise — validación", () => {
  it("rechaza nombre vacío sin tocar Supabase", async () => {
    const client = makeFakeSupabase();
    supabaseRef.client = client;

    const res = await updateGymExercise(1, { name: "   " });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/nombre/i);
    expect(client.from).not.toHaveBeenCalled();
  });

  it("rechaza una nota demasiado larga", async () => {
    supabaseRef.client = makeFakeSupabase();
    const res = await updateGymExercise(1, { note: "x".repeat(501) });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/nota/i);
  });

  it("rechaza un régimen fuera del vocabulario cerrado", async () => {
    supabaseRef.client = makeFakeSupabase();
    const res = await updateGymExercise(1, {
      // @ts-expect-error — valor deliberadamente inválido para el test
      regimen: "circuito",
    });
    expect(res.ok).toBe(false);
  });

  it("rechaza un campo desconocido (.strict(): pattern/equipment/phases/priority no son editables)", async () => {
    supabaseRef.client = makeFakeSupabase();
    const res = await updateGymExercise(1, {
      // @ts-expect-error — pattern no es un campo editable a propósito
      pattern: "core",
    });
    expect(res.ok).toBe(false);
  });

  it("patch vacío es un no-op que no llama a Supabase", async () => {
    const client = makeFakeSupabase();
    supabaseRef.client = client;
    const res = await updateGymExercise(1, {});
    expect(res.ok).toBe(true);
    expect(client.from).not.toHaveBeenCalled();
  });

  it("sin sesión, devuelve error de sesión expirada", async () => {
    userRef.current = null;
    supabaseRef.client = makeFakeSupabase();
    const res = await updateGymExercise(1, { name: "Nueva sentadilla" });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/sesión expirada/i);
  });
});

/* -------------------------------------------------------------------------- */
/* updateGymExercise — guard de régimen                                        */
/* -------------------------------------------------------------------------- */

describe("updateGymExercise — guard de régimen", () => {
  it("bloquea el cambio de régimen si ya hay sesiones prescritas con ese ejercicio", async () => {
    const client = makeFakeSupabase({
      tableQueues: {
        strength_session_items: [{ data: null, error: null, count: 3 }],
      },
    });
    supabaseRef.client = client;

    const res = await updateGymExercise(1, { regimen: "tiempo" });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toMatch(/no se puede cambiar el régimen/i);
      expect(res.error).toMatch(/3 sesiones/i);
    }
    // No debe llegar a intentar el UPDATE del catálogo.
    expect(client.from).toHaveBeenCalledWith("strength_session_items");
    expect(client.from).not.toHaveBeenCalledWith("strength_exercises");
  });

  it("permite el cambio de régimen si no hay sesiones prescritas", async () => {
    const client = makeFakeSupabase({
      tableQueues: {
        strength_session_items: [{ data: null, error: null, count: 0 }],
        strength_exercises: [{ data: { id: 1 }, error: null }],
      },
    });
    supabaseRef.client = client;

    const res = await updateGymExercise(1, { regimen: "tiempo" });
    expect(res.ok).toBe(true);
  });

  it("fail-soft: si strength_session_items no está desplegada, no bloquea el cambio", async () => {
    const client = makeFakeSupabase({
      tableQueues: {
        strength_session_items: [
          { data: null, error: { code: "42P01", message: 'relation "x" does not exist' } },
        ],
        strength_exercises: [{ data: { id: 1 }, error: null }],
      },
    });
    supabaseRef.client = client;

    const res = await updateGymExercise(1, { regimen: "carga" });
    expect(res.ok).toBe(true);
  });

  it("no consulta strength_session_items cuando el patch no toca el régimen", async () => {
    const client = makeFakeSupabase({
      tableQueues: {
        strength_exercises: [{ data: { id: 1 }, error: null }],
      },
    });
    supabaseRef.client = client;

    const res = await updateGymExercise(1, { name: "Sentadilla trasera (barra olímpica)" });
    expect(res.ok).toBe(true);
    expect(client.from).not.toHaveBeenCalledWith("strength_session_items");
  });

  it("ejercicio no encontrado o sin permiso (0 filas afectadas) da un mensaje claro", async () => {
    const client = makeFakeSupabase({
      tableQueues: { strength_exercises: [{ data: null, error: null }] },
    });
    supabaseRef.client = client;

    const res = await updateGymExercise(999, { name: "X" });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/no encontrado|sin permiso/i);
  });
});

/* -------------------------------------------------------------------------- */
/* uploadGymExerciseMedia                                                      */
/* -------------------------------------------------------------------------- */

function fileOf(bytes: number, type: string, name = "archivo"): File {
  return new File([new Uint8Array(bytes)], name, { type });
}

describe("uploadGymExerciseMedia", () => {
  it("rechaza un mime type no soportado", async () => {
    supabaseRef.client = makeFakeSupabase();
    const fd = new FormData();
    fd.append("media", fileOf(100, "application/pdf"));

    const res = await uploadGymExerciseMedia(1, fd);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/formato no soportado/i);
  });

  it("rechaza una foto de más de 5 MB", async () => {
    supabaseRef.client = makeFakeSupabase();
    const fd = new FormData();
    fd.append("media", fileOf(6 * 1024 * 1024, "image/jpeg"));

    const res = await uploadGymExerciseMedia(1, fd);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/5 mb/i);
  });

  it("rechaza un vídeo de más de 80 MB", async () => {
    supabaseRef.client = makeFakeSupabase();
    const fd = new FormData();
    fd.append("media", fileOf(81 * 1024 * 1024, "video/mp4"));

    const res = await uploadGymExerciseMedia(1, fd);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/80 mb/i);
  });

  it("rechaza si no se selecciona ningún archivo", async () => {
    supabaseRef.client = makeFakeSupabase();
    const fd = new FormData();

    const res = await uploadGymExerciseMedia(1, fd);
    expect(res.ok).toBe(false);
  });

  it("sube una foto válida y actualiza media_url", async () => {
    const client = makeFakeSupabase({
      tableQueues: {
        strength_exercises: [
          { data: { code: "sentadilla_trasera" }, error: null }, // resolveExerciseCode
          { data: null, error: null }, // update media_url
        ],
      },
      storage: {
        getPublicUrl: vi.fn(() => ({
          data: { publicUrl: "https://example.test/strength-media/sentadilla_trasera/media.jpg" },
        })),
      },
    });
    supabaseRef.client = client;

    const fd = new FormData();
    fd.append("media", fileOf(1024, "image/jpeg"));

    const res = await uploadGymExerciseMedia(1, fd);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data?.media_url).toBe(
        "https://example.test/strength-media/sentadilla_trasera/media.jpg",
      );
    }
  });

  it.each([
    ["sentadilla_trasera.cc-by-sa.mp4", "video/mp4", "sentadilla_trasera/sentadilla_trasera.cc-by-sa.mp4"],
    ["press_banca.cc-by-sa.mp4", "video/mp4", "sentadilla_trasera/press_banca.cc-by-sa.mp4"],
    ["IMG_2041.MOV", "video/quicktime", "sentadilla_trasera/media.mov"],
    ["mi video.cc-by-sa.mp4", "video/mp4", "sentadilla_trasera/media.mp4"],
    ["foto.cc-by-sa.mp4", "image/jpeg", "sentadilla_trasera/media.jpg"],
  ])("guarda %s (%s) en %s", async (nombre, tipo, ruta) => {
    const upload = vi.fn(async () => ({ error: null }));
    supabaseRef.client = makeFakeSupabase({
      tableQueues: {
        strength_exercises: [
          { data: { code: "sentadilla_trasera" }, error: null },
          { data: null, error: null },
        ],
      },
      storage: { upload },
    });
    const fd = new FormData();
    fd.append("media", fileOf(200 * 1024, tipo, nombre));

    const res = await uploadGymExerciseMedia(1, fd);
    expect(res.ok).toBe(true);
    expect(upload).toHaveBeenCalledWith(ruta, expect.anything(), expect.anything());
  });

  it("sin sesión, devuelve error de sesión expirada sin tocar storage", async () => {
    userRef.current = null;
    const client = makeFakeSupabase();
    supabaseRef.client = client;

    const fd = new FormData();
    fd.append("media", fileOf(1024, "image/jpeg"));
    const res = await uploadGymExerciseMedia(1, fd);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/sesión expirada/i);
    expect(client.storage.from).not.toHaveBeenCalled();
  });
});

/* -------------------------------------------------------------------------- */
/* removeGymExerciseMedia                                                      */
/* -------------------------------------------------------------------------- */

describe("removeGymExerciseMedia", () => {
  it("limpia el storage y pone media_url a NULL", async () => {
    const remove = vi.fn(async () => ({ error: null }));
    const client = makeFakeSupabase({
      tableQueues: {
        strength_exercises: [
          { data: { code: "sentadilla_trasera" }, error: null },
          { data: null, error: null },
        ],
      },
      storage: {
        list: vi.fn(async () => ({ data: [{ name: "media.jpg" }], error: null })),
        remove,
      },
    });
    supabaseRef.client = client;

    const res = await removeGymExerciseMedia(1);
    expect(res.ok).toBe(true);
    expect(remove).toHaveBeenCalledWith(["sentadilla_trasera/media.jpg"]);
  });

  it("ejercicio no encontrado da un mensaje claro", async () => {
    supabaseRef.client = makeFakeSupabase({
      tableQueues: { strength_exercises: [{ data: null, error: null }] },
    });
    const res = await removeGymExerciseMedia(999);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/no encontrado/i);
  });
});

/* -------------------------------------------------------------------------- */
/* getGymCatalogSnapshot — un error NO es un cero                              */
/* -------------------------------------------------------------------------- */

const FILA_EJEMPLO = {
  id: 1,
  code: "sentadilla_trasera",
  name: "Sentadilla trasera",
  pattern: "rodilla_dominante",
  priority: 1,
  equipment: "barra",
  regimen: "carga",
  phases: ["aa", "mxs"],
  note: null,
  media_url: null,
};

describe("getGymCatalogSnapshot", () => {
  it("cuenta el uso por ejercicio cuando la lectura va bien", async () => {
    supabaseRef.client = makeFakeSupabase({
      tableQueues: {
        strength_exercises: [{ data: [FILA_EJEMPLO], error: null }],
        strength_session_items: [
          { data: [{ exercise_id: 1 }, { exercise_id: 1 }, { exercise_id: 7 }], error: null },
        ],
        athletes: [
          {
            data: [
              {
                id: "a1",
                first_name: "Ana",
                last_name: "Ruiz",
                includes_gym: true,
                equipment_profile: { barra: true, pulsometro: true },
                body_weight_kg: 60,
                weekly_hours_target: 9,
                is_test: false,
              },
              {
                id: "a2",
                first_name: "Bea",
                last_name: null,
                includes_gym: false,
                equipment_profile: null,
                body_weight_kg: null,
                weekly_hours_target: null,
                is_test: false,
              },
            ],
            error: null,
          },
        ],
      },
    });

    const res = await getGymCatalogSnapshot();
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data!.uso).toEqual({ ok: true, valor: { porEjercicio: { 1: 2, 7: 1 }, total: 3 } });
    expect(res.data!.atletas.ok).toBe(true);
    if (!res.data!.atletas.ok) return;
    const at = res.data!.atletas.valor;
    expect(at.total).toBe(2);
    expect(at.conGimnasio).toBe(1);
    expect(at.conMaterialDeclarado).toBe(1);
    expect(at.gimnasio).toHaveLength(1);
    // `pulsometro` NO es material de gimnasio y no cuenta; `ninguno` entra siempre.
    expect(at.gimnasio[0]).toMatchObject({
      nombre: "Ana Ruiz",
      material: ["ninguno", "barra"],
      horasSemanales: 9,
    });
  });

  it("si falla la lectura del uso, lo dice — no devuelve cero", async () => {
    supabaseRef.client = makeFakeSupabase({
      tableQueues: {
        strength_exercises: [{ data: [FILA_EJEMPLO], error: null }],
        strength_session_items: [
          { data: null, error: { code: "42P01", message: 'relation "strength_session_items" does not exist' } },
        ],
        athletes: [{ data: [], error: null }],
      },
    });

    const res = await getGymCatalogSnapshot();
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data!.uso.ok).toBe(false);
    if (res.data!.uso.ok) return;
    expect(res.data!.uso.motivo).toMatch(/no está desplegada/i);
    // Y el catálogo NO se pierde por eso.
    expect(res.data!.ejercicios).toHaveLength(1);
  });

  it("si falla la lectura de atletas, el catálogo y el uso siguen llegando", async () => {
    supabaseRef.client = makeFakeSupabase({
      tableQueues: {
        strength_exercises: [{ data: [FILA_EJEMPLO], error: null }],
        strength_session_items: [{ data: [], error: null }],
        athletes: [{ data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } }],
      },
    });

    const res = await getGymCatalogSnapshot();
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data!.ejercicios).toHaveLength(1);
    expect(res.data!.uso).toEqual({ ok: true, valor: { porEjercicio: {}, total: 0 } });
    expect(res.data!.atletas.ok).toBe(false);
  });

  it("si falla la lectura del catálogo, falla entero — no se sirve media pantalla", async () => {
    supabaseRef.client = makeFakeSupabase({
      tableQueues: {
        strength_exercises: [{ data: null, error: { code: "57014", message: "timeout" } }],
      },
    });
    const res = await getGymCatalogSnapshot();
    expect(res.ok).toBe(false);
  });

  it("un atleta con gimnasio y sin material declarado sale con material null, no con lista vacía", async () => {
    supabaseRef.client = makeFakeSupabase({
      tableQueues: {
        strength_exercises: [{ data: [FILA_EJEMPLO], error: null }],
        strength_session_items: [{ data: [], error: null }],
        athletes: [
          {
            data: [
              {
                id: "a1",
                first_name: "Sin",
                last_name: "Material",
                includes_gym: true,
                equipment_profile: { rodillo: true },
                body_weight_kg: null,
                weekly_hours_target: 6,
                is_test: true,
              },
            ],
            error: null,
          },
        ],
      },
    });
    const res = await getGymCatalogSnapshot();
    expect(res.ok).toBe(true);
    if (!res.ok || !res.data!.atletas.ok) return;
    // `null` = sin restricción = lo que asume el motor. `[]` sería «solo peso
    // corporal», que es otra cosa muy distinta.
    expect(res.data!.atletas.valor.gimnasio[0]!.material).toBeNull();
    expect(res.data!.atletas.valor.conMaterialDeclarado).toBe(0);
  });
});
