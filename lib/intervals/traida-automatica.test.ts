import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  actividadesDelWebhook,
  cargasParaGuardar,
  detalleSinSesion,
  filasParaGuardar,
  idsConPicos,
  pasadaDelCron,
  procesarWebhook,
  secretoValido,
  traerDelAtletaSinSesion,
  trazaSinSesion,
} from "./traida-automatica";
import { deActividadIcu } from "./activities";

/**
 * La traída SIN sesión (cron y webhook): todo pasa por las RPC con secreto
 * (`icu_traida_*`). Aquí un cliente falso que solo sabe `rpc` y apunta lo que
 * se le pide, y una API de intervals.icu falsa. Ids INVENTADOS.
 */

const SECRETO = "secreto-de-prueba";
const CLAVE = { kind: "coach-key" as const, apiKey: "clave-de-prueba" };
const HOY = new Date("2026-10-24T12:00:00Z");

const raw = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  start_date_local: "2026-10-23T07:00:00",
  type: "Run",
  source: "GARMIN_CONNECT",
  moving_time: 3000,
  icu_training_load: 50,
  icu_hr_zones: [130, 150, 170],
  icu_hr_zone_times: [600, 1800, 600],
  ...extra,
});

interface Llamada {
  fn: string;
  args: Record<string, unknown>;
}

function clienteRpc(opts: {
  atletas?: Array<{ athlete_id: string; icu_athlete_id: string }>;
  turnoLibre?: boolean;
  resolver?: Record<string, string>;
  guardarFallaPara?: string;
  /** Lo que devuelve `icu_traida_contexto_carga` (sin esto, la RPC «no existe»). */
  contexto?: Record<string, unknown>;
  /** Las que ya estaban (`icu_traida_conocidas`). Sin esto, la migración 20261228100000 no está. */
  conocidas?: string[];
} = {}) {
  const llamadas: Llamada[] = [];
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    llamadas.push({ fn, args });
    if (args.p_secret !== SECRETO) return { data: null, error: { message: "unauthorized" } };
    switch (fn) {
      case "icu_traida_turno":
        return { data: args.p_soltar ? true : (opts.turnoLibre ?? true), error: null };
      case "icu_traida_atletas":
        return { data: opts.atletas ?? [], error: null };
      case "icu_traida_resolver":
        return { data: opts.resolver?.[String(args.p_icu_athlete_id)] ?? null, error: null };
      case "icu_traida_contexto_carga":
        if (!opts.contexto) return { data: null, error: { message: `rpc desconocida ${fn}` } };
        return { data: opts.contexto, error: null };
      case "icu_traida_conocidas":
        if (!opts.conocidas) return { data: null, error: { code: "PGRST202", message: "no existe" } };
        return { data: (args.p_ids as string[]).filter((x) => opts.conocidas!.includes(x)), error: null };
      case "icu_traida_estado_guardar":
        return opts.conocidas ? { data: null, error: null } : { data: null, error: { code: "PGRST202", message: "no existe" } };
      case "icu_traida_carga":
        return { data: (args.p_cargas as unknown[]).length, error: null };
      case "icu_traida_guardar":
        if (args.p_athlete_id === opts.guardarFallaPara) return { data: null, error: { message: "caída" } };
        return { data: (args.p_filas as unknown[]).length, error: null };
      default:
        return { data: null, error: { message: `rpc desconocida ${fn}` } };
    }
  };
  return { supabase: { rpc } as never, llamadas };
}

/** Su API: la lista por atleta (por el id de la URL) y una actividad suelta. */
function api(porAtleta: Record<string, unknown[] | number>, sueltas: Record<string, unknown> = {}): typeof fetch {
  return (async (url: string | URL) => {
    const u = String(url);
    const m = /\/athlete\/([^/]+)\/activities/.exec(u);
    if (m) {
      const v = porAtleta[decodeURIComponent(m[1])];
      if (typeof v === "number") return new Response("no", { status: v });
      return new Response(JSON.stringify(v ?? []), { status: 200 });
    }
    const a = /\/activity\/([^/?]+)$/.exec(u);
    if (a && sueltas[a[1]]) return new Response(JSON.stringify(sueltas[a[1]]), { status: 200 });
    return new Response("no", { status: 404 });
  }) as typeof fetch;
}

beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

describe("las piezas puras", () => {
  it("secretoValido: igual solo si es idéntico; vacío nunca vale", () => {
    expect(secretoValido("abc", "abc")).toBe(true);
    expect(secretoValido("abc", "abd")).toBe(false);
    expect(secretoValido("abc", "abcd")).toBe(false);
    expect(secretoValido("", "")).toBe(false);
    expect(secretoValido(null, "abc")).toBe(false);
    expect(secretoValido("abc", undefined)).toBe(false);
  });

  it("filasParaGuardar: la fila con sus columnas nuevas, y las zonas aparte", () => {
    const t = deActividadIcu(raw("i1"), "a1")!;
    const { filas, zonas } = filasParaGuardar([t]);
    expect(filas[0]).toMatchObject({ id: "i1", athlete_id: "a1", training_load: 50, type: "Run" });
    expect(filas[0]).not.toHaveProperty("strava_id");
    expect(zonas).toEqual([expect.objectContaining({ activity_id: "i1", hr_zone_buckets: expect.any(Array) })]);
  });

  it("actividadesDelWebhook: solo los eventos de actividad, una vez por actividad", () => {
    const r = actividadesDelWebhook({
      secret: "x",
      events: [
        { athlete_id: "i9", type: "ACTIVITY_UPLOADED", activity: raw("i100") },
        { athlete_id: "i9", type: "ACTIVITY_ANALYZED", activity: raw("i100") },
        { athlete_id: "i9", type: "CALENDAR_UPDATED", events: [] },
        { athlete_id: "i9", type: "ACTIVITY_ANALYZED", activity: { id: "i101" } },
        { type: "ACTIVITY_UPLOADED", activity: raw("i102") },
      ],
    });
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ icuAthleteId: "i9", actividadId: "i100" });
    expect(r[0].actividad).not.toBeNull();
    // Vino sin datos (sin fecha): hay que pedirla.
    expect(r[1]).toMatchObject({ actividadId: "i101", actividad: null });
    expect(actividadesDelWebhook({})).toEqual([]);
  });
});

