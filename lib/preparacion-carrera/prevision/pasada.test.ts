// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import MUESTRAS from "../carreras-de-muestra.json";
import type { ClimaDelInforme, EntradaDelCatalogo, HoraDelClima } from "../modelo";
import { prepararPorReglas, type EstructuraDelInforme } from "../motor/preparar";
import type { LoEntregado, PrevisionDeLaSede } from "../regenerar-d7";

import type { ContenidoDeLaPrevision } from "./modelo";
import { filaDe, pasadaDeLaPrevision, type DependenciasDeLaPrevision } from "./pasada";

vi.mock("server-only", () => ({}));
const registrarError = vi.hoisted(() => vi.fn());
vi.mock("@/lib/errores-registro", () => ({ registrarError }));

const SEVILLA = { id: "cat-1", lat: 37.39, lon: -5.99, ...(MUESTRAS as Array<Record<string, unknown>>)[0]! };
const SECRETO = "s".repeat(24);
const AHORA = new Date("2027-02-19T05:45:00Z");
const HOY = "2027-02-19";

const horas = (t: number): HoraDelClima[] =>
  ["08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00"].map((h, i) => ({ hora: h, temp_c: t + i, sensacion_c: t + i + 1, humedad_pct: 60, viento_kmh: 12, racha_kmh: 22, viento_dir: 270, lluvia_mm: 0, lluvia_prob: 5 }));
const clima = (aire: number, wbgt: number): ClimaDelInforme => ({
  origen: "prevision",
  aire_max_c: aire + 6,
  aire_min_c: aire,
  agua_c: null,
  humedad_pct: 60,
  viento_kmh: 12,
  wbgt_c: wbgt,
  consultado_at: AHORA.toISOString(),
  fuente: "Open-Meteo",
  horas: horas(aire),
});
const TEMPLADO = clima(10, 13);
const CALOR = clima(24, 28);

const RESPUESTAS = { marca_distancia: "media", marca_s: 6300 } as const;

/** Lo entregado: el motor con el tiempo de `entregado` (lo que la persona tiene delante). */
function entregado(c: ClimaDelInforme | null): EstructuraDelInforme {
  return prepararPorReglas({
    carrera: SEVILLA as unknown as EntradaDelCatalogo,
    alcance: "personal",
    respuestas: RESPUESTAS,
    adulto: true,
    parametros: null,
    prevision: c,
    entorno: null,
    entornoAnterior: null,
    hoy: HOY,
    productos: [],
  });
}

const FILA = {
  id: "inf-1",
  version: 3,
  tipo: "personal",
  athlete_id: "at-1",
  peticion_id: null,
  catalogo_id: "cat-1",
  fecha_carrera: "2027-02-21",
  d7_modo: "revisar",
  version_borrador: null,
  entradas: { respuestas: RESPUESTAS, atleta: { adulto: true } },
  ultima: null,
};

function cliente(filas: unknown[], opciones: { error?: { code?: string; message: string } | null; caducar?: { code?: string; message: string } | null } = {}) {
  const rpc = vi.fn<(fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message: string } | null }>>(async (fn) => {
    if (fn === "informes_carrera_previsiones_caducar") return { data: opciones.caducar ? null : 1, error: opciones.caducar ?? null };
    if (fn === "informes_carrera_para_prevision") return { data: opciones.error ? null : filas, error: opciones.error ?? null };
    if (fn === "informe_prevision_guardar") return { data: "prev-1", error: null };
    return { data: null, error: { message: `inesperada: ${fn}` } };
  });
  const from = vi.fn((tabla: string) => {
    if (tabla === "carreras_entorno") {
      const e = { select: () => e, eq: () => e, order: () => e, limit: async () => ({ data: [], error: null }) };
      return e;
    }
    const q = { select: () => q, eq: () => q, in: () => q, maybeSingle: async () => ({ data: SEVILLA, error: null }) };
    return q;
  });
  const llamada = (fn: string) => rpc.mock.calls.find(([f]) => f === fn)?.[1];
  const hubo = (fn: string) => rpc.mock.calls.some(([f]) => f === fn);
  return { c: { rpc, from } as unknown as DependenciasDeLaPrevision["cliente"], llamada, hubo, rpc };
}

