// @vitest-environment node
// (el SDK de Anthropic se niega a crear un cliente en un entorno «de navegador» como jsdom)
import { describe, expect, it, vi } from "vitest";

const registrarError = vi.hoisted(() => vi.fn());
vi.mock("@/lib/errores-registro", () => ({ registrarError }));

import { claudeDeMentira } from "@/lib/ai/claude-de-mentira";
import type { CondicionMeteo } from "@/lib/meteo/tipos";

import MUESTRAS from "./carreras-de-muestra.json";
import type { ClimaDelInforme } from "./modelo";
import type { EstructuraDelInforme } from "./motor/preparar";
import type { Redactor } from "./motor/redaccion";
import { climaDeLasHoras, previsionDeLaSede } from "./prevision-de-la-sede";
import { costeDeLaProsa, redactorDelCron } from "./redactar-con-ia";
import { lectorDeLoEntregado, loEntregadoDe, pasadaDeLaD7, type DependenciasDeLaD7, type LoEntregado } from "./regenerar-d7";

const SEVILLA = { id: "cat-1", lat: 37.39, lon: -5.99, ...(MUESTRAS as Array<Record<string, unknown>>)[0]! };

const PREVISION: ClimaDelInforme = { origen: "prevision", aire_max_c: 24, aire_min_c: 12, agua_c: null, humedad_pct: 60, viento_kmh: 12, wbgt_c: 21, consultado_at: "2027-02-14T05:15:00Z", fuente: "Open-Meteo" };

const SECRETO = "s".repeat(24);
const AHORA = new Date("2027-02-14T05:15:00Z");

function cliente(
  filas: unknown[],
  opciones: { catalogo?: Record<string, unknown> | null; error?: { code?: string; message: string } | null; entorno?: unknown[] | null; fallos?: Record<string, string>; contexto?: unknown } = {},
) {
  const { catalogo = SEVILLA, error = null, entorno = null, fallos = {}, contexto = null } = opciones;
  const rpc = vi.fn<(fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message: string } | null }>>(async (fn) => {
    if (fallos[fn]) return { data: null, error: { code: "55000", message: `${fn}: ${fallos[fn]}` } };
    if (fn === "informes_carrera_para_regenerar") return { data: error ? null : filas, error };
    if (fn === "informe_version_abrir" || fn === "informe_version_guardar" || fn === "informe_aprobar_previa") return { data: 2, error: null };
    if (fn === "informe_entregar") return { data: "ent-1", error: null };
    if (fn === "informe_d7_contexto") return { data: contexto, error: null };
    return { data: true, error: null };
  });
  const from = vi.fn((tabla: string) => {
    if (tabla === "carreras_entorno") {
      const e = { select: () => e, eq: () => e, order: () => e, limit: async () => ({ data: entorno, error: entorno ? null : { code: "42P01", message: 'relation "carreras_entorno" does not exist' } }) };
      return e;
    }
    const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: catalogo, error: null }) };
    return q;
  });
  const llamada = (fn: string) => rpc.mock.calls.find(([f]) => f === fn)?.[1];
  const hubo = (fn: string) => rpc.mock.calls.some(([f]) => f === fn);
  const orden = () => rpc.mock.calls.map(([f]) => f);
  return { c: { rpc, from } as unknown as DependenciasDeLaD7["cliente"], llamada, hubo, orden };
}

const FILA = {
  id: "inf-1",
  version: 1,
  athlete_id: "at-1",
  peticion_id: null,
  catalogo_id: "cat-1",
  carrera_id: null,
  fecha_carrera: "2027-02-21",
  entradas: { respuestas: { marca_distancia: "media", marca_s: 6300 }, atleta: { adulto: true } },
};

const dep = (c: DependenciasDeLaD7["cliente"], resto: Partial<DependenciasDeLaD7> = {}): DependenciasDeLaD7 => ({
  cliente: c,
  secreto: SECRETO,
  ahora: AHORA,
  prevision: async () => PREVISION,
  redactor: null,
  coste: () => null,
  ...resto,
});