describe("traerDelAtletaSinSesion", () => {
  it("trae, descarta lo de Strava y guarda por la RPC con el secreto y el atleta", async () => {
    const { supabase, llamadas } = clienteRpc();
    const r = await traerDelAtletaSinSesion({
      supabase,
      secreto: SECRETO,
      athleteId: "a1",
      icuAthleteId: "i9",
      credential: CLAVE,
      hoy: HOY,
      fetchImpl: api({ i9: [raw("i1"), raw("i2", { source: "STRAVA" })] }),
    });
    expect(r).toEqual({
      athleteId: "a1", ok: true, resultado: "importadas", recibidas: 2, deStrava: 1, guardadas: 1, nuevas: 1, ids: ["i1"], conDetalle: 0, conCarga: 0,
    });
    const g = llamadas.find((l) => l.fn === "icu_traida_guardar")!;
    expect(g.args.p_athlete_id).toBe("a1");
    expect((g.args.p_filas as Array<{ id: string }>).map((f) => f.id)).toEqual(["i1"]);
  });

  it("al acabar mide sus segmentos (después de la carga), y si eso falla la traída no", async () => {
    // El cliente de prueba no conoce `icu_traida_segmentos`: contesta con error, como una base caída.
    const { supabase, llamadas } = clienteRpc();
    const r = await traerDelAtletaSinSesion({
      supabase, secreto: SECRETO, athleteId: "a1", icuAthleteId: "i9", credential: CLAVE, hoy: HOY, fetchImpl: api({ i9: [raw("i1")] }),
    });
    expect(r).toMatchObject({ ok: true, guardadas: 1 });
    const orden = llamadas.map((l) => l.fn);
    expect(orden.slice(-2)).toEqual(["icu_traida_segmentos", "icu_traida_estado_guardar"]);
    expect(orden.indexOf("icu_traida_segmentos")).toBeGreaterThan(orden.indexOf("icu_traida_contexto_carga"));
    expect(llamadas.at(-2)!.args).toEqual({ p_secret: SECRETO, p_athlete_id: "a1" });
  });

  it("un fallo de su API o de la base sale como resultado, sin lanzar", async () => {
    const { supabase } = clienteRpc({ guardarFallaPara: "a1" });
    const deApi = await traerDelAtletaSinSesion({
      supabase, secreto: SECRETO, athleteId: "a1", icuAthleteId: "i9", credential: CLAVE, hoy: HOY, fetchImpl: api({ i9: 403 }),
    });
    expect(deApi).toMatchObject({ ok: false, resultado: "permiso_rechazado", http: 403, motivo: expect.stringContaining("intervals.icu") });
    const deBase = await traerDelAtletaSinSesion({
      supabase, secreto: SECRETO, athleteId: "a1", icuAthleteId: "i9", credential: CLAVE, hoy: HOY, fetchImpl: api({ i9: [raw("i1")] }),
    });
    expect(deBase).toMatchObject({ ok: false, resultado: "error_nexo", motivo: expect.stringContaining("base") });
  });

  it.each([
    ["importadas, y cuenta solo las que no estaban", [raw("i1"), raw("i2"), raw("i3")], "importadas", 2],
    ["nada nuevo: las que llegan ya estaban", [raw("i1")], "nada_nuevo", 0],
    ["nada nuevo: no llega ninguna", [], "nada_nuevo", 0],
    ["permiso rechazado con un 401", 401, "permiso_rechazado", undefined],
    ["permiso rechazado con un 403", 403, "permiso_rechazado", undefined],
    ["fallo de intervals.icu con un 500", 500, "error_proveedor", undefined],
    ["fallo de intervals.icu con un 429", 429, "error_proveedor", undefined],
  ])("dice y apunta su resultado: %s", async (_, respuesta, resultado, nuevas) => {
    const { supabase, llamadas } = clienteRpc({ conocidas: ["i1"] });
    const r = await traerDelAtletaSinSesion({
      supabase, secreto: SECRETO, athleteId: "a1", icuAthleteId: "i9", credential: CLAVE, hoy: HOY, conDetalle: false, fetchImpl: api({ i9: respuesta }),
    });
    expect(r.resultado).toBe(resultado);
    expect(r.ok ? r.nuevas : undefined).toBe(nuevas);
    expect(llamadas.filter((l) => l.fn === "icu_traida_estado_guardar").map((l) => l.args)).toEqual([
      { p_secret: SECRETO, p_athlete_id: "a1", p_resultado: resultado },
    ]);
  });
});

