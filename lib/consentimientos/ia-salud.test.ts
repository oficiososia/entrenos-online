/**
 * El filtro de salud hacia la IA (R-01, «consentimiento de IA aparte»). Estos
 * tests FALLAN si un dato de salud sale sin los dos consentimientos en «sí»:
 *   · la regla pura (`iaPuedeVerSalud`, `permisoSaludIA`, `saludParaLaIA`);
 *   · el copiloto: `get_athlete_profile` con un atleta lleno de salud
 *     (lesión con nota, peso, ciclo) sin consentimiento → nada de eso en lo
 *     que devuelve la tool; con consentimiento → sí;
 *   · el borrador de mensajes: RPE, sensación y nota fuera del prompt.
 * Sin red y sin LLM: cliente de Supabase falso.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 60_000 });

import { AVISO_SIN_SALUD, CAMPOS_DE_SALUD, permisoSaludIA, saludParaLaIA, SIN_PERMISO_NO_COMPROBADO } from "./ia-salud";
import { estadoDeConsentimientos, iaPuedeVerSalud, obligatoriosQueFaltan, textoDe, VERSIONES, type FilaDeConsentimiento } from "./textos";

const fila = (tipo: string, otorgado: boolean, en = "2026-11-10T10:00:00Z", version = "v-1"): FilaDeConsentimiento => ({
  tipo,
  otorgado,
  version,
  en,
});

describe("la regla", () => {
  it("solo con salud E ia_salud en «sí»; lo demás es NO (falla cerrado)", () => {
    const casos: Array<[FilaDeConsentimiento[] | null, boolean]> = [
      [null, false],
      [[], false],
      [[fila("salud", true)], false],
      [[fila("ia_salud", true)], false],
      [[fila("salud", false), fila("ia_salud", true)], false],
      [[fila("salud", true), fila("ia_salud", false)], false],
      [[fila("salud", true), fila("ia_salud", true)], true],
      // Retirado después: manda la última.
      [[fila("salud", true), fila("ia_salud", true), fila("ia_salud", false, "2026-11-11T10:00:00Z")], false],
    ];
    for (const [filas, esperado] of casos) {
      expect(permisoSaludIA(filas).permitido).toBe(esperado);
      if (filas) expect(iaPuedeVerSalud(estadoDeConsentimientos(filas))).toBe(esperado);
    }
    expect(permisoSaludIA(null)).toEqual(SIN_PERMISO_NO_COMPROBADO);
  });

  it("sin permiso, TODOS los campos de salud salen a null; con permiso, tal cual", () => {
    const todo = { lesiones: [{ x: 1 }], body_weight_kg: 61, menstrual_cycle_tracking: true, rpe: 8, feeling: "mal", note: "me duele", pulso: 172 };
    expect(Object.keys(todo).sort()).toEqual([...CAMPOS_DE_SALUD].sort());
    const fuera = saludParaLaIA({ permitido: false, motivo: "sin_consentimiento" }, todo);
    for (const k of CAMPOS_DE_SALUD) expect(fuera[k]).toBeNull();
    expect(saludParaLaIA({ permitido: true, motivo: "consentido" }, todo)).toEqual(todo);
  });

  it("al entrar se piden los obligatorios que faltan o cambiaron de texto; un «no» suyo a la salud no se le insiste", () => {
    const vigente = (t: "terminos" | "salud") => fila(t, true, "2026-11-10T10:00:00Z", VERSIONES[t]);
    expect(obligatoriosQueFaltan(estadoDeConsentimientos([]))).toEqual(["terminos", "salud"]);
    expect(obligatoriosQueFaltan(estadoDeConsentimientos([vigente("terminos"), vigente("salud")]))).toEqual([]);
    expect(obligatoriosQueFaltan(estadoDeConsentimientos([vigente("terminos"), fila("salud", true, "x", "salud-2026-10-24.1")]))).toEqual(["salud"]);
    expect(obligatoriosQueFaltan(estadoDeConsentimientos([vigente("terminos"), fila("salud", false)]))).toEqual([]);
    expect(obligatoriosQueFaltan(estadoDeConsentimientos([fila("terminos", false), vigente("salud")]))).toEqual(["terminos"]);
  });

  it("el de IA nombra a los proveedores, que es opcional y retirable; el de salud lista lo que cubre", () => {
    const ia = textoDe("ia_salud");
    for (const t of ["OpenAI", "Anthropic", "EE. UU.", "la app funciona igual", "Ajustes"]) expect(ia).toContain(t);
    const salud = textoDe("salud");
    for (const t of ["lesiones", "dolor", "peso", "ciclo menstrual", "notas de salud", "esfuerzo", "pulso", "retirar"]) expect(salud).toContain(t);
    expect(textoDe("salud", true)).toContain("tutor");
  });
});

/* ── El copiloto y el borrador, de punta a punta (sin red) ─────────────────── */