/** Lo que el cron guarda con estas entradas: hace de «lo entregado» idéntico (no cambia nada material). */
async function estructuraDeLaD7(): Promise<EstructuraDelInforme> {
  const { c, llamada } = cliente([FILA]);
  await pasadaDeLaD7(dep(c));
  const k = llamada("informe_version_guardar")!.p_contenido as EstructuraDelInforme;
  return { entradas: k.entradas, entradas_ia: k.entradas_ia, cifras: k.cifras, secciones: k.secciones };
}

const NOTA = { id: "0b8f5a3e-1c2d-4e5f-8a9b-0c1d2e3f4a5b", ruta: "nota.cabecera", despues: "Sal tranquila y disfruta.", version_n: 1, creada_at: "2027-01-10T10:00:00Z", retirada_at: null, conflicto_en: null };

describe("pasadaDeLaD7 — la D-7 sobre el ciclo del motor único", () => {
  it("abre la versión de D-7 con el secreto, la guarda como borrador con la previsión y, sin lo entregado, la deja por revisar", async () => {
    const { c, llamada, hubo } = cliente([FILA]);
    const avisarAtleta = vi.fn(async () => "ok" as const);
    const r = await pasadaDeLaD7(dep(c, { avisarAtleta }));
    expect(r).toMatchObject({ ok: true, revisados: 1, rehechos: 1, porRevisar: 1, salieronSolas: 0, avisados: 0, fallidos: 0 });
    expect(llamada("informe_version_abrir")).toEqual({ p_informe_id: "inf-1", p_motivo: "d7", p_secreto: SECRETO });
    const g = llamada("informe_version_guardar")!;
    expect(g).toMatchObject({ p_secreto: SECRETO, p_informe_id: "inf-1", p_n: 2 });
    const k = g.p_contenido as Record<string, unknown>;
    expect(k).toMatchObject({ estado: "borrador", clima_origen: "prevision", coste_usd: null, modelo: null });
    expect((k.cambios as { clima: string }).clima).toBe("prevision");
    // Sin leer las enmiendas no se tocan sus conflictos.
    expect("conflictos" in k).toBe(false);
    expect(hubo("informe_aprobar_previa")).toBe(false);
    expect(hubo("informe_entregar")).toBe(false);
    expect(avisarAtleta).not.toHaveBeenCalled();
    // Lo viejo, retirado.
    expect(hubo("informe_carrera_guardar")).toBe(false);
    expect(hubo("informe_carrera_marcar_notificado")).toBe(false);
  });

  it("sale sola si no cambia nada material: aprueba con el visto bueno previo (con la nota del entrenador), avisa y apunta la entrega por Nexo", async () => {
    const lo: LoEntregado = { d7_modo: "sola_si_no_cambia", estructura: await estructuraDeLaD7(), enmiendas: [NOTA] };
    const { c, llamada, orden } = cliente([FILA]);
    const avisarAtleta = vi.fn(async () => "ok" as const);
    const r = await pasadaDeLaD7(dep(c, { avisarAtleta, leerLoEntregado: async () => lo }));
    expect(r).toMatchObject({ rehechos: 1, salieronSolas: 1, porRevisar: 0, avisados: 1 });
    expect((llamada("informe_version_guardar")!.p_contenido as { conflictos: string[] }).conflictos).toEqual([]);
    const ap = llamada("informe_aprobar_previa")!;
    expect(ap).toMatchObject({ p_secreto: SECRETO, p_informe_id: "inf-1", p_n: 2 });
    expect(ap.p_hash).toMatch(/^[0-9a-f]{64}$/);
    const final = ap.p_final as { secciones: Array<{ clave: string; origen: string }>; clima_origen: string };
    expect(final.clima_origen).toBe("prevision");
    expect(final.secciones[0]).toMatchObject({ clave: "nota", origen: "entrenador" });
    expect(avisarAtleta).toHaveBeenCalledWith("at-1", "inf-1", expect.stringContaining("Sevilla"));
    expect(llamada("informe_entregar")).toEqual({ p_secreto: SECRETO, p_informe_id: "inf-1", p_n: 2, p_canal: "nexo", p_resultado: "ok" });
    // Aprobar → entregar (pasa a la fila) → y solo entonces el aviso.
    expect(orden().indexOf("informe_aprobar_previa")).toBeLessThan(orden().indexOf("informe_entregar"));
  });

  it("BAJO: el aviso va DESPUÉS de entregar; si la entrega falla no se avisa, y si el aviso falla se apunta", async () => {
    const lo: LoEntregado = { d7_modo: "sola_si_no_cambia", estructura: await estructuraDeLaD7(), enmiendas: [], editadasDespues: false, pendientePosterior: false };
    const orden: string[] = [];
    const { c, orden: rpcs } = cliente([FILA]);
    const avisarAtleta = vi.fn(async () => {
      orden.push(...rpcs(), "push");
      return "ok" as const;
    });
    await pasadaDeLaD7(dep(c, { avisarAtleta, leerLoEntregado: async () => lo }));
    expect(orden.indexOf("informe_entregar")).toBeGreaterThanOrEqual(0);
    expect(orden.indexOf("informe_entregar")).toBeLessThan(orden.indexOf("push"));

    const mal = cliente([FILA], { fallos: { informe_entregar: "no_aprobada" } });
    const nunca = vi.fn(async () => "ok" as const);
    expect(await pasadaDeLaD7(dep(mal.c, { avisarAtleta: nunca, leerLoEntregado: async () => lo }))).toMatchObject({ avisados: 0 });
    expect(nunca).not.toHaveBeenCalled();

    const falla = cliente([FILA]);
    expect(await pasadaDeLaD7(dep(falla.c, { avisarAtleta: async () => "fallo" as const, leerLoEntregado: async () => lo }))).toMatchObject({ salieronSolas: 1, avisados: 0 });
    expect(falla.c.rpc).toHaveBeenCalledWith("informe_entregar", expect.objectContaining({ p_resultado: "ok" }));
    expect(falla.c.rpc).toHaveBeenLastCalledWith("informe_entregar", expect.objectContaining({ p_resultado: "fallo" }));
  });

  it("sin VAPID sale igual (la ve en Nexo) y la entrega queda «sin_proveedor»", async () => {
    const lo: LoEntregado = { d7_modo: "sola_si_no_cambia", estructura: await estructuraDeLaD7(), enmiendas: [] };
    const { c, llamada } = cliente([FILA]);
    expect(await pasadaDeLaD7(dep(c, { leerLoEntregado: async () => lo }))).toMatchObject({ salieronSolas: 1, avisados: 0 });
    expect(llamada("informe_entregar")).toMatchObject({ p_canal: "nexo", p_resultado: "sin_proveedor" });
  });

  it("con el lector de verdad (informe_d7_contexto, la 33): sale sola con sus enmiendas", async () => {
    const e = await estructuraDeLaD7();
    const contexto = { d7_modo: "sola_si_no_cambia", version: 1, entradas: e.entradas, cifras: e.cifras, secciones: e.secciones, enmiendas: [NOTA], editadas_despues: false, pendiente_posterior: false };
    const { c, llamada } = cliente([FILA], { contexto });
    const r = await pasadaDeLaD7(dep(c, { leerLoEntregado: lectorDeLoEntregado(c, SECRETO) }));
    expect(r).toMatchObject({ salieronSolas: 1, porRevisar: 0 });
    expect(llamada("informe_d7_contexto")).toEqual({ p_secreto: SECRETO, p_informe_id: "inf-1" });
    expect((llamada("informe_aprobar_previa")!.p_final as { secciones: Array<{ clave: string }> }).secciones[0]!.clave).toBe("nota");
  });

  it("si el entrenador tocó alguna enmienda después de aprobar, por revisar aunque no cambie nada material", async () => {
    const lo: LoEntregado = { d7_modo: "sola_si_no_cambia", estructura: await estructuraDeLaD7(), enmiendas: [NOTA], editadasDespues: true };
    const { c, hubo } = cliente([FILA]);
    expect(await pasadaDeLaD7(dep(c, { leerLoEntregado: async () => lo }))).toMatchObject({ rehechos: 1, porRevisar: 1, salieronSolas: 0 });
    expect(hubo("informe_aprobar_previa")).toBe(false);
  });

  it("ALTO: con algo pendiente posterior a lo entregado (la 34), por revisar aunque no cambie nada material", async () => {
    const e = await estructuraDeLaD7();
    const contexto = { d7_modo: "sola_si_no_cambia", version: 1, entradas: e.entradas, cifras: e.cifras, secciones: e.secciones, enmiendas: [], editadas_despues: false, pendiente_posterior: true };
    const { c, hubo } = cliente([FILA], { contexto });
    const avisarAtleta = vi.fn(async () => "ok" as const);
    expect(await pasadaDeLaD7(dep(c, { avisarAtleta, leerLoEntregado: lectorDeLoEntregado(c, SECRETO) }))).toMatchObject({ rehechos: 1, porRevisar: 1, salieronSolas: 0 });
    expect(hubo("informe_aprobar_previa")).toBe(false);
    expect(hubo("informe_entregar")).toBe(false);
    expect(avisarAtleta).not.toHaveBeenCalled();
    // Sin la 34 la base no lo dice: se da por pendiente (por revisar).
    const sinLa34 = cliente([FILA], { contexto: { ...contexto, pendiente_posterior: undefined } });
    expect(await pasadaDeLaD7(dep(sinLa34.c, { leerLoEntregado: lectorDeLoEntregado(sinLa34.c, SECRETO) }))).toMatchObject({ porRevisar: 1, salieronSolas: 0 });
  });

  it("si la base se niega a aprobarla con «pendiente_posterior» (la 34), por revisar y sin aviso", async () => {
    const lo: LoEntregado = { d7_modo: "sola_si_no_cambia", estructura: await estructuraDeLaD7(), enmiendas: [], editadasDespues: false, pendientePosterior: false };
    const { c, hubo } = cliente([FILA], { fallos: { informe_aprobar_previa: "pendiente_posterior" } });
    const avisarAtleta = vi.fn(async () => "ok" as const);
    expect(await pasadaDeLaD7(dep(c, { avisarAtleta, leerLoEntregado: async () => lo }))).toMatchObject({ porRevisar: 1, salieronSolas: 0, fallidos: 0 });
    expect(avisarAtleta).not.toHaveBeenCalled();
    expect(hubo("informe_entregar")).toBe(false);
  });

  it("el lector: sin la migración o con una respuesta rara, null (por revisar); sin decir si se editó, se da por editado", async () => {
    const e = await estructuraDeLaD7();
    const sinLa33 = { rpc: async () => ({ data: null, error: { code: "PGRST202", message: "Could not find the function" } }) };
    expect(await lectorDeLoEntregado(sinLa33, SECRETO)("inf-1")).toBeNull();
    const bien = { d7_modo: "revisar", entradas: e.entradas, cifras: e.cifras, secciones: e.secciones, enmiendas: [NOTA], editadas_despues: false, pendiente_posterior: false };
    expect(loEntregadoDe(bien)).toMatchObject({ d7_modo: "revisar", editadasDespues: false, pendientePosterior: false, enmiendas: [{ id: NOTA.id, ruta: "nota.cabecera" }] });
    expect(loEntregadoDe({ ...bien, editadas_despues: undefined })?.editadasDespues).toBe(true);
    expect(loEntregadoDe({ ...bien, pendiente_posterior: undefined })?.pendientePosterior).toBe(true);
    for (const malo of [null, [], { ...bien, d7_modo: "otro" }, { ...bien, cifras: null }, { ...bien, enmiendas: [1] }, { ...bien, enmiendas: [{ ruta: "nota.cabecera" }] }]) {
      expect(loEntregadoDe(malo)).toBeNull();
    }
  });

  it("si cambia algo material (los hidratos), se queda por revisar y no se avisa a nadie", async () => {
    const e = await estructuraDeLaD7();
    const lo: LoEntregado = { d7_modo: "sola_si_no_cambia", estructura: { ...e, cifras: { ...e.cifras, hidratos_g_h: { min: 1, max: 2 } as unknown as typeof e.cifras.hidratos_g_h } }, enmiendas: [] };
    const { c, llamada, hubo } = cliente([FILA]);
    const avisarAtleta = vi.fn(async () => "ok" as const);
    expect(await pasadaDeLaD7(dep(c, { avisarAtleta, leerLoEntregado: async () => lo }))).toMatchObject({ rehechos: 1, porRevisar: 1, salieronSolas: 0 });
    expect((llamada("informe_version_guardar")!.p_contenido as { cambios: Record<string, unknown> }).cambios.hidratos_g_h).toBeDefined();
    expect(hubo("informe_aprobar_previa")).toBe(false);
    expect(avisarAtleta).not.toHaveBeenCalled();
  });

  it("la MISMA tolerancia del ritmo que la D-2 (2-dic): la meta se mueve menos de `R10.d2_ritmo_minimo_s` y ningún km ≥ `R10.d2_ritmo_tramo_minimo_s_km` → sale sola; si no, por revisar", async () => {
    const e = await estructuraDeLaD7();
    const plan = e.cifras.plan!;
    const t = plan.ritmo.tiempo_s!;
    const conRitmo = (dS: number, dSKm = 0): LoEntregado => ({
      d7_modo: "sola_si_no_cambia",
      estructura: {
        ...e,
        cifras: {
          ...e.cifras,
          plan: {
            ...plan,
            ritmo: { ...plan.ritmo, tiempo_s: { rapido: t.rapido + dS, lento: t.lento + dS } },
            ...(plan.ritmo_por_tramos ? { ritmo_por_tramos: { ...plan.ritmo_por_tramos, tramos: plan.ritmo_por_tramos.tramos.map((x) => ({ ...x, s_km: x.s_km + dSKm })) } } : {}),
          },
        },
      },
      enmiendas: [],
      editadasDespues: false,
      pendientePosterior: false,
    });
    const pasar = async (lo: LoEntregado) => {
      const { c, llamada } = cliente([FILA]);
      const r = await pasadaDeLaD7(dep(c, { avisarAtleta: async () => "ok" as const, leerLoEntregado: async () => lo }));
      return { r, cambios: (llamada("informe_version_guardar")!.p_contenido as { cambios: Record<string, unknown> }).cambios };
    };
    // 1 min en la meta: se enseña en los cambios, pero no es material (un toque: sale sola).
    const poco = await pasar(conRitmo(60));
    expect(poco.cambios.ritmo_s).toBeDefined();
    expect(poco.r).toMatchObject({ salieronSolas: 1, porRevisar: 0 });
    // 3 min en la meta: «Aprobar y enviar» (por revisar).
    expect((await pasar(conRitmo(180))).r).toMatchObject({ salieronSolas: 0, porRevisar: 1 });
    // La meta igual pero el ritmo de los tramos 6 s/km distinto: también cuenta.
    if (plan.ritmo_por_tramos?.aplica) expect((await pasar(conRitmo(0, 6))).r).toMatchObject({ salieronSolas: 0, porRevisar: 1 });
  });

  it("con el modo «revisar», o si es de una petición pública, por revisar", async () => {
    const estructura = await estructuraDeLaD7();
    const revisar = cliente([FILA]);
    expect(await pasadaDeLaD7(dep(revisar.c, { leerLoEntregado: async () => ({ d7_modo: "revisar", estructura, enmiendas: [] }) }))).toMatchObject({ porRevisar: 1 });
    expect(revisar.hubo("informe_aprobar_previa")).toBe(false);
    const peticion = cliente([{ ...FILA, athlete_id: null, peticion_id: "pet-1" }]);
    expect(await pasadaDeLaD7(dep(peticion.c, { leerLoEntregado: async () => ({ d7_modo: "sola_si_no_cambia", estructura, enmiendas: [] }) }))).toMatchObject({ porRevisar: 1 });
    expect(peticion.hubo("informe_aprobar_previa")).toBe(false);
  });

  it("si la base no deja aprobarla (alguien la tomó o el modo cambió), se queda por revisar sin aviso", async () => {
    const lo: LoEntregado = { d7_modo: "sola_si_no_cambia", estructura: await estructuraDeLaD7(), enmiendas: [] };
    const { c, hubo } = cliente([FILA], { fallos: { informe_aprobar_previa: "modo_no_permite" } });
    const avisarAtleta = vi.fn(async () => "ok" as const);
    expect(await pasadaDeLaD7(dep(c, { avisarAtleta, leerLoEntregado: async () => lo }))).toMatchObject({ porRevisar: 1, salieronSolas: 0, fallidos: 0 });
    expect(avisarAtleta).not.toHaveBeenCalled();
    expect(hubo("informe_entregar")).toBe(false);
  });

  it("sin coordenadas o sin previsión no hay versión nueva: lo apunta y no abre nada", async () => {
    const sinCoord = cliente([FILA], { catalogo: { ...SEVILLA, lat: null, lon: null } });
    const prevision = vi.fn(async () => PREVISION);
    expect(await pasadaDeLaD7(dep(sinCoord.c, { prevision }))).toMatchObject({ sinCoordenadas: 1, rehechos: 0 });
    expect(prevision).not.toHaveBeenCalled();
    expect(sinCoord.llamada("informe_d7_sin_prevision")).toEqual({ p_secreto: SECRETO, p_informe_id: "inf-1", p_motivo: "sin_coordenadas" });
    expect(sinCoord.hubo("informe_version_abrir")).toBe(false);

    const sinPrev = cliente([FILA]);
    expect(await pasadaDeLaD7(dep(sinPrev.c, { prevision: async () => null }))).toMatchObject({ sinPrevision: 1, rehechos: 0 });
    expect(sinPrev.llamada("informe_d7_sin_prevision")).toMatchObject({ p_motivo: "sin_prevision" });
    expect(sinPrev.hubo("informe_version_abrir")).toBe(false);
  });

  it("si la previsión FALLA (no es que no la haya): se registra, cuenta un fallo y NO se apunta «sin previsión» (02 M4)", async () => {
    registrarError.mockClear();
    const { c, hubo } = cliente([FILA]);
    const r = await pasadaDeLaD7(dep(c, { prevision: async () => Promise.reject(new Error("open-meteo 503")) }));
    expect(r).toMatchObject({ fallidos: 1, sinPrevision: 0, rehechos: 0 });
    expect(hubo("informe_d7_sin_prevision")).toBe(false);
    expect(hubo("informe_version_abrir")).toBe(false);
    expect(registrarError).toHaveBeenCalledWith("preparar_carrera.d7_prevision", expect.any(Error), { contexto: { informe: "inf-1" } });
  });

  it("si no se puede leer lo entregado, por revisar y registrado", async () => {
    registrarError.mockClear();
    const { c } = cliente([FILA]);
    const r = await pasadaDeLaD7(dep(c, { leerLoEntregado: async () => Promise.reject(new Error("rpc caída")) }));
    expect(r).toMatchObject({ rehechos: 1, salieronSolas: 0, porRevisar: 1 });
    expect(registrarError).toHaveBeenCalledWith("preparar_carrera.d7_lo_entregado", expect.any(Error), { contexto: { informe: "inf-1" } });
  });

  it("vuelve a leer el entorno y lo guarda; sin la tabla, la versión sale igual", async () => {
    const lugar = { tipo: "supermercado", nombre: "Súper", lat: 37.39, lon: -5.99, distancia_m: 300, referencia: "sede", datos: { horario: "Mo-Sa 09:00-21:30; Su off" } };
    const con = cliente([FILA], { entorno: [lugar] });
    await pasadaDeLaD7(dep(con.c));
    expect((con.llamada("informe_version_guardar")!.p_contenido as { entradas: { entorno?: { lugares: unknown[] } } }).entradas.entorno?.lugares).toHaveLength(1);
    const sin = cliente([FILA]);
    expect(await pasadaDeLaD7(dep(sin.c))).toMatchObject({ rehechos: 1, fallidos: 0 });
  });

  it("la prosa con Claude (de mentira): el coste va a la versión y al resumen, no a ai_usage", async () => {
    const { cliente: claude, peticiones } = claudeDeMentira([{ content: [], stop_reason: "max_tokens", usage: { input_tokens: 2000, output_tokens: 1000 } }]);
    const { c, llamada, hubo } = cliente([FILA]);
    const r = await pasadaDeLaD7(dep(c, { redactor: redactorDelCron({ cliente: claude }), coste: costeDeLaProsa }));
    expect(peticiones).toHaveLength(1);
    const k = llamada("informe_version_guardar")!.p_contenido as { coste_usd: number; modelo: string };
    expect(k.coste_usd).toBeGreaterThan(0);
    expect(k.modelo).toBeTruthy();
    expect(r.costeUsd).toBeCloseTo(k.coste_usd, 6);
    expect(hubo("record_ai_usage")).toBe(false);
  });

  it("si la base no abre la versión, cuenta un fallo y sigue con la siguiente", async () => {
    const { c, hubo } = cliente([FILA, { ...FILA, id: "inf-2" }], { fallos: { informe_version_abrir: "ya_generando" } });
    expect(await pasadaDeLaD7(dep(c))).toMatchObject({ revisados: 2, fallidos: 2, rehechos: 0 });
    expect(hubo("informe_version_guardar")).toBe(false);
  });

  it("sin la migración aplicada no es una avería", async () => {
    const { c } = cliente([], { error: { code: "PGRST202", message: "Could not find the function" } });
    expect((await pasadaDeLaD7(dep(c, { secreto: "x", prevision: async () => null }))).ok).toBe(true);
  });
});