describe("pasadaDelCron", () => {
  it("con `permisoDe`, a cada atleta con SU token; sin token no se le trae (revisión 20-dic)", async () => {
    const { supabase, llamadas } = clienteRpc({
      atletas: [
        { athlete_id: "a1", icu_athlete_id: "i9" },
        { athlete_id: "a2", icu_athlete_id: "i8" },
        { athlete_id: "a3", icu_athlete_id: "i7" },
      ],
    });
    const auths: string[] = [];
    const base = api({ i9: [raw("i1")], i8: [raw("i2")] });
    const fetchImpl = (async (url: string | URL, init?: RequestInit) => {
      auths.push(String(new Headers(init?.headers).get("authorization")));
      return base(url, init);
    }) as typeof fetch;
    const r = await pasadaDelCron({
      supabase,
      secreto: SECRETO,
      credential: CLAVE,
      permisoDe: async (id) =>
        id === "a1" ? { estado: "ok", credential: { kind: "athlete-token", accessToken: "tok-a1" } } : id === "a2" ? { estado: "sin_permiso" } : { estado: "error" },
      hoy: HOY,
      fetchImpl,
      emparejar: async () => ({ ok: true, atletas: [] }) as never,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.atletas).toEqual([
      expect.objectContaining({ athleteId: "a1", ok: true }),
      { athleteId: "a2", ok: false, resultado: "sin_permiso", motivo: "sin_permiso" },
      // No haber podido leer su permiso no es que no lo haya dado.
      { athleteId: "a3", ok: false, resultado: "error_nexo", motivo: "error_nexo" },
    ]);
    const apuntados = llamadas.filter((l) => l.fn === "icu_traida_estado_guardar").map((l) => [l.args.p_athlete_id, l.args.p_resultado]);
    expect(apuntados).toEqual([["a1", "importadas"], ["a2", "sin_permiso"], ["a3", "error_nexo"]]);
    expect(auths.length).toBeGreaterThan(0);
    expect(auths.every((a) => a === "Bearer tok-a1")).toBe(true);
  });

  it("todos los emparejados; uno que falla no tumba a los demás; suelta el turno", async () => {
    const { supabase, llamadas } = clienteRpc({
      atletas: [
        { athlete_id: "a1", icu_athlete_id: "i9" },
        { athlete_id: "a2", icu_athlete_id: "i8" },
        { athlete_id: "a3", icu_athlete_id: "i7" },
      ],
    });
    const r = await pasadaDelCron({
      supabase,
      secreto: SECRETO,
      credential: CLAVE,
      hoy: HOY,
      fetchImpl: api({ i9: [raw("i1")], i8: 500, i7: [raw("i3"), raw("i4")] }),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.atletas.map((a) => [a.athleteId, a.ok])).toEqual([["a1", true], ["a2", false], ["a3", true]]);
    expect(llamadas.at(-1)).toMatchObject({ fn: "icu_traida_turno", args: { p_soltar: true } });
  });

  it("en los registros van el atleta y el código, nunca lo que contesta su API", async () => {
    const registro = vi.mocked(console.error);
    const { supabase } = clienteRpc({ atletas: [{ athlete_id: "a1", icu_athlete_id: "i9" }], conocidas: [] });
    const fetchImpl = (async () => new Response("detalle privado del atleta", { status: 500 })) as unknown as typeof fetch;
    await pasadaDelCron({ supabase, secreto: SECRETO, credential: CLAVE, hoy: HOY, fetchImpl });
    const dicho = registro.mock.calls.flat().map(String).join(" ");
    expect(dicho).toContain("a1 error_proveedor 500");
    expect(dicho).not.toMatch(/privado|clave-de-prueba|secreto-de-prueba/);
  });

  it("con el turno ocupado no hace nada (dos pasadas no se pisan)", async () => {
    const { supabase, llamadas } = clienteRpc({ turnoLibre: false, atletas: [{ athlete_id: "a1", icu_athlete_id: "i9" }] });
    const r = await pasadaDelCron({ supabase, secreto: SECRETO, credential: CLAVE, hoy: HOY, fetchImpl: api({}) });
    expect(r).toMatchObject({ ok: false, motivo: "ocupado" });
    expect(llamadas.some((l) => l.fn === "icu_traida_atletas")).toBe(false);
  });

  it("antes de traer, empareja a los pendientes con la clave del entrenador, y un fallo al emparejar no impide traer", async () => {
    const { supabase, llamadas } = clienteRpc({ atletas: [{ athlete_id: "a1", icu_athlete_id: "i9" }] });
    const orden: string[] = [];
    const emparejar = vi.fn(async (args: { apiKey: string }) => {
      orden.push(`emparejar:${args.apiKey}:${llamadas.some((l) => l.fn === "icu_traida_atletas")}`);
      return { ok: true as const, atletas: [{ athleteId: "a2", desenlace: "emparejado" as const, entry: { id: "i8", name: null, email: null }, flags: null, plataformas: false }], roster: [] };
    });
    const r = await pasadaDelCron({ supabase, secreto: SECRETO, credential: CLAVE, hoy: HOY, fetchImpl: api({ i9: [] }), emparejar });
    expect(orden).toEqual(["emparejar:clave-de-prueba:false"]);
    expect(r).toMatchObject({ ok: true, emparejados: 1 });

    const fallo = vi.fn(async () => ({ ok: false as const, motivo: "base" as const }));
    const r2 = await pasadaDelCron({ supabase: clienteRpc({ atletas: [{ athlete_id: "a1", icu_athlete_id: "i9" }] }).supabase, secreto: SECRETO, credential: CLAVE, hoy: HOY, fetchImpl: api({ i9: [] }), emparejar: fallo });
    expect(r2).toMatchObject({ ok: true, emparejados: 0 });
    if (r2.ok) expect(r2.atletas).toHaveLength(1);
  });

  it("con un secreto que la base no reconoce, falla sin traer nada", async () => {
    const { supabase, llamadas } = clienteRpc();
    const r = await pasadaDelCron({ supabase, secreto: "otro", credential: CLAVE, hoy: HOY, fetchImpl: api({}) });
    expect(r).toMatchObject({ ok: false, motivo: "base" });
    expect(llamadas.some((l) => l.fn === "icu_traida_guardar")).toBe(false);
  });
});

describe("procesarWebhook", () => {
  it("guarda la actividad que viene dentro; pide la que viene sin datos; ignora lo de Strava y al atleta desconocido", async () => {
    const { supabase, llamadas } = clienteRpc({ resolver: { i9: "a1" } });
    const r = await procesarWebhook({
      supabase,
      secreto: SECRETO,
      credential: CLAVE,
      fetchImpl: api({}, { i101: raw("i101") }),
      cuerpo: {
        secret: "lo-de-ellos",
        events: [
          { athlete_id: "i9", type: "ACTIVITY_UPLOADED", activity: raw("i100") },
          { athlete_id: "i9", type: "ACTIVITY_ANALYZED", activity: { id: "i101" } },
          { athlete_id: "i9", type: "ACTIVITY_UPLOADED", activity: raw("i102", { source: "STRAVA" }) },
          { athlete_id: "i5", type: "ACTIVITY_UPLOADED", activity: raw("i103") },
        ],
      },
    });
    expect(r).toEqual([
      { actividadId: "i100", ok: true },
      { actividadId: "i101", ok: true },
      { actividadId: "i102", ok: true, motivo: "de Strava: no se guarda" },
      { actividadId: "i103", ok: false, motivo: "atleta desconocido" },
    ]);
    const guardadas = llamadas
      .filter((l) => l.fn === "icu_traida_guardar")
      .flatMap((l) => (l.args.p_filas as Array<{ id: string }>).map((f) => f.id));
    expect(guardadas).toEqual(["i100", "i101"]);
  });

  it("el mismo webhook dos veces (sus reintentos) guarda lo mismo: idempotente por id", async () => {
    const { supabase, llamadas } = clienteRpc({ resolver: { i9: "a1" } });
    const cuerpo = { events: [{ athlete_id: "i9", type: "ACTIVITY_UPLOADED", activity: raw("i100") }] };
    await procesarWebhook({ supabase, secreto: SECRETO, credential: CLAVE, cuerpo });
    await procesarWebhook({ supabase, secreto: SECRETO, credential: CLAVE, cuerpo });
    const ids = llamadas.filter((l) => l.fn === "icu_traida_guardar").map((l) => (l.args.p_filas as Array<{ id: string }>)[0].id);
    expect(ids).toEqual(["i100", "i100"]);
  });
});

describe("detalleSinSesion (los streams de carreras y bicis, para los picos)", () => {
  const traida = (id: string, type: string, dia: string) =>
    deActividadIcu(raw(id, { type, start_date_local: `${dia}T07:00:00` }), "a1")!;

  function base(opts: { sinFuncion?: boolean; conStreams?: string[] } = {}) {
    const llamadas: Llamada[] = [];
    const rpc = async (fn: string, args: Record<string, unknown>) => {
      llamadas.push({ fn, args });
      if (fn === "icu_traida_sin_streams") {
        if (opts.sinFuncion) return { data: null, error: { code: "PGRST202", message: "Could not find the function public.icu_traida_sin_streams" } };
        return { data: (args.p_ids as string[]).filter((id) => !(opts.conStreams ?? []).includes(id)), error: null };
      }
      if (fn === "icu_traida_detalle") return { data: true, error: null };
      return { data: null, error: { message: `rpc desconocida ${fn}` } };
    };
    return { supabase: { rpc } as never, llamadas };
  }

  const pedidas: string[] = [];
  const apiDetalle = (async (url: string | URL) => {
    const u = String(url);
    pedidas.push(u);
    if (u.includes("/streams")) {
      return new Response(
        JSON.stringify([
          { type: "time", data: [0, 1, 2, 3] },
          { type: "velocity_smooth", data: [3, 3, 3, 3] },
          { type: "watts", data: [100, 250, 200, 150] },
        ]),
        { status: 200 },
      );
    }
    return new Response(JSON.stringify({ icu_intervals: [] }), { status: 200 });
  }) as typeof fetch;

  beforeEach(() => {
    pedidas.length = 0;
  });

  it("pide streams e intervalos SOLO de carreras y bicis sin streams, y los guarda por la RPC", async () => {
    const { supabase, llamadas } = base({ conStreams: ["i2"] });
    const n = await detalleSinSesion({
      supabase,
      secreto: SECRETO,
      athleteId: "a1",
      credential: CLAVE,
      fetchImpl: apiDetalle,
      traidas: [traida("i1", "Run", "2026-10-26"), traida("i2", "Ride", "2026-10-25"), traida("i3", "Swim", "2026-10-24")],
    });
    expect(n).toBe(1);
    // Dos llamadas por actividad (streams + intervalos), y solo de i1.
    expect(pedidas).toHaveLength(2);
    expect(pedidas.every((u) => u.includes("/activity/i1/"))).toBe(true);
    const g = llamadas.find((l) => l.fn === "icu_traida_detalle")!;
    expect(g.args).toMatchObject({ p_secret: SECRETO, p_athlete_id: "a1", p_activity_id: "i1", p_max_watts: 250 });
    expect(llamadas.find((l) => l.fn === "icu_traida_sin_streams")!.args.p_ids).toEqual(["i1", "i2"]);
  });

  it("sin la migración no gasta ni una llamada a su API", async () => {
    const { supabase } = base({ sinFuncion: true });
    const n = await detalleSinSesion({
      supabase,
      secreto: SECRETO,
      athleteId: "a1",
      credential: CLAVE,
      fetchImpl: apiDetalle,
      traidas: [traida("i1", "Run", "2026-10-26")],
    });
    expect(n).toBe(0);
    expect(pedidas).toHaveLength(0);
  });

  it("idsConPicos: carreras y bicis, de la más reciente a la más vieja", () => {
    expect(
      idsConPicos([traida("a", "Run", "2026-10-20"), traida("b", "Swim", "2026-10-26"), traida("c", "VirtualRide", "2026-10-25")]),
    ).toEqual(["c", "a"]);
  });
});

describe("la carga NUESTRA sin sesión (28-oct-2026)", () => {
  // Gonzalo, 26-oct: 46' de carrera a 4:40/km; su umbral 3:08/km desde el 21-oct.
  const carrera = raw("i201822434", { start_date_local: "2026-10-26T10:44:41", moving_time: 2751, distance: 9805, average_heartrate: 126, icu_training_load: 10 });
  const contexto = {
    actuales: { ftp_watts: 351, threshold_hr: 171, max_hr: 188, threshold_pace_s_per_km: 188, css_swim_s_per_100m: 69 },
    fotos: [
      { valid_from: "1900-01-01", ftp_watts: null, threshold_hr: 171, max_hr: 188, threshold_pace_s_per_km: null, css_swim_s_per_100m: null },
      { valid_from: "2026-10-21", ftp_watts: 351, threshold_hr: 171, max_hr: 188, threshold_pace_s_per_km: 188, css_swim_s_per_100m: 69 },
    ],
    temporadas: [],
    streams: {},
  };

  it("cargasParaGuardar: el rTSS con el umbral de SU día, nunca su carga (10)", () => {
    const [c] = cargasParaGuardar([deActividadIcu(carrera, "a1")!], contexto);
    // 2751 s a 280,6 s/km con umbral 188 → IF 0,670 → rTSS 34,3; Z1 → 45,9 min × 1 = 46 ECO.
    expect(c).toEqual({ id: "i201822434", tss: 34.3, if_factor: 0.67, eco: 46, carga_base: "pace·agregados", carga_motivo: null });
  });

  it("antes de la foto del 21-oct no había ritmo umbral: por pulso", () => {
    const vieja = raw("i1", { start_date_local: "2026-10-19T10:00:00", moving_time: 2418, distance: 8813, average_heartrate: 126 });
    const [c] = cargasParaGuardar([deActividadIcu(vieja, "a1")!], contexto);
    expect(c.carga_base).toBe("hr·agregados");
  });

  it("la traída la guarda por la RPC, después del detalle", async () => {
    const { supabase, llamadas } = clienteRpc({ contexto });
    const r = await traerDelAtletaSinSesion({
      supabase, secreto: SECRETO, athleteId: "a1", icuAthleteId: "i9", credential: CLAVE, hoy: HOY,
      fetchImpl: api({ i9: [carrera] }), conDetalle: false,
    });
    expect(r).toMatchObject({ ok: true, conCarga: 1 });
    const g = llamadas.find((l) => l.fn === "icu_traida_carga")!;
    expect(g.args).toMatchObject({ p_athlete_id: "a1", p_cargas: [expect.objectContaining({ id: "i201822434", tss: 34.3 })] });
  });
});

describe("trazaSinSesion (la traza resumida de lo recién traído)", () => {
  /** Diez minutos a 1 Hz hacia el noreste, con posición. */
  const conGps = () => {
    const t = Array.from({ length: 600 }, (_, i) => i);
    return {
      bucket_s: 1,
      sampled_at_s: t,
      lat: t.map((i) => 40.6 + i * 0.00005 + 0.0003 * Math.sin(i / 20)),
      lng: t.map((i) => -3.7 + i * 0.00004),
      distance: t.map((i) => i * 7),
      watts: t.map(() => 200),
    };
  };
  const fila = (id: string, extra: Record<string, unknown> = {}) => deActividadIcu(raw(id, extra), "a1")!.fila;

  function cliente(respuesta: { data: unknown; error: { code?: string; message: string } | null } = { data: true, error: null }) {
    const llamadas: Llamada[] = [];
    const rpc = async (fn: string, args: Record<string, unknown>) => {
      llamadas.push({ fn, args });
      return respuesta;
    };
    return { supabase: { rpc } as never, llamadas };
  }

  it("una salida con GPS se guarda por la RPC, con su polilínea, sus canales y su caja", async () => {
    const { supabase, llamadas } = cliente();
    const ok = await trazaSinSesion({ supabase, secreto: SECRETO, athleteId: "a1", actividad: fila("i7", { type: "Ride" }), streams: conGps() });
    expect(ok).toBe(true);
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0].fn).toBe("icu_traida_traza");
    expect(llamadas[0].args).toMatchObject({ p_secret: SECRETO, p_athlete_id: "a1", p_activity_id: "i7" });
    const traza = llamadas[0].args.p_traza as Record<string, unknown>;
    expect(traza).toMatchObject({ actividad_id: "i7", athlete_id: "a1", version: 1 });
    expect(Object.keys(traza.canales as object).sort()).toEqual(["d_m", "mov_s", "np4", "t_s", "trabajo_j"]);
    expect(traza.min_lat as number).toBeLessThan(traza.max_lat as number);
  });

  it("el rodillo, un mundo virtual y lo que no tiene GPS no se guardan (ni se llama a la base)", async () => {
    const { supabase, llamadas } = cliente();
    const base = { supabase, secreto: SECRETO, athleteId: "a1" };
    expect(await trazaSinSesion({ ...base, actividad: fila("i7", { type: "VirtualRide" }), streams: conGps() })).toBe(false);
    expect(await trazaSinSesion({ ...base, actividad: fila("i7", { type: "Ride", trainer: true }), streams: conGps() })).toBe(false);
    expect(await trazaSinSesion({ ...base, actividad: fila("i7"), streams: { bucket_s: 1, sampled_at_s: [0, 1, 2], watts: [1, 2, 3] } })).toBe(false);
    expect(await trazaSinSesion({ ...base, actividad: fila("i7"), streams: null })).toBe(false);
    expect(llamadas).toHaveLength(0);
  });

  it("sin la migración no se guarda y no es un error", async () => {
    const { supabase } = cliente({ data: null, error: { code: "PGRST202", message: "Could not find the function public.icu_traida_traza" } });
    expect(await trazaSinSesion({ supabase, secreto: SECRETO, athleteId: "a1", actividad: fila("i7"), streams: conGps() })).toBe(false);
    expect(console.error).not.toHaveBeenCalled();
  });
});