const ATLETA = "10000000-0000-0000-0000-000000000001";
const NOTA_LESION = "Rotura fibrilar del gemelo, le duele al subir";
const NOTA_SESION = "Me dolía la rodilla desde el km 3";

const estado = vi.hoisted(() => ({ consentimientos: [] as Array<Record<string, unknown>> }));

function clienteFalso() {
  const tablas: Record<string, () => unknown> = {
    athletes: () => ({
      id: ATLETA,
      first_name: "Ana",
      last_name: "Ruiz",
      email: "ana@example.com",
      birthdate: "1990-01-01",
      athlete_coach_notes: null,
      available_days: [1, 3, 5],
      weekly_hours_target: 8,
      min_weekly_hours: null,
      max_weekly_hours: null,
      modality: "triathlon",
      includes_gym: false,
      is_active: true,
      gender: "female",
      menstrual_cycle_tracking: true,
      body_weight_kg: 61.5,
      performance_limiter_swim: null,
      performance_limiter_bike: null,
      performance_limiter_run: null,
      recovery_cycle_weeks: 3,
      athlete_discipline_levels: [],
      equipment_profile: { rodillo: true },
    }),
    athlete_injuries: () => [
      {
        id: "les-1",
        athlete_id: ATLETA,
        body_zone: "gemelo_soleo",
        side: "izq",
        status: "activa",
        severity: "moderada",
        title: null,
        notes: NOTA_LESION,
        started_on: "2026-11-01",
        resolved_on: null,
        source: "coach",
        created_at: "",
        updated_at: "",
      },
    ],
    injury_stages: () => [],
    consentimientos_vigentes: () => estado.consentimientos,
  };
  return {
    from(tabla: string) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const b: any = {};
      for (const m of ["select", "eq", "in", "order", "limit", "gte", "lte"]) b[m] = () => b;
      const r = () => ({ data: (tablas[tabla] ?? (() => []))(), error: null });
      b.maybeSingle = () => Promise.resolve(r());
      b.single = () => Promise.resolve(r());
      b.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(r()).then(ok, ko);
      return b;
    },
    rpc: () => Promise.resolve({ data: null, error: null }),
  };
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => clienteFalso() }));
vi.mock("@/lib/auth", () => ({
  requireCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireCoachPage: vi.fn(async () => ({ id: "coach-1" })),
  getCurrentCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireUser: vi.fn(async () => ({ id: "coach-1" })),
}));
vi.mock("@/lib/periodization/ctl-de-hoy", () => ({ ctlAnclaDeHoy: async () => 42 }));
vi.mock("@/lib/grupos/pertenencia", async (orig) => ({
  ...(await orig<typeof import("@/lib/grupos/pertenencia")>()),
  fetchPertenencia: async () => null,
}));
vi.mock("@/lib/athletes/tecnica-natacion-queries", () => ({
  leerTecnicaNatacion: async () => ({ estado: "sin_columna" }),
  tecnicaOVacia: () => null,
}));
vi.mock("@/lib/athletes/piscina-natacion-queries", () => ({
  leerPiscinaNatacion: async () => ({ estado: "sin_columna" }),
}));
vi.mock("@/lib/carreras/leer-carreras", async (orig) => ({
  ...(await orig<typeof import("@/lib/carreras/leer-carreras")>()),
  leerObjetivosEfectivos: async () => ({ data: [], error: null }),
}));
vi.mock("@/lib/actividades/metrics-sql", () => ({ getAthletePmcCompleto: async () => null }));