describe("P-1 (29-nov): la D-7 sale sola SOLO con el texto ya aprobado", () => {
  const redactorFalso = () => vi.fn<Redactor>(async () => ({ textos: {}, uso: { modelo: "claude-de-mentira", entrada: 10, salida: 10, cache: 0 } }));
  const APROBADO = "Texto aprobado de la IA, sin una sola cifra.";
  async function conProsaDeLaIa(): Promise<EstructuraDelInforme> {
    const e = await estructuraDeLaD7();
    return { ...e, secciones: e.secciones.map((s) => (s.clave === "prueba" ? { ...s, texto: APROBADO, origen: "ia" as const, marcadores: [] } : s)) };
  }

  it("con «sola si no cambia» NO llama a la IA: sale con la prosa aprobada de la IA, copiada", async () => {
    const lo: LoEntregado = { d7_modo: "sola_si_no_cambia", estructura: await conProsaDeLaIa(), enmiendas: [], editadasDespues: false, pendientePosterior: false };
    const { c, llamada } = cliente([FILA]);
    const redactor = redactorFalso();
    const r = await pasadaDeLaD7(dep(c, { redactor, leerLoEntregado: async () => lo }));
    expect(redactor).not.toHaveBeenCalled();
    expect(r).toMatchObject({ salieronSolas: 1, porRevisar: 0, costeUsd: 0 });
    const final = llamada("informe_aprobar_previa")!.p_final as { secciones: Array<{ clave: string; texto: string; origen: string }>; modelo: string | null };
    expect(final.secciones.find((s) => s.clave === "prueba")).toMatchObject({ texto: APROBADO, origen: "ia" });
    expect(final.modelo).toBeNull();
    expect((llamada("informe_version_guardar")!.p_contenido as { cambios: { prosa_nueva?: string[] } }).cambios.prosa_nueva).toBeUndefined();
  });

  it("si con la prosa aprobada hay algo material, va a revisión y SOLO entonces redacta la IA", async () => {
    const e = await conProsaDeLaIa();
    const lo: LoEntregado = { d7_modo: "sola_si_no_cambia", estructura: { ...e, cifras: { ...e.cifras, hidratos_g_h: { min: 1, max: 2 } } }, enmiendas: [], editadasDespues: false, pendientePosterior: false };
    const { c, hubo } = cliente([FILA]);
    const redactor = redactorFalso();
    const r = await pasadaDeLaD7(dep(c, { redactor, leerLoEntregado: async () => lo }));
    expect(redactor).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ salieronSolas: 0, porRevisar: 1 });
    expect(hubo("informe_aprobar_previa")).toBe(false);
  });

  it("en «revisar» (el modo por defecto) redacta la IA si hay redactor y nunca sale sola", async () => {
    const lo: LoEntregado = { d7_modo: "revisar", estructura: await conProsaDeLaIa(), enmiendas: [], editadasDespues: false, pendientePosterior: false };
    const { c, hubo } = cliente([FILA]);
    const redactor = redactorFalso();
    expect(await pasadaDeLaD7(dep(c, { redactor, leerLoEntregado: async () => lo }))).toMatchObject({ salieronSolas: 0, porRevisar: 1 });
    expect(redactor).toHaveBeenCalledTimes(1);
    expect(hubo("informe_aprobar_previa")).toBe(false);
  });

  it("una prosa de la IA que ya no vale (cambió su marcador) no sale sola: va a revisión", async () => {
    const e = await conProsaDeLaIa();
    const lo: LoEntregado = {
      d7_modo: "sola_si_no_cambia",
      estructura: { ...e, secciones: e.secciones.map((s) => (s.clave === "prueba" ? { ...s, marcadores: ["un_marcador_que_ya_no_esta"] } : s)) },
      enmiendas: [],
      editadasDespues: false,
      pendientePosterior: false,
    };
    const { c, llamada } = cliente([FILA]);
    const r = await pasadaDeLaD7(dep(c, { leerLoEntregado: async () => lo }));
    expect(r).toMatchObject({ salieronSolas: 0, porRevisar: 1 });
    expect((llamada("informe_version_guardar")!.p_contenido as { cambios: { prosa_nueva?: string[] } }).cambios.prosa_nueva).toEqual(["prueba"]);
  });
});