const dep = (c: DependenciasDeLaPrevision["cliente"], resto: Partial<DependenciasDeLaPrevision> = {}): DependenciasDeLaPrevision => ({
  cliente: c,
  secreto: SECRETO,
  ahora: AHORA,
  prevision: async () => CALOR,
  leerLoEntregado: async (): Promise<LoEntregado> => ({ d7_modo: "revisar", estructura: entregado(TEMPLADO), enmiendas: [] }),
  ...resto,
});

describe("pasadaDeLaPrevision — la previsión de D-2", () => {
  it("caduca, lista de hoy a D-2 con el secreto y guarda la foto con su ventana, el tiempo nuevo y lo que cambia", async () => {
    const { c, llamada } = cliente([FILA]);
    const pedida = vi.fn<PrevisionDeLaSede>(async () => CALOR);
    const r = await pasadaDeLaPrevision(dep(c, { prevision: pedida }));
    expect(r).toMatchObject({ ok: true, revisados: 1, guardadas: 1, caducadas: 1, fallidos: 0 });
    expect(llamada("informes_carrera_previsiones_caducar")).toEqual({ p_secreto: SECRETO, p_hoy: HOY });
    expect(llamada("informes_carrera_para_prevision")).toEqual({ p_secreto: SECRETO, p_desde: HOY, p_hasta: "2027-02-21", p_limite: 50 });
    // Su ventana: de su salida (la de su plan) a su llegada más lenta + el margen.
    const q = pedida.mock.calls[0]![0] as { hora: string; duracionMin: number; fecha: string };
    const plan = entregado(TEMPLADO).cifras.plan!;
    expect(q.hora).toBe(plan.salida!.hora);
    expect(q.fecha).toBe("2027-02-21");
    expect(q.duracionMin).toBeGreaterThan(Math.round(plan.ritmo.tiempo_s!.lento / 60));
    const g = llamada("informe_prevision_guardar")!;
    expect(g).toMatchObject({ p_secreto: SECRETO, p_informe_id: "inf-1", p_base_version: 3 });
    const k = g.p_contenido as ContenidoDeLaPrevision;
    expect(k.fecha_carrera).toBe("2027-02-21");
    expect(k.dias_antes).toBe(2);
    expect(k.clima).toEqual(CALOR);
    // La versión que se mandaría lleva el tiempo nuevo en la MISMA forma que pintan los pintores.
    expect(k.estructura.cifras.clima).toMatchObject({ origen: "prevision", wbgt_c: 28 });
    expect(k.estructura.cifras.clima?.horas?.length).toBe(7);
    expect(k.resumen.ventana).toMatchObject({ salida: plan.salida!.hora });
    // Con calor cambia algún consejo (el aviso de calor, como mínimo).
    expect(k.tipo).toBe("cambia_consejo");
    expect(k.resumen.consejos.some((x) => x.aviso === "calor_previsto")).toBe(true);
    expect(k.resumen.filas.find((f) => f.clave === "wbgt")).toMatchObject({ antes: 13, ahora: 28, cambia: true });
  });

  it("el tiempo previsto que se mueve menos de `R10.d2_ritmo_minimo_s` no cuenta; con el parámetro del entrenador a 0, sí", async () => {
    // Un poco más de calor: el ritmo se mueve algo, el calor no llega a aviso.
    const tibio = clima(12, 16);
    const k = cliente([FILA]);
    await pasadaDeLaPrevision(dep(k.c, { prevision: async () => tibio }));
    const r1 = (k.llamada("informe_prevision_guardar")!.p_contenido as ContenidoDeLaPrevision).resumen;
    const ritmo = r1.consejos.find((x) => x.clave === "ritmo_s");
    expect(ritmo).toBeDefined();
    expect(ritmo!.menor).toBe(true);
    expect(r1.tipo).toBe("solo_tiempo");
    const estricto = cliente([FILA]);
    const lo = entregado(TEMPLADO);
    await pasadaDeLaPrevision(
      dep(estricto.c, {
        prevision: async () => tibio,
        leerLoEntregado: async () => ({ d7_modo: "revisar", estructura: { ...lo, entradas: { ...lo.entradas, parametros: { R10: { d2_ritmo_minimo_s: 0 } } } }, enmiendas: [] }),
      }),
    );
    expect((estricto.llamada("informe_prevision_guardar")!.p_contenido as ContenidoDeLaPrevision).resumen.tipo).toBe("cambia_consejo");
  });

  it("el mismo tiempo: «solo el tiempo» (el toque de «Enviar previsión»)", async () => {
    const { c, llamada } = cliente([FILA]);
    const r = await pasadaDeLaPrevision(dep(c, { prevision: async () => ({ ...TEMPLADO, aire_max_c: 17 }) }));
    expect(r).toMatchObject({ guardadas: 1, soloTiempo: 1, cambiaConsejo: 0 });
    expect((llamada("informe_prevision_guardar")!.p_contenido as ContenidoDeLaPrevision).resumen.consejos).toEqual([]);
  });

  it("la prosa de la IA aprobada se conserva si sus marcadores siguen valiendo; si no, se revisa", async () => {
    const base = entregado(TEMPLADO);
    const conIa = (marcadores: string[]): EstructuraDelInforme => ({
      ...base,
      secciones: base.secciones.map((s) => (s.clave === "resumen" ? { ...s, texto: "Texto aprobado del entrenador.", origen: "ia", marcadores } : s)),
    });
    const conservada = cliente([FILA]);
    await pasadaDeLaPrevision(dep(conservada.c, { prevision: async () => TEMPLADO, leerLoEntregado: async () => ({ d7_modo: "revisar", estructura: conIa(["carrera"]), enmiendas: [] }) }));
    const k1 = conservada.llamada("informe_prevision_guardar")!.p_contenido as ContenidoDeLaPrevision;
    const s1 = k1.estructura.secciones.find((s) => s.clave === "resumen");
    expect(s1).toBeDefined();
    {
      expect(s1).toMatchObject({ texto: "Texto aprobado del entrenador.", origen: "ia" });
      expect(k1.tipo).toBe("solo_tiempo");
      // Un marcador que no existe en la nueva: esa prosa ya no vale → revisar.
      const perdida = cliente([FILA]);
      await pasadaDeLaPrevision(dep(perdida.c, { prevision: async () => TEMPLADO, leerLoEntregado: async () => ({ d7_modo: "revisar", estructura: conIa(["no_existe"]), enmiendas: [] }) }));
      const k2 = perdida.llamada("informe_prevision_guardar")!.p_contenido as ContenidoDeLaPrevision;
      expect(k2.tipo).toBe("revisar");
      expect(k2.resumen.motivos).toContain("prosa_nueva");
    }
  });

  it("no toca: fuera de plazo o ya mirada hoy; «Sin D-7» SÍ (lo aprueba el entrenador); sin coordenadas, sin previsión o sin lo entregado, nada", async () => {
    const filas = [
      { ...FILA, id: "lejos", fecha_carrera: "2027-03-01" },
      { ...FILA, id: "sin-d7", d7_modo: "sin_d7" },
      { ...FILA, id: "hoy", ultima: { id: "p0", estado: "pendiente", base_version: 3, tipo: "solo_tiempo", creada_at: "2027-02-19T05:45:00Z" } },
    ];
    const { c, llamada } = cliente(filas);
    expect(await pasadaDeLaPrevision(dep(c))).toMatchObject({ revisados: 3, noToca: 2, guardadas: 1 });
    expect(llamada("informe_prevision_guardar")).toMatchObject({ p_informe_id: "sin-d7" });

    const sinPrev = cliente([FILA]);
    expect(await pasadaDeLaPrevision(dep(sinPrev.c, { prevision: async () => null }))).toMatchObject({ sinPrevision: 1, guardadas: 0 });
    const sinLo = cliente([FILA]);
    expect(await pasadaDeLaPrevision(dep(sinLo.c, { leerLoEntregado: async () => null }))).toMatchObject({ sinLoEntregado: 1, guardadas: 0 });

    // Que FALLE no es que no la haya (02 M4): fallo registrado, no «sin previsión».
    registrarError.mockClear();
    const caida = cliente([FILA]);
    expect(await pasadaDeLaPrevision(dep(caida.c, { prevision: async () => Promise.reject(new Error("open-meteo: HTTP 503")) }))).toMatchObject({ fallidos: 1, sinPrevision: 0, guardadas: 0 });
    expect(registrarError).toHaveBeenCalledWith("preparar_carrera.d2_prevision", expect.any(Error), { contexto: { informe: "inf-1" } });
  });

  it("tras una enviada: solo si cambia algún consejo", async () => {
    const enviada = { ...FILA, ultima: { id: "p0", estado: "aprobada", base_version: 2, tipo: "cambia_consejo", creada_at: "2027-02-18T05:45:00Z" } };
    const igual = cliente([enviada]);
    expect(await pasadaDeLaPrevision(dep(igual.c, { prevision: async () => TEMPLADO }))).toMatchObject({ guardadas: 0, sinNovedad: 1 });
    const calor = cliente([enviada]);
    expect(await pasadaDeLaPrevision(dep(calor.c))).toMatchObject({ guardadas: 1, cambiaConsejo: 1 });
  });

  it("la guía: la ventana de la carrera entera, sin respuestas", async () => {
    const { c, llamada } = cliente([{ ...FILA, tipo: "guia", athlete_id: null, d7_modo: "sin_d7", entradas: { respuestas: {}, alcance: "generico" } }]);
    const guia = prepararPorReglas({ carrera: SEVILLA as unknown as EntradaDelCatalogo, alcance: "generico", respuestas: {}, adulto: null, parametros: null, prevision: TEMPLADO, entorno: null, entornoAnterior: null, hoy: HOY, productos: [] });
    const pedida = vi.fn<PrevisionDeLaSede>(async () => TEMPLADO);
    expect(await pasadaDeLaPrevision(dep(c, { prevision: pedida, leerLoEntregado: async () => ({ d7_modo: "sin_d7", estructura: guia, enmiendas: [] }) }))).toMatchObject({ guardadas: 1 });
    expect((pedida.mock.calls[0]![0] as { hora: string }).hora).toBe((SEVILLA as Record<string, unknown>).hora_salida);
    expect((llamada("informe_prevision_guardar")!.p_contenido as ContenidoDeLaPrevision).resumen.ventana).toBeNull();
  });

  it("en seco no escribe nada (ni caduca) y devuelve las fotos", async () => {
    const { c, hubo } = cliente([FILA]);
    const r = await pasadaDeLaPrevision(dep(c, { seco: true }));
    expect(r).toMatchObject({ guardadas: 1 });
    expect(r.seco).toHaveLength(1);
    expect(r.seco![0]).toMatchObject({ informe: "inf-1", base_version: 3, guardaria: true });
    expect(hubo("informe_prevision_guardar")).toBe(false);
    expect(hubo("informes_carrera_previsiones_caducar")).toBe(false);
  });

  it("sin la 47 no es una avería; otro error, sí", async () => {
    const sin = cliente([], { caducar: { code: "PGRST202", message: "Could not find the function" } });
    expect(await pasadaDeLaPrevision(dep(sin.c))).toMatchObject({ ok: true, revisados: 0 });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const mal = cliente([], { error: { code: "42501", message: "secreto no válido" } });
    expect(await pasadaDeLaPrevision(dep(mal.c))).toMatchObject({ ok: false });
  });

  it("filaDe: lo que no se entiende, fuera; la última foto, leída", () => {
    expect(filaDe(null)).toBeNull();
    expect(filaDe({ id: "x" })).toBeNull();
    const f = filaDe({ ...FILA, d7_modo: "raro", ultima: { id: "p", estado: "aprobada", base_version: 2, tipo: "solo_tiempo", creada_at: "2027-02-18T05:45:00Z" } })!;
    expect(f.d7_modo).toBeNull();
    expect(f.ultima).toMatchObject({ estado: "aprobada", base_version: 2 });
  });
});