const llamadasAlModelo = vi.hoisted(() => [] as Array<{ prompt: string }>);
vi.mock("@/lib/ai/generate-object-guarded", async (orig) => ({
  ...(await orig<typeof import("@/lib/ai/generate-object-guarded")>()),
  generateTextGuarded: vi.fn(async (args: { prompt: string }) => {
    llamadasAlModelo.push(args);
    return { text: "Borrador.", usage: {} };
  }),
}));
vi.mock("@/lib/ai/usage-recorder", () => ({ recordAiUsage: vi.fn(async () => undefined) }));

async function perfil(): Promise<string> {
  const { chatTools } = await import("@/lib/ai/tools");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r = await (chatTools.get_athlete_profile as any).execute({ athlete_id: ATLETA }, { toolCallId: "t", messages: [] });
  return JSON.stringify(r);
}

const CONSENTIDO = [
  { tipo: "salud", otorgado: true, version: VERSIONES.salud, en: "2026-11-10T10:00:00Z" },
  { tipo: "ia_salud", otorgado: true, version: VERSIONES.ia_salud, en: "2026-11-10T10:00:00Z" },
];

describe("get_athlete_profile (copiloto)", () => {
  beforeEach(() => {
    estado.consentimientos = [];
  });

  it("SIN consentimiento de IA: ni lesiones, ni su nota, ni peso, ni ciclo; sí el aviso y lo que no es salud", async () => {
    estado.consentimientos = [CONSENTIDO[0]!]; // salud sí, IA no consta
    const salida = await perfil();
    expect(salida).not.toContain(NOTA_LESION);
    expect(salida).not.toMatch(/gemelo/i);
    expect(salida).not.toContain("61.5");
    expect(salida).toContain('"menstrual_cycle_tracking":null');
    expect(salida).toContain('"body_weight_kg":null');
    expect(salida).toContain(AVISO_SIN_SALUD.slice(0, 40));
    expect(salida).toContain('"weekly_hours_target"');
    expect(salida).toMatch(/rodillo/i);
  });

  it("con los dos consentimientos, la salud sí viaja", async () => {
    estado.consentimientos = CONSENTIDO;
    const salida = await perfil();
    expect(salida).toContain(NOTA_LESION);
    expect(salida).toContain("61.5");
    expect(salida).toContain('"menstrual_cycle_tracking":true');
  });

  it("si la tabla de consentimientos falla, NO viaja (falla cerrado)", async () => {
    estado.consentimientos = null as unknown as never[];
    const { leerPermisoSaludIA } = await import("./ia-salud-queries");
    const roto = { from: () => ({ select: () => ({ eq: async () => ({ data: null, error: { code: "42P01", message: "no existe" } }) }) }) };
    expect((await leerPermisoSaludIA(roto, ATLETA)).permitido).toBe(false);
  });
});

describe("borrador de mensajes", () => {
  const cita = { assignmentId: "as-1", title: "Rodaje Z2", scheduledDate: "2026-11-09", rpe: 9, feeling: "bad", note: NOTA_SESION };

  beforeEach(() => {
    llamadasAlModelo.length = 0;
  });

  it("SIN consentimiento: el prompt que llega al modelo no lleva RPE, sensación ni nota", async () => {
    estado.consentimientos = [];
    const { draftCoachReply } = await import("@/lib/ai/messages/draft");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await draftCoachReply(clienteFalso() as any, { athleteId: ATLETA, athleteName: "Ana", messages: [], citation: cita as any });
    const prompt = llamadasAlModelo[0]!.prompt;
    expect(prompt).not.toContain(NOTA_SESION);
    expect(prompt).not.toMatch(/RPE reportado/);
    expect(prompt).not.toMatch(/Sensación reportada/);
    expect(prompt).toMatch(/no ha autorizado/);
  });

  it("con consentimiento, sí", async () => {
    estado.consentimientos = CONSENTIDO;
    const { draftCoachReply } = await import("@/lib/ai/messages/draft");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await draftCoachReply(clienteFalso() as any, { athleteId: ATLETA, athleteName: "Ana", messages: [], citation: cita as any });
    const prompt = llamadasAlModelo[0]!.prompt;
    expect(prompt).toContain(NOTA_SESION);
    expect(prompt).toMatch(/RPE reportado por el atleta: 9/);
  });
});