describe("previsionDeLaSede: «no hay» no es «falló» (02 M4)", () => {
  const q = { lat: 37.39, lon: -5.99, fecha: "2027-02-21", hora: "09:00", duracionMin: 120 };
  it("fuera de los 16 días, null (no hay previsión) y ni pregunta", async () => {
    const obtener = vi.fn();
    expect(await previsionDeLaSede(new Date("2026-12-01T00:00:00Z"), obtener)(q)).toBeNull();
    expect(obtener).not.toHaveBeenCalled();
  });
  it("si Open-Meteo falla, LANZA con el motivo (antes: null, y la D-7 lo apuntaba como «sin previsión»)", async () => {
    const obtener = vi.fn(async () => ({ ok: false as const, error: "HTTP 503" }));
    await expect(previsionDeLaSede(AHORA, obtener)(q)).rejects.toThrow("open-meteo: HTTP 503");
  });
});

describe("climaDeLasHoras", () => {
  const hora = (t: number): CondicionMeteo => ({
    temperaturaC: t,
    humedadPct: 55,
    puntoRocioC: 8,
    vientoKmh: 10,
    vientoDirGrados: 90,
    rachaKmh: null,
    radiacionGlobalWm2: 600,
    radiacionDirectaWm2: 450,
    radiacionDifusaWm2: 150,
    presionHpa: 1013,
    nubosidadPct: 10,
    precipitacionMm: 0,
    probPrecipitacionPct: 0,
    codigoTiempo: 0,
    capturadoEn: "2027-02-14T05:00:00Z",
    modelo: "best_match",
  });

  it("toma la ventana de la carrera y el WBGT máximo", () => {
    const ahora = new Date("2027-02-14T05:15:00Z");
    const condiciones = Array.from({ length: 200 }, (_, i) => hora(10 + (i % 24) / 2));
    const inicio = new Date("2027-02-21T07:30:00Z");
    const c = climaDeLasHoras(condiciones, ahora, inicio, 240, 37.39, -5.99)!;
    expect(c.origen).toBe("prevision");
    expect(c.aire_max_c).toBeGreaterThan(c.aire_min_c!);
    expect(c.wbgt_c).not.toBeNull();
    expect(climaDeLasHoras(condiciones.slice(0, 10), ahora, inicio, 240, 37.39, -5.99)).toBeNull();
  });

  it("y las horas una a una, en hora de Madrid, con la sensación térmica si viene (la guía las pinta)", () => {
    const ahora = new Date("2027-02-14T05:15:00Z");
    const condiciones = Array.from({ length: 200 }, (_, i) => ({ ...hora(10), sensacionC: 8.46, rachaKmh: i % 2 ? 22.4 : null }));
    const c = climaDeLasHoras(condiciones, ahora, new Date("2027-02-21T07:30:00Z"), 120, 37.39, -5.99)!;
    // 07:30 UTC es 08:30 en Madrid (invierno); dos horas: de las 08:00 a las 11:00 (la hora empezada, entera).
    expect(c.horas!.map((h) => h.hora)).toEqual(["08:00", "09:00", "10:00", "11:00"]);
    expect(c.horas![0]).toMatchObject({ temp_c: 10, sensacion_c: 8.5, humedad_pct: 55, viento_kmh: 10, viento_dir: 90, lluvia_mm: 0, lluvia_prob: 0 });
    const sinSensacion = climaDeLasHoras([hora(10), hora(10), hora(10)], new Date("2027-02-21T07:00:00Z"), new Date("2027-02-21T07:30:00Z"), 60, 37.39, -5.99)!;
    expect(sinSensacion.horas![0]!.sensacion_c).toBeNull();
  });
});
