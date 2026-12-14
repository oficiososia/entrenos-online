import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/ai/usage-recorder", () => ({ recordAiUsage: vi.fn(async () => null) }));
const registrarError = vi.hoisted(() => vi.fn());
vi.mock("@/lib/errores-registro", () => ({ registrarError }));

import { buildInformeListoPushPayload } from "@/lib/push/payload";

import { BIBLIOTECA_DEL_SISTEMA, MOMENTOS_DE_LA_CARGA, type Biblioteca } from "../bibliotecas/biblioteca";
import MUESTRAS from "../carreras-de-muestra.json";
import ENTORNO from "../entorno-de-muestra.json";
import { entradaDelCatalogoDeFila, type EntradaDelCatalogo } from "../modelo";
import { REGLAS_VERSION } from "../reglas";
import { serializacionCanonica } from "./enmiendas";
import { prepararPorReglas, type EstructuraDelInforme } from "./preparar";
import { MINUTOS_PARA_DAR_POR_PERDIDA } from "./ciclo";
import { marcadoresDe } from "./redaccion";
import type { Enmienda, VersionEntera } from "./queries";
import { TABLA_DE_PRODUCTOS } from "../productos";
import { SIN_EXTERNO_MENOR_DE_14, VERSION_AVISO_DEL_EXTERNO } from "../pintar-aviso-del-externo";
import { CATALOGO_DE_MUESTRA, carreraConGeles, ID_CITRICO_CARRERA, ID_GEL, ID_GEL_CAFEINA, ID_NARANJA_CARRERA, RESPUESTAS_CON_TOMAS } from "./tomas-de-muestra";
import {
  aprobar,
  bibliotecaParaGenerar,
  bibliotecasParaElegir,
  bytesComoLaBase,
  cambiarBiblioteca,
  cambiarParametro,
  cambiarRespuestas,
  columnaQueNoCabe,
  conflictosAlGuardar,
  DEPENDENCIAS,
  enmendarTexto,
  entregar,
  estructuraDe,
  generarVersion,
  huella,
  lanzar,
  mensajeDeLaBase,
  mensajeDeRespuestasNoValidas,
  motivoCorto,
  nuevaVersion,
  parametrosEditables,
  rechazar,
  reintentar,
  resumenDeCambios,
  revisionDe,
  RPC_BIBLIOTECA_AL_RECIBIR,
  RPC_MOTOR,
  TOPE_DE_VERSIONES_CON_IA_AL_DIA,
  TOPES_DE_LA_VERSION,
  validarDestino,
  type ClienteDelServidor,
  type Dependencias,
} from "./servidor";

const ID = "11111111-1111-4111-8111-111111111111";
const ATLETA = "22222222-2222-4222-8222-222222222222";
const CATALOGO = "33333333-3333-4333-8333-333333333333";

const FILA_DEL_CATALOGO = (() => {
  const fila = (MUESTRAS as Array<Record<string, unknown>>).find((f) => f.clave === "maraton-sevilla")!;
  const m = ENTORNO["maraton-sevilla"] as { sede: { lat: number; lon: number }; logistica: unknown };
  return { ...fila, id: CATALOGO, lat: m.sede.lat, lon: m.sede.lon, logistica: m.logistica };
})();
const CARRERA: EntradaDelCatalogo = entradaDelCatalogoDeFila(FILA_DEL_CATALOGO);

/** Una estructura de verdad (el motor por reglas), sin IA. */
const estructura = (respuestas = { objetivo: "terminar" as const, tiempo_objetivo_min: 240 }): EstructuraDelInforme =>
  prepararPorReglas({ carrera: CARRERA, alcance: "personal", respuestas, adulto: true, prevision: null, entorno: [], hoy: "2026-11-28" });

function version(o: Partial<VersionEntera> = {}, e: EstructuraDelInforme = estructura()): VersionEntera {
  return {
    informe_id: ID,
    n: 2,
    basada_en: 1,
    motivo: "solicitud",
    estado: "en_revision",
    clima_origen: "tipico",
    modelo: null,
    coste_usd: null,
    creada_por: null,
    creada_at: "2026-11-28T10:00:00Z",
    tomada_por: null,
    tomada_at: null,
    aprobada_por: null,
    aprobada_at: null,
    aprobacion: null,
    descartada_por: null,
    descartada_at: null,
    entradas: e.entradas,
    entradas_ia: e.entradas_ia,
    cifras: e.cifras,
    secciones: e.secciones,
    cambios: null,
    validacion: null,
    reglas_version: "pc-reglas-1.0",
    motor_version: "pc-motor-1.0",
    error_mensaje: null,
    final_hash: null,
    final: null,
    ...o,
  };
}

const enmienda = (ruta: string, despues: unknown, o: Partial<Enmienda> = {}): Enmienda => ({
  id: `e-${ruta}`,
  informe_id: ID,
  version_n: 2,
  ruta,
  antes: null,
  despues,
  motivo: null,
  autor: "coach",
  creada_at: "2026-11-28T11:00:00Z",
  retirada_por: null,
  retirada_at: null,
  conflicto_en: null,
  ...o,
});

/* ── Un cliente de mentira ───────────────────────────────────────────────── */

function clienteFalso(tablas: Record<string, unknown[]>, rpcs: Record<string, unknown> = {}) {
  const llamadas: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const c: ClienteDelServidor = {
    from: (t: string) => {
      // `eq` filtra de verdad (lo que no lleva la columna, pasa); lo demás no filtra.
      const iguales: Array<[string, unknown]> = [];
      const filas = () => (tablas[t] ?? []).filter((f) => iguales.every(([k, v]) => !(k in (f as object)) || (f as Record<string, unknown>)[k] === v));
      const cadena: Record<string, unknown> = {};
      for (const m of ["select", "in", "is", "order", "limit", "not", "gte", "lt"]) cadena[m] = () => cadena;
      cadena.eq = (k: string, v: unknown) => {
        iguales.push([k, v]);
        return cadena;
      };
      cadena.maybeSingle = () => Promise.resolve({ data: filas()[0] ?? null, error: null });
      cadena.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: filas(), error: null }).then(ok);
      return cadena;
    },
    rpc: (fn: string, args: Record<string, unknown> = {}) => {
      llamadas.push({ fn, args });
      return Promise.resolve({ data: rpcs[fn] ?? null, error: null });
    },
  };
  return { c, llamadas };
}

function dep(o: Partial<Dependencias> = {}): Dependencias {
  return {
    ...DEPENDENCIAS,
    redactor: () => null,
    prevision: () => async () => null,
    hoy: () => "2026-11-28",
    avisarAtleta: vi.fn(async () => ({ resultado: "sin_suscripcion" as const })),
    apuntarGasto: vi.fn(async () => undefined),
    ...o,
  };
}

/* ── Piezas ──────────────────────────────────────────────────────────────── */

describe("los parámetros que se cambian desde la revisión (⚙)", () => {
  it("el control numérico, solo los NUMÉRICOS con `rango_editable` (los rangos y las tablas van por `cambiarParametro`)", () => {
    const r1 = parametrosEditables("R1", null).map((p) => p.clave);
    expect(r1).toContain("techo_absoluto_gh");
    expect(r1).not.toContain("banda_media_gh");
    expect(r1).not.toContain("corte_nada_min");
    expect(parametrosEditables("R9", null).map((p) => p.clave)).not.toContain("pct_ftp");
    expect(parametrosEditables("R12", null)).toEqual([]);
  });

  it("el paso sale de los decimales y el valor, de lo aplicado en la versión", () => {
    const k = parametrosEditables("R7", { R7: { k_riegel: 1.08 } }).find((p) => p.clave === "k_riegel")!;
    expect(k).toMatchObject({ min: 1.04, max: 1.1, porDefecto: 1.06, valor: 1.08, paso: 0.01 });
    expect(parametrosEditables("R11", null).find((p) => p.clave === "mg_max_toma")).toMatchObject({ paso: 1, valor: 200 });
  });
});

describe("la revisión: las enmiendas encima y la validación final (motor/enmiendas.ts)", () => {
  it("texto, nota y ocultar; la nota va primero", () => {
    const r = revisionDe(version(), [enmienda("texto.dias_previos", "Descansa los últimos días."), enmienda("nota.cabecera", "Ánimo."), enmienda("ocultar.entorno", true)]);
    expect(r.conflictos).toEqual([]);
    expect(r.secciones.find((s) => s.clave === "dias_previos")).toMatchObject({ texto: "Descansa los últimos días.", origen: "entrenador" });
    expect(r.secciones[0]).toMatchObject({ clave: "nota", texto: "Ánimo.", origen: "entrenador" });
    expect(r.validacion?.ok).toBe(true);
  });

  it("conflicto: sección fuera del alcance, ocultar lo que no se puede, o un texto con una cifra nueva", () => {
    const r = revisionDe(version(), [enmienda("texto.portada", "Hola."), enmienda("ocultar.nutricion", true), enmienda("texto.resumen", "Toma 137 g/h.")]);
    expect(r.conflictos.map((c) => c.id).sort()).toEqual(["e-ocultar.nutricion", "e-texto.portada", "e-texto.resumen"].sort());
    expect(r.validacion?.ok).toBe(false);
  });

  it("las retiradas no cuentan; sin contenido, no hay estructura", () => {
    const r = revisionDe(version(), [enmienda("ocultar.entorno", true, { retirada_at: "2026-11-28T12:00:00Z" })]);
    expect(r.secciones.find((s) => s.clave === "entorno")?.visible).not.toBe(false);
    expect(revisionDe(version({ estado: "error", entradas: null, cifras: null, secciones: null }), []).estructura).toBeNull();
  });

  it("al guardar una versión nueva, las enmiendas que ya no encajan", () => {
    const e = estructura();
    expect(conflictosAlGuardar([enmienda("texto.resumen", "Sal tranquilo.")], () => e, e)).toEqual([]);
    expect(conflictosAlGuardar([enmienda("texto.portada", "Hola.")], () => e, e)).toEqual(["e-texto.portada"]);
    // Sin versión con la que comparar, solo aplicarlas.
    expect(conflictosAlGuardar([enmienda("texto.portada", "Hola.")], () => null, e)).toEqual(["e-texto.portada"]);
  });
});

describe("piezas", () => {
  it("la huella es sha256 de la forma canónica y no depende del orden ni de lo que no es estructura", () => {
    const e = estructura();
    expect(huella(e)).toBe(createHash("sha256").update(serializacionCanonica(e)).digest("hex"));
    expect(huella({ secciones: e.secciones, cifras: e.cifras, entradas_ia: e.entradas_ia, entradas: e.entradas })).toBe(huella(e));
    const conMas = { ...e, cambios: null, modelo: null };
    expect(huella(conMas)).toBe(huella(e));
  });

  it("destino: atleta, externo con etiqueta sin correo ni teléfono, o guía", () => {
    expect(validarDestino({ tipo: "atleta", athlete_id: ATLETA })).toEqual({ tipo: "atleta", athlete_id: ATLETA });
    const ok = { edad: "18_o_mas", informado: true };
    expect(validarDestino({ tipo: "externo", etiqueta: "  Pedro  (WA) ", ...ok })).toEqual({ tipo: "externo", etiqueta: "Pedro (WA)", edad: "18_o_mas", aviso: VERSION_AVISO_DEL_EXTERNO });
    expect(typeof validarDestino({ tipo: "externo", etiqueta: "pedro@x.es", ...ok })).toBe("string");
    expect(typeof validarDestino({ tipo: "externo", etiqueta: "Pedro 600 123 456", ...ok })).toBe("string");
    // VALIDACION-DATOS §2 y §6: con 14 o más y con la casilla del entrenador.
    expect(validarDestino({ tipo: "externo", etiqueta: "Pedro", edad: "14_a_17", informado: true })).toMatchObject({ edad: "14_a_17" });
    expect(validarDestino({ tipo: "externo", etiqueta: "Pedro", edad: "menos_de_14", informado: true })).toBe(SIN_EXTERNO_MENOR_DE_14);
    expect(validarDestino({ tipo: "externo", etiqueta: "Pedro", informado: true })).toBe("Elige su edad.");
    expect(validarDestino({ tipo: "externo", etiqueta: "Pedro", edad: "18_o_mas" })).toBe("Marca que esta persona te lo ha pedido y la has informado.");
    expect(validarDestino({ tipo: "externo", etiqueta: "Pedro", edad: "18_o_mas", informado: "sí" })).toBe("Marca que esta persona te lo ha pedido y la has informado.");
    expect(validarDestino({ tipo: "guia" })).toEqual({ tipo: "guia" });
  });

  it("los motivos de la base, en corto", () => {
    expect(mensajeDeLaBase("informe_aprobar: hay_conflictos")).toBe("Hay enmiendas en conflicto.");
    expect(mensajeDeLaBase("informe_carrera_lanzar: falta_a_mano (pegar la 30b)")).toBe("Falta pegar en la base la parte a mano (la 30b).");
    expect(mensajeDeLaBase("algo raro")).toBe("No se pudo guardar.");
  });

  it("QA B3: «no es tuyo» dice qué falla según la RPC, y cada motivo tiene su texto", () => {
    // Al lanzar aún no hay informe: lo que falla es el rol de la cuenta.
    expect(mensajeDeLaBase("informe_carrera_lanzar: no_es_tuyo")).toBe("Tu cuenta no puede preparar informes.");
    expect(mensajeDeLaBase("informe_version_abrir: no_es_tuyo")).toBe("Ese informe no es tuyo o ya no existe.");
    expect(mensajeDeLaBase("informe_carrera_lanzar: no_es_tu_atleta")).toBe("Ese atleta no es tuyo.");
    expect(mensajeDeLaBase("informe_carrera_lanzar: carrera_no_encontrada")).toBe("La carrera ya no está en el catálogo.");
    expect(mensajeDeLaBase("informes_versiones: transicion_no_valida (borrador → generando)")).toBe("Esa versión ya cambió de estado: recarga.");
    expect(mensajeDeLaBase("permission denied for function informe_carrera_lanzar")).toBe("Tu sesión no puede hacer esto: vuelve a entrar.");
    // Ningún motivo que lance la base se queda en «No se pudo guardar.».
    const sql = ["20261128160000_motor_unico", "20261128180000_seguridad_motor_unico", "20261128190000_seguridad_fase2", "20261128200000_d7_contexto", "20261128210000_ciclo_arreglos", "20261129150000_d7_revisar", "20261130110000_generacion_colgada"]
      .map((f) => readFileSync(path.resolve(__dirname, `../../../supabase/migrations/${f}.sql`), "utf8"))
      .join("\n");
    // (39) El encargo y el externo también tienen su texto.
    expect(mensajeDeLaBase("informe_carrera_lanzar: sin_encargo")).toMatch(/encargo del tratamiento/);
    const lanzados = [...sql.matchAll(/raise exception '([a-z_]+: [a-z_]+)(?:'| \()/g)].map((x) => x[1]!);
    expect(lanzados.length).toBeGreaterThan(30);
    for (const m of lanzados) expect(mensajeDeLaBase(m), m).not.toBe("No se pudo guardar.");
  });

  it("QA 3.6: «Alguna respuesta no vale.» dice cuál", () => {
    expect(mensajeDeRespuestasNoValidas({ objetivo: "terminar", tiempo_objetivo_min: 5940 })).toBe("No vale el tiempo objetivo.");
    expect(mensajeDeRespuestasNoValidas({ marca_s: 30 })).toBe("No vale el tiempo de la marca.");
    expect(mensajeDeRespuestasNoValidas({ objetivo: "ganar" })).toBe("No vale el objetivo.");
    expect(mensajeDeRespuestasNoValidas({ peso: 70 })).toBe("Alguna respuesta no vale.");
  });

  it("D1: material frente a lo entregado y qué haría la D-7", () => {
    const material = { clima: "prevision" as const, carrera_cambio: false, hidratacion: { antes: "moderada", ahora: "alta" } };
    expect(resumenDeCambios({ motivo: "d7", cambios: material }, null, "sola_si_no_cambia")).toMatchObject({ material: true, motivos: ["hidratacion"], d7: "por_revisar" });
    expect(resumenDeCambios({ motivo: "d7", cambios: { clima: "prevision", carrera_cambio: false } }, null, "sola_si_no_cambia")).toMatchObject({ material: false, d7: "salir_sola" });
    expect(resumenDeCambios({ motivo: "solicitud", cambios: null }, null, "revisar").d7).toBeNull();
    // La misma tolerancia del ritmo que la D-2 (2-dic): 1 min en la meta no es material; 3 min, sí.
    const ritmo = (d: number) => ({ clima: "prevision", carrera_cambio: false, ritmo_s: { antes: { rapido: 12000, lento: 12600 }, ahora: { rapido: 12000 + d, lento: 12600 + d } } });
    expect(resumenDeCambios({ motivo: "d7", cambios: ritmo(60) }, null, "sola_si_no_cambia")).toMatchObject({ material: false, motivos: [], d7: "salir_sola" });
    expect(resumenDeCambios({ motivo: "d7", cambios: ritmo(180) }, null, "sola_si_no_cambia")).toMatchObject({ material: true, motivos: ["ritmo_s"], d7: "por_revisar" });
  });

  it("el aviso de entrega, sin cifras y con el mismo destino que el de la D-7", () => {
    expect(buildInformeListoPushPayload(ID, " Maratón de Sevilla ")).toEqual({ title: "Preparar carrera", body: "Tu informe de Maratón de Sevilla está listo.", url: `/informe-carrera/${ID}`, tag: `informe-carrera-${ID}` });
  });
});

/* ── El ciclo ────────────────────────────────────────────────────────────── */

describe("lanzar → versión (nunca la fila)", () => {
  it("lanza, abre la v1 y la guarda como borrador por reglas, sin IA", async () => {
    const { c, llamadas } = clienteFalso(
      { informes_carrera: [{ id: ID, athlete_id: ATLETA, catalogo_id: CATALOGO, estado: "pendiente", version: 1, tipo: "personal", entradas: {} }], carreras_catalogo: [FILA_DEL_CATALOGO] },
      { [RPC_MOTOR.lanzar]: ID, [RPC_MOTOR.abrir]: 1, [RPC_MOTOR.guardar]: 1 },
    );
    const r = await lanzar(c, "coach", { destino: { tipo: "atleta", athlete_id: ATLETA }, catalogoId: CATALOGO, respuestas: { objetivo: "terminar" }, adulto: null }, dep());
    expect(r).toEqual({ ok: true, datos: { informeId: ID, n: 1, conIa: false } });
    expect(llamadas.map((l) => l.fn)).toEqual([RPC_MOTOR.lanzar, RPC_MOTOR.abrir, RPC_MOTOR.guardar]);
    const guardar = llamadas[2]!.args;
    expect(guardar).toMatchObject({ p_secreto: null, p_informe_id: ID, p_n: 1 });
    expect(guardar.p_contenido).toMatchObject({ estado: "borrador", reglas_version: REGLAS_VERSION, motor_version: "pc-motor-1.0", cambios: null, conflictos: [], modelo: null });
    expect(llamadas.some((l) => /informe_carrera_guardar|informe_aprobar/.test(l.fn))).toBe(false);
  });

  it("con algo entregado, los cambios frente a la entregada (motor/ciclo.ts)", async () => {
    const e = estructura();
    const { c, llamadas } = clienteFalso(
      { informes_carrera: [{ id: ID, athlete_id: ATLETA, catalogo_id: CATALOGO, estado: "listo", version: 1, tipo: "personal", entradas: e.entradas, cifras: e.cifras }], carreras_catalogo: [FILA_DEL_CATALOGO] },
      { [RPC_MOTOR.abrir]: 2, [RPC_MOTOR.guardar]: 2 },
    );
    expect((await generarVersion(c, "coach", ID, "regenerar", {}, dep())).ok).toBe(true);
    const cambios = (llamadas.find((l) => l.fn === RPC_MOTOR.guardar)!.args.p_contenido as { cambios: Record<string, unknown> }).cambios;
    expect(cambios).toMatchObject({ carrera_cambio: false });
    expect(cambios.hidratos_g_h).toBeUndefined();
  });

  it("MEDIO: el arrastre compara con la última versión CON contenido, no con n-1 (que puede ser un error)", async () => {
    const antes = estructura({ objetivo: "terminar", tiempo_objetivo_min: 240 });
    const ahora = estructura({ objetivo: "terminar", tiempo_objetivo_min: 300 });
    // Un marcador cuyo valor cambia de la v1 a la v3 (sale del tiempo objetivo).
    const va = marcadoresDe(antes);
    const vb = marcadoresDe(ahora);
    const conValor = Object.keys(va).find((k) => va[k] !== vb[k]);
    expect(conValor).toBeDefined();
    const nota = enmienda("nota.cabecera", `Tu ritmo: {{${conValor}}}.`, { version_n: 1 });
    const tablas = {
      informes_carrera: [{ id: ID, athlete_id: ATLETA, catalogo_id: CATALOGO, estado: "pendiente", version: 1, tipo: "personal", entradas: {}, solicitud: { objetivo: "terminar", tiempo_objetivo_min: 300 } }],
      carreras_catalogo: [FILA_DEL_CATALOGO],
      informes_carrera_versiones: [version({ n: 1, estado: "sustituida" }, antes), version({ n: 2, estado: "error", entradas: null, entradas_ia: null, cifras: null, secciones: null })],
      informes_carrera_enmiendas: [nota],
    };
    const { c, llamadas } = clienteFalso(tablas, { [RPC_MOTOR.abrir]: 3, [RPC_MOTOR.guardar]: 3 });
    expect((await generarVersion(c, "coach", ID, "regenerar", {}, dep())).ok).toBe(true);
    const k = llamadas.find((l) => l.fn === RPC_MOTOR.guardar)!.args.p_contenido as { conflictos: string[]; entradas: { respuestas: Record<string, unknown> } };
    expect(k.conflictos).toEqual([nota.id]);
  });

  it("respuestas que no valen: ni se llama a la base", async () => {
    const { c, llamadas } = clienteFalso({});
    const r = await lanzar(c, "coach", { destino: { tipo: "guia" }, catalogoId: "x", respuestas: {}, adulto: null }, dep());
    expect(r.ok).toBe(false);
    expect(llamadas).toEqual([]);
  });
});

describe("enmendar: el fondo lo valida el motor antes que la base", () => {
  it("un texto con una cifra que no está en el informe no llega a la RPC (D3)", async () => {
    const { c, llamadas } = clienteFalso({ informes_carrera_versiones: [version()] });
    const r = await enmendarTexto(c, ID, 2, "resumen", "Toma 137 ml cada vez.");
    expect(r).toMatchObject({ ok: false, error: "El texto no pasa el validador." });
    expect(r.ok ? [] : r.rechazos?.map((x) => x.clave)).toContain("cifra_sin_fuente");
    expect(llamadas).toEqual([]);
  });

  it("uno que pasa toma el borrador y se guarda", async () => {
    const { c, llamadas } = clienteFalso({ informes_carrera_versiones: [version({ estado: "borrador" })] }, { [RPC_MOTOR.tomar]: { mia: true } });
    expect((await enmendarTexto(c, ID, 2, "resumen", "Sal tranquilo y disfruta.")).ok).toBe(true);
    expect(llamadas.map((l) => l.fn)).toEqual([RPC_MOTOR.tomar, RPC_MOTOR.enmendar]);
    expect(llamadas[1]!.args).toMatchObject({ p_ruta: "texto.resumen", p_despues: "Sal tranquilo y disfruta." });
  });

  it("parámetro: con otra forma que la suya, o fuera de su `rango_editable`, no llega a la RPC", async () => {
    const { c, llamadas } = clienteFalso({ informes_carrera_versiones: [version()] });
    expect(await cambiarParametro(c, "coach", ID, 2, "R1", "banda_media_gh", 40, dep())).toEqual({ ok: false, error: "Entre 20 y 60." });
    expect(await cambiarParametro(c, "coach", ID, 2, "R1", "banda_media_gh", { min: 50, max: 30 }, dep())).toMatchObject({ ok: false });
    expect(await cambiarParametro(c, "coach", ID, 2, "R1", "techo_absoluto_gh", 120, dep())).toEqual({ ok: false, error: "Entre 60 y 90." });
    expect(await cambiarParametro(c, "coach", ID, 2, "R1", "corte_nada_min", 50, dep())).toEqual({ ok: false, error: "Ese parámetro no se puede cambiar." });
    expect(llamadas).toEqual([]);
  });

  it("parámetro que es un rango o una tabla por distancia (R1, R5, R9): también se guarda", async () => {
    const tablas = { informes_carrera_versiones: [version()], informes_carrera: [{ id: ID, athlete_id: ATLETA, catalogo_id: CATALOGO, estado: "pendiente", version: 1, tipo: "personal", entradas: {} }], carreras_catalogo: [FILA_DEL_CATALOGO] };
    for (const [regla, clave, valor] of [
      ["R1", "banda_media_gh", { min: 30, max: 50 }],
      ["R5", "dias", { marathon: { min: 10, max: 20 } }],
      ["R9", "pct_ftp", { "70.3": { min: 70, max: 80 } }],
    ] as const) {
      const { c, llamadas } = clienteFalso(tablas, { [RPC_MOTOR.abrir]: 3, [RPC_MOTOR.guardar]: 3 });
      expect(await cambiarParametro(c, "coach", ID, 2, regla, clave, valor, dep()), clave).toMatchObject({ ok: true });
      expect(llamadas[0]!.args).toMatchObject({ p_ruta: `parametro.${regla.toLowerCase()}.${clave}`, p_despues: valor });
    }
  });

  it("parámetro dentro del rango: enmienda (regla en minúsculas) y versión nueva", async () => {
    const { c, llamadas } = clienteFalso(
      { informes_carrera_versiones: [version()], informes_carrera: [{ id: ID, athlete_id: ATLETA, catalogo_id: CATALOGO, estado: "pendiente", version: 1, tipo: "personal", entradas: {} }], carreras_catalogo: [FILA_DEL_CATALOGO] },
      { [RPC_MOTOR.abrir]: 3, [RPC_MOTOR.guardar]: 3 },
    );
    const r = await cambiarParametro(c, "coach", ID, 2, "R1", "techo_absoluto_gh", 80, dep());
    expect(r).toMatchObject({ ok: true, datos: { n: 3 } });
    expect(llamadas.map((l) => l.fn)).toEqual([RPC_MOTOR.enmendar, RPC_MOTOR.abrir, RPC_MOTOR.guardar]);
    expect(llamadas[0]!.args).toMatchObject({ p_ruta: "parametro.r1.techo_absoluto_gh", p_despues: 80 });
  });
});

describe("el tope de gasto: versiones con IA por informe y día", () => {
  const conIa = (n: number) => ({ informe_id: ID, n, motivo: "regenerar", estado: "sustituida", modelo: "claude-x", creada_at: "2026-11-28T09:00:00Z" });
  const tablas = (versiones: unknown[]) => ({
    informes_carrera: [{ id: ID, athlete_id: ATLETA, catalogo_id: CATALOGO, estado: "pendiente", version: 1, tipo: "personal", entradas: {} }],
    carreras_catalogo: [FILA_DEL_CATALOGO],
    informes_carrera_versiones: versiones,
  });

  it("propuesto: 5", () => expect(TOPE_DE_VERSIONES_CON_IA_AL_DIA).toBe(5));

  it("por debajo del tope, la IA redacta", async () => {
    const redactor = vi.fn(async () => ({ texto: null, uso: null }));
    const { c } = clienteFalso(tablas([conIa(1), conIa(2)]), { [RPC_MOTOR.abrir]: 3, [RPC_MOTOR.guardar]: 3 });
    const r = await generarVersion(c, "coach", ID, "regenerar", {}, dep({ redactor: () => redactor as never }));
    expect(r.ok && r.datos.aviso).toBeFalsy();
    expect(redactor).toHaveBeenCalled();
  });

  it("al llegar al tope, sale por reglas, no llama a la IA y avisa", async () => {
    const redactor = vi.fn(async () => ({ texto: null, uso: null }));
    const versiones = Array.from({ length: TOPE_DE_VERSIONES_CON_IA_AL_DIA }, (_, i) => conIa(i + 1));
    // Las de otro día o sin IA no cuentan.
    versiones.push({ ...conIa(9), creada_at: "2026-11-27T23:00:00Z" }, { ...conIa(10), modelo: null as unknown as string });
    const { c, llamadas } = clienteFalso(tablas(versiones), { [RPC_MOTOR.abrir]: 11, [RPC_MOTOR.guardar]: 11 });
    const r = await generarVersion(c, "coach", ID, "regenerar", {}, dep({ redactor: () => redactor as never }));
    expect(r).toMatchObject({ ok: true, datos: { n: 11, conIa: false, aviso: expect.stringContaining("tope 5") } });
    expect(redactor).not.toHaveBeenCalled();
    expect((llamadas.find((l) => l.fn === RPC_MOTOR.guardar)!.args.p_contenido as { modelo: unknown }).modelo).toBeNull();
  });

  it("el tope es un parámetro: con 2, la tercera ya va por reglas", async () => {
    const redactor = vi.fn(async () => ({ texto: null, uso: null }));
    const { c } = clienteFalso(tablas([conIa(1), conIa(2)]), { [RPC_MOTOR.abrir]: 3, [RPC_MOTOR.guardar]: 3 });
    const r = await generarVersion(c, "coach", ID, "regenerar", {}, dep({ redactor: () => redactor as never, topeDeVersionesConIa: 2 }));
    expect(r).toMatchObject({ ok: true, datos: { conIa: false, aviso: expect.stringContaining("tope 2") } });
    expect(redactor).not.toHaveBeenCalled();
  });

  it("con la cuota de IA del entrenador agotada (R2-M2), sale por reglas aunque el informe no llegue a su tope", async () => {
    const redactor = vi.fn(async () => ({ texto: null, uso: null }));
    const cuotaDeIaAgotada = vi.fn(async () => true);
    const { c } = clienteFalso(tablas([conIa(1)]), { [RPC_MOTOR.abrir]: 2, [RPC_MOTOR.guardar]: 2 });
    const r = await generarVersion(c, "coach", ID, "regenerar", {}, dep({ redactor: () => redactor as never, cuotaDeIaAgotada }));
    expect(r).toMatchObject({ ok: true, datos: { conIa: false, aviso: expect.stringContaining("tope de uso de la IA") } });
    expect(cuotaDeIaAgotada).toHaveBeenCalledWith(c, "coach");
    expect(redactor).not.toHaveBeenCalled();
  });
});

describe("el gasto de la IA: si no se puede apuntar, se registra (auditoría 2026-12, 02 M4)", () => {
  it("la versión se guarda igual, pero el fallo no se traga: va a `registrarError`", async () => {
    const tablas = {
      informes_carrera: [{ id: ID, athlete_id: ATLETA, catalogo_id: CATALOGO, estado: "pendiente", version: 1, tipo: "personal", entradas: {} }],
      carreras_catalogo: [FILA_DEL_CATALOGO],
      informes_carrera_versiones: [],
    };
    const uso = { modelo: "claude-x", entrada: 100, salida: 50, cache: 0 };
    const redactor = vi.fn(async () => ({ textos: {}, uso }));
    const apuntarGasto = vi.fn(async () => {
      throw new Error("ai_usage caído");
    });
    registrarError.mockClear();
    const { c, llamadas } = clienteFalso(tablas, { [RPC_MOTOR.abrir]: 1, [RPC_MOTOR.guardar]: 1 });
    const r = await generarVersion(c, "coach", ID, "regenerar", {}, dep({ redactor: () => redactor as never, apuntarGasto }));
    expect(apuntarGasto).toHaveBeenCalled();
    expect(r.ok).toBe(true);
    expect(llamadas.some((l) => l.fn === RPC_MOTOR.guardar)).toBe(true);
    expect(registrarError).toHaveBeenCalledWith(
      "preparar_carrera.apuntar_gasto",
      expect.any(Error),
      expect.objectContaining({ userId: "coach", contexto: expect.objectContaining({ informe: ID, n: 1, modelo: "claude-x" }) }),
    );
  });
});

describe("rechazar (D12): el motivo, con el mismo validador de enlaces, correos y teléfonos", () => {
  it("un enlace se rechaza siempre (la expresión global no guarda estado entre llamadas)", async () => {
    const { c, llamadas } = clienteFalso({});
    for (let i = 0; i < 3; i++) {
      const r = await rechazar(c, ID, "Mira www.ejemplo.es");
      expect(r.ok ? [] : r.rechazos?.map((x) => x.clave)).toContain("enlace");
    }
    expect((await rechazar(c, ID, "Escríbeme a a@b.es")).ok).toBe(false);
    expect((await rechazar(c, ID, "Llama al 600 123 456")).ok).toBe(false);
    expect(llamadas).toEqual([]);
  });

  it("BAJO: el mismo validador que la base (la 34): una fecha no es un teléfono; nueve cifras, sí", async () => {
    // La expresión de la cabecera de 20261128210000_ciclo_arreglos.sql, copiada tal cual.
    const DE_LA_BASE = /\+?[0-9](?:[ .-]?[0-9]){8,}/;
    const casos = ["Vuelve a pedirlo tras el 12-12-2026.", "Hasta el 2027-02-21 no.", "Llama al 600 123 456", "+34 600123456", "600-12-34-56", "Faltan 10 000 m"];
    for (const t of casos) {
      const { c } = clienteFalso({}, { [RPC_MOTOR.rechazar]: true });
      const r = await rechazar(c, ID, t);
      expect(r.ok ? [] : (r.rechazos ?? []).map((x) => x.clave).filter((k) => k === "telefono"), t).toEqual(DE_LA_BASE.test(t) ? ["telefono"] : []);
    }
    const { c, llamadas } = clienteFalso({}, { [RPC_MOTOR.rechazar]: true });
    expect(await rechazar(c, ID, "Vuelve a pedirlo tras el 12-12-2026.")).toEqual({ ok: true, datos: null });
    expect(llamadas.map((l) => l.fn)).toEqual([RPC_MOTOR.rechazar]);
    // Como la base: cualquier «@» y un enlace sin mirar mayúsculas.
    for (const t of ["Pregunta a @entrenador", "Mira WWW.EJEMPLO.ES", "HTTPS://x.es"]) expect((await rechazar(c, ID, t)).ok, t).toBe(false);
  });
});

describe("aprobar y entregar", () => {
  it("con una enmienda en conflicto no aprueba", async () => {
    const { c, llamadas } = clienteFalso({ informes_carrera_versiones: [version()], informes_carrera_enmiendas: [enmienda("texto.portada", "Hola.")] });
    expect(await aprobar(c, ID, 2, "sola_si_no_cambia")).toMatchObject({ ok: false });
    expect(llamadas.some((l) => l.fn === RPC_MOTOR.aprobar)).toBe(false);
  });

  it("aprueba la estructura final con su huella", async () => {
    const { c, llamadas } = clienteFalso({ informes_carrera_versiones: [version()], informes_carrera_enmiendas: [enmienda("texto.dias_previos", "Descansa.")] }, { [RPC_MOTOR.aprobar]: 2 });
    expect((await aprobar(c, ID, 2, "sola_si_no_cambia")).ok).toBe(true);
    const a = llamadas.find((l) => l.fn === RPC_MOTOR.aprobar)!.args;
    expect(a).toMatchObject({ p_informe_id: ID, p_n: 2, p_d7_modo: "sola_si_no_cambia" });
    const final = a.p_final as EstructuraDelInforme;
    expect(a.p_hash).toBe(huella(final));
    expect(final.secciones.find((s) => s.clave === "dias_previos")!.origen).toBe("entrenador");
    expect(estructuraDe(final)).not.toBeNull();
  });

  it("entrega por Nexo (push) y deja la fila de entrega con su resultado", async () => {
    const avisar = vi.fn(async () => ({ resultado: "sin_suscripcion" as const }));
    const { c, llamadas } = clienteFalso({
      informes_carrera: [{ id: ID, athlete_id: ATLETA, catalogo_id: CATALOGO, estado: "pendiente", version: 1, entradas: { carrera: { nombre: "Maratón de Sevilla" } } }],
      informes_carrera_versiones: [{ informe_id: ID, n: 2, estado: "aprobada", motivo: "solicitud" }],
    });
    const r = await entregar(c, ID, 2, ["nexo"], dep({ avisarAtleta: avisar }));
    expect(r).toEqual({ ok: true, datos: [{ canal: "nexo", resultado: "sin_suscripcion" }] });
    expect(avisar).toHaveBeenCalledWith(c, ATLETA, ID, "Maratón de Sevilla");
    expect(llamadas).toEqual([{ fn: RPC_MOTOR.entregar, args: { p_secreto: null, p_informe_id: ID, p_n: 2, p_canal: "nexo", p_resultado: "sin_suscripcion" } }]);
  });

  it("BAJO: el push «está listo» sale DESPUÉS de que la entrega funcione; si la base no entrega, no sale", async () => {
    const tablas = {
      informes_carrera: [{ id: ID, athlete_id: ATLETA, catalogo_id: CATALOGO, estado: "pendiente", version: 1, entradas: { carrera: { nombre: "Maratón de Sevilla" } } }],
      informes_carrera_versiones: [{ informe_id: ID, n: 2, estado: "aprobada", motivo: "solicitud" }],
    };
    const orden: string[] = [];
    const enviar = vi.fn(async () => {
      orden.push("push");
      return "ok" as const;
    });
    const { c, llamadas } = clienteFalso(tablas, { [RPC_MOTOR.entregar]: "ent-1" });
    const rpc = c.rpc.bind(c);
    c.rpc = (fn, args) => {
      orden.push(fn);
      return rpc(fn, args);
    };
    expect(await entregar(c, ID, 2, ["nexo"], dep({ avisarAtleta: async () => ({ resultado: "ok", enviar }) }))).toEqual({ ok: true, datos: [{ canal: "nexo", resultado: "ok" }] });
    expect(orden).toEqual([RPC_MOTOR.entregar, "push"]);
    expect(llamadas.filter((l) => l.fn === RPC_MOTOR.entregar)).toHaveLength(1);

    // La base se niega: no se manda nada.
    const mal = clienteFalso(tablas);
    mal.c.rpc = async (fn) => ({ data: null, error: { code: "55000", message: `${fn}: no_aprobada` } });
    const enviar2 = vi.fn(async () => "ok" as const);
    expect(await entregar(mal.c, ID, 2, ["nexo"], dep({ avisarAtleta: async () => ({ resultado: "ok", enviar: enviar2 }) }))).toMatchObject({ ok: false });
    expect(enviar2).not.toHaveBeenCalled();

    // El envío falla después: una segunda fila con «fallo» (la de entrega solo se añade).
    const falla = clienteFalso(tablas, { [RPC_MOTOR.entregar]: "ent-1" });
    expect(await entregar(falla.c, ID, 2, ["nexo"], dep({ avisarAtleta: async () => ({ resultado: "ok", enviar: async () => "fallo" as const }) }))).toEqual({ ok: true, datos: [{ canal: "nexo", resultado: "fallo" }] });
    expect(falla.llamadas.filter((l) => l.fn === RPC_MOTOR.entregar).map((l) => l.args.p_resultado)).toEqual(["ok", "fallo"]);
  });

  it("petición pública: `nexo` = «En su enlace», `sin_proveedor` y SIN push", async () => {
    const avisar = vi.fn(async () => ({ resultado: "ok" as const, enviar: async () => "ok" as const }));
    const { c, llamadas } = clienteFalso(
      {
        informes_carrera: [{ id: ID, peticion_id: "11111111-1111-4111-8111-111111111111", catalogo_id: CATALOGO, estado: "pendiente", version: 1, tipo: "personal", origen: "publica", entradas: {} }],
        informes_carrera_versiones: [{ informe_id: ID, n: 2, estado: "aprobada", motivo: "solicitud" }],
      },
      { [RPC_MOTOR.entregar]: "ent-1" },
    );
    expect(await entregar(c, ID, 2, ["nexo", "pdf"], dep({ avisarAtleta: avisar }))).toEqual({
      ok: true,
      datos: [
        { canal: "nexo", resultado: "sin_proveedor" },
        { canal: "pdf", resultado: "ok" },
      ],
    });
    expect(avisar).not.toHaveBeenCalled();
    expect(llamadas.filter((l) => l.fn === RPC_MOTOR.entregar).map((l) => l.args)).toEqual([
      { p_secreto: null, p_informe_id: ID, p_n: 2, p_canal: "nexo", p_resultado: "sin_proveedor" },
      { p_secreto: null, p_informe_id: ID, p_n: 2, p_canal: "pdf", p_resultado: "ok" },
    ]);
  });

  it("`nexo` sin atleta ni petición (un externo, una guía): no", async () => {
    const avisar = vi.fn(async () => ({ resultado: "ok" as const }));
    for (const fila of [
      { id: ID, etiqueta: "Pedro (WA)", catalogo_id: CATALOGO, estado: "pendiente", version: 1, tipo: "personal", entradas: {} },
      { id: ID, catalogo_id: CATALOGO, estado: "pendiente", version: 1, tipo: "guia", entradas: {} },
    ]) {
      const { c, llamadas } = clienteFalso({ informes_carrera: [fila], informes_carrera_versiones: [{ informe_id: ID, n: 2, estado: "aprobada", motivo: "solicitud" }] });
      expect(await entregar(c, ID, 2, ["nexo"], dep({ avisarAtleta: avisar }))).toEqual({ ok: false, error: "Nexo solo para atletas con la app." });
      expect(llamadas.some((l) => l.fn === RPC_MOTOR.entregar)).toBe(false);
    }
    expect(avisar).not.toHaveBeenCalled();
  });

  it("PDF: lo apunta como entregado (la hoja A4 ya se guardó)", async () => {
    const { c, llamadas } = clienteFalso({
      informes_carrera: [{ id: ID, etiqueta: "Pedro (WA)", catalogo_id: CATALOGO, estado: "pendiente", version: 1, entradas: {} }],
      informes_carrera_versiones: [{ informe_id: ID, n: 2, estado: "aprobada", motivo: "solicitud" }],
    });
    expect(await entregar(c, ID, 2, ["pdf"], dep())).toEqual({ ok: true, datos: [{ canal: "pdf", resultado: "ok" }] });
    expect(llamadas[0]!.args).toMatchObject({ p_canal: "pdf", p_resultado: "ok" });
  });

  it("correo: sin envío automático, lo apunta el entrenador cuando lo ha mandado él («enviado_por_entrenador»: ni «ok» sin prueba ni «sin proveedor»)", async () => {
    const { c, llamadas } = clienteFalso({
      informes_carrera: [{ id: ID, etiqueta: "Pedro (WA)", catalogo_id: CATALOGO, estado: "pendiente", version: 1, entradas: {} }],
      informes_carrera_versiones: [{ informe_id: ID, n: 2, estado: "aprobada", motivo: "solicitud" }],
    });
    expect(await entregar(c, ID, 2, ["correo"], dep())).toEqual({ ok: true, datos: [{ canal: "correo", resultado: "enviado_por_entrenador" }] });
    expect(llamadas[0]!.args).toMatchObject({ p_canal: "correo", p_resultado: "enviado_por_entrenador" });
  });
});

/* ── Los productos de las tomas (NUTRICION-TOMAS §2) ─────────────────────── */

describe("generar lee los productos del catálogo y llegan a las tomas", () => {
  const FILA_CON_GELES = { ...FILA_DEL_CATALOGO, fecha: "2026-12-06", avituallamientos: carreraConGeles().avituallamientos };
  const expediente = (solicitud: Record<string, unknown>) => ({ id: ID, athlete_id: ATLETA, catalogo_id: CATALOGO, estado: "pendiente", version: 1, tipo: "personal", entradas: {}, solicitud, adulto: true });

  function conContador(tablas: Record<string, unknown[]>, rpcs: Record<string, unknown>) {
    const f = clienteFalso(tablas, rpcs);
    const pedidas: string[] = [];
    const ids: unknown[][] = [];
    const from = f.c.from;
    f.c.from = (t: string) => {
      pedidas.push(t);
      const cadena = from(t);
      if (t === TABLA_DE_PRODUCTOS) {
        const inOriginal = cadena.in;
        cadena.in = (k: string, v: unknown[]) => {
          ids.push(v);
          return inOriginal(k, v);
        };
      }
      return cadena;
    };
    return { ...f, pedidas, ids };
  }

  it("UNA consulta con los elegidos y los de la carrera; los suyos, en su orden, y los de la carrera, en la foto", async () => {
    const { c, llamadas, pedidas, ids } = conContador(
      { informes_carrera: [expediente(RESPUESTAS_CON_TOMAS)], carreras_catalogo: [FILA_CON_GELES], [TABLA_DE_PRODUCTOS]: CATALOGO_DE_MUESTRA },
      { [RPC_MOTOR.abrir]: 1, [RPC_MOTOR.guardar]: 1 },
    );
    const r = await generarVersion(c, "coach", ID, "solicitud", {}, dep({ hoy: () => "2026-11-29" }));
    expect(r.ok).toBe(true);
    expect(pedidas.filter((t) => t === TABLA_DE_PRODUCTOS)).toHaveLength(1);
    expect(ids[0]).toEqual([ID_GEL, ID_GEL_CAFEINA, ID_NARANJA_CARRERA, ID_CITRICO_CARRERA].sort());
    const contenido = llamadas.find((l) => l.fn === RPC_MOTOR.guardar)!.args.p_contenido as { cifras: { plan: { tomas: { estado: string; productos: Array<{ producto_id: string; certeza: string | null }>; cafeina: { aplica: boolean } } } } };
    const t = contenido.cifras.plan.tomas;
    expect(t.estado).toBe("plan");
    expect(t.productos.map((p) => p.producto_id)).toEqual([ID_GEL, ID_GEL_CAFEINA, ID_NARANJA_CARRERA, ID_CITRICO_CARRERA]);
    expect(t.productos.slice(2).every((p) => p.certeza === "probable")).toBe(true);
    expect(t.cafeina.aplica).toBe(true);
  });

  it("sin productos elegidos ni de la carrera, no pregunta al catálogo", async () => {
    const { c, pedidas } = conContador({ informes_carrera: [expediente({ objetivo: "terminar" })], carreras_catalogo: [FILA_DEL_CATALOGO] }, { [RPC_MOTOR.abrir]: 1, [RPC_MOTOR.guardar]: 1 });
    expect((await generarVersion(c, "coach", ID, "solicitud", {}, dep())).ok).toBe(true);
    expect(pedidas).not.toContain(TABLA_DE_PRODUCTOS);
  });

  it("si el catálogo no se puede leer, la versión queda en error (nunca unas tomas sin sus productos)", async () => {
    const { c, llamadas } = conContador({ informes_carrera: [expediente(RESPUESTAS_CON_TOMAS)], carreras_catalogo: [FILA_CON_GELES] }, { [RPC_MOTOR.abrir]: 1, [RPC_MOTOR.guardar]: 1 });
    const from = c.from;
    c.from = (t: string) => {
      if (t !== TABLA_DE_PRODUCTOS) return from(t);
      const cadena = from(t);
      cadena.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: null, error: { code: "XX000", message: "caída" } }).then(ok);
      return cadena;
    };
    const r = await generarVersion(c, "coach", ID, "solicitud", {}, dep());
    expect(r).toEqual({ ok: false, error: "No se pudieron leer los productos del catálogo." });
    expect(llamadas.find((l) => l.fn === RPC_MOTOR.guardar)!.args.p_contenido).toMatchObject({ estado: "error", error_mensaje: "sin_productos_del_catalogo" });
  });

  it("la guía no lee productos (no hay plan de nadie)", async () => {
    const { c, pedidas } = conContador(
      { informes_carrera: [{ ...expediente({}), tipo: "guia", athlete_id: null }], carreras_catalogo: [FILA_CON_GELES], [TABLA_DE_PRODUCTOS]: CATALOGO_DE_MUESTRA },
      { [RPC_MOTOR.abrir]: 1, [RPC_MOTOR.guardar]: 1 },
    );
    expect((await generarVersion(c, "coach", ID, "solicitud", {}, dep())).ok).toBe(true);
    expect(pedidas).not.toContain(TABLA_DE_PRODUCTOS);
  });

  it("«No vale …» nombra también la cafeína y los productos", () => {
    expect(mensajeDeRespuestasNoValidas({ cafeina_quiere: "quizá" })).toBe("No vale la cafeína en carrera.");
    expect(mensajeDeRespuestasNoValidas({ productos: [{ ref: "no-es-un-uuid" }] })).toBe("No vale lo que va a tomar en carrera.");
  });
});

describe("cambiarRespuestas: las dos de la cafeína, una sola versión nueva", () => {
  it("una enmienda por respuesta y UNA versión", async () => {
    const e = estructura();
    const { c, llamadas } = clienteFalso(
      {
        informes_carrera: [{ id: ID, athlete_id: ATLETA, catalogo_id: CATALOGO, estado: "pendiente", version: 1, tipo: "personal", entradas: {}, version_borrador: 2 }],
        carreras_catalogo: [FILA_DEL_CATALOGO],
        informes_carrera_versiones: [version({ n: 2, estado: "en_revision" }, e)],
      },
      { [RPC_MOTOR.abrir]: 3, [RPC_MOTOR.guardar]: 3 },
    );
    const r = await cambiarRespuestas(c, "coach", ID, 2, { cafeina_quiere: "si", cafeina_probada: "si" }, dep());
    expect(r.ok).toBe(true);
    expect(llamadas.filter((l) => l.fn === RPC_MOTOR.enmendar).map((l) => l.args.p_ruta)).toEqual(["respuesta.cafeina_quiere", "respuesta.cafeina_probada"]);
    expect(llamadas.filter((l) => l.fn === RPC_MOTOR.abrir)).toHaveLength(1);
  });

  it("una que no vale para ahí y no abre versión", async () => {
    const { c, llamadas } = clienteFalso({ informes_carrera_versiones: [version({ n: 2 })] });
    const r = await cambiarRespuestas(c, "coach", ID, 2, { cafeina_quiere: "quizá" }, dep());
    expect(r.ok).toBe(false);
    expect(llamadas.some((l) => l.fn === RPC_MOTOR.abrir || l.fn === RPC_MOTOR.enmendar)).toBe(false);
  });
});

/* ── La generación que no se queda colgada (30-nov, Carla v4) ────────────── */

describe("generar: la versión abierta NUNCA se queda `generando`", () => {
  const EXP = { id: ID, athlete_id: ATLETA, catalogo_id: CATALOGO, estado: "pendiente", version: 1, tipo: "personal", entradas: {}, solicitud: { objetivo: "terminar" } };

  /** Un cliente cuyo `guardar` del BORRADOR lo rechaza la base (el de `error`, no). */
  function conGuardarRechazado(mensaje: string, code = "23514") {
    const f = clienteFalso({ informes_carrera: [EXP], carreras_catalogo: [FILA_DEL_CATALOGO] }, { [RPC_MOTOR.abrir]: 4, [RPC_MOTOR.guardar]: 4 });
    const rpc = f.c.rpc;
    f.c.rpc = (fn: string, args: Record<string, unknown> = {}) => {
      const p = rpc(fn, args);
      if (fn === RPC_MOTOR.guardar && (args.p_contenido as { estado?: string }).estado === "borrador") return Promise.resolve({ data: null, error: { code, message: mensaje } });
      return p;
    };
    return f;
  }

  it("EL CASO: la base rechaza el borrador por un CHECK → la versión queda en `error` con el motivo y lo gastado en la IA", async () => {
    const { c, llamadas } = conGuardarRechazado('new row for relation "informes_carrera_versiones" violates check constraint "informes_carrera_versiones_cifras_check"');
    const redactor = vi.fn(async () => ({ textos: null, uso: { modelo: "anthropic/claude-opus-5-5", entrada: 9881, salida: 2357, cache: 0 } }));
    const r = await generarVersion(c, "coach", ID, "solicitud", {}, dep({ redactor: () => redactor as never }));
    expect(r).toEqual({ ok: false, error: "La base no la guardó (informes_carrera_versiones_cifras_check)." });
    const guardados = llamadas.filter((l) => l.fn === RPC_MOTOR.guardar).map((l) => l.args.p_contenido as Record<string, unknown>);
    expect(guardados.map((x) => x.estado)).toEqual(["borrador", "error"]);
    expect(guardados[1]).toMatchObject({ estado: "error", error_mensaje: "guardar:informes_carrera_versiones_cifras_check", modelo: "anthropic/claude-opus-5-5" });
    expect(guardados[1]!.coste_usd).toBeGreaterThan(0);
  });

  it("un motivo de la RPC también se apunta (la versión ya no estaba abierta)", async () => {
    const { c, llamadas } = conGuardarRechazado("informe_version_guardar: version_no_abierta", "55000");
    const r = await generarVersion(c, "coach", ID, "solicitud", {}, dep());
    expect(r.ok).toBe(false);
    expect(llamadas.filter((l) => l.fn === RPC_MOTOR.guardar).at(-1)!.args.p_contenido).toMatchObject({ estado: "error", error_mensaje: "guardar:version_no_abierta", modelo: null });
  });

  it("si el motor revienta, también: `fallo_del_motor`", async () => {
    const { c, llamadas } = clienteFalso({ informes_carrera: [EXP], carreras_catalogo: [FILA_DEL_CATALOGO] }, { [RPC_MOTOR.abrir]: 1, [RPC_MOTOR.guardar]: 1 });
    const r = await generarVersion(c, "coach", ID, "solicitud", {}, dep({ hoy: () => { throw new Error("reloj roto"); } }));
    expect(r.ok).toBe(false);
    expect(llamadas.filter((l) => l.fn === RPC_MOTOR.guardar).at(-1)!.args.p_contenido).toMatchObject({ estado: "error", error_mensaje: "fallo_del_motor" });
  });

  it("con `segundoPlano`: devuelve en cuanto abre la versión (sin esperar al motor) y la rellena después", async () => {
    const { c, llamadas } = clienteFalso({ informes_carrera: [EXP], carreras_catalogo: [FILA_DEL_CATALOGO] }, { [RPC_MOTOR.abrir]: 2, [RPC_MOTOR.guardar]: 2 });
    const tareas: Array<() => Promise<unknown>> = [];
    const r = await generarVersion(c, "coach", ID, "regenerar", {}, dep({ segundoPlano: (t) => void tareas.push(t) }));
    expect(r).toEqual({ ok: true, datos: { informeId: ID, n: 2, conIa: false, enCurso: true } });
    expect(llamadas.map((l) => l.fn)).toEqual([RPC_MOTOR.abrir]);
    expect(tareas).toHaveLength(1);
    await tareas[0]!();
    expect(llamadas.find((l) => l.fn === RPC_MOTOR.guardar)!.args.p_contenido).toMatchObject({ estado: "borrador" });
  });

  it("con `segundoPlano`, un fallo después de responder también marca la versión (y la tarea nunca lanza)", async () => {
    const { c, llamadas } = conGuardarRechazado('violates check constraint "informes_carrera_versiones_cifras_check"');
    const tareas: Array<() => Promise<unknown>> = [];
    const r = await generarVersion(c, "coach", ID, "solicitud", {}, dep({ segundoPlano: (t) => void tareas.push(t) }));
    expect(r.ok && r.datos.enCurso).toBe(true);
    await expect(tareas[0]!()).resolves.toMatchObject({ ok: false });
    expect(llamadas.filter((l) => l.fn === RPC_MOTOR.guardar).at(-1)!.args.p_contenido).toMatchObject({ estado: "error" });
  });

  it("el aviso del tope de IA llega aunque la versión se rellene después", async () => {
    const conIa = (n: number) => ({ informe_id: ID, n, motivo: "regenerar", estado: "sustituida", modelo: "claude-x", creada_at: "2026-11-28T09:00:00Z" });
    const { c } = clienteFalso({ informes_carrera: [EXP], carreras_catalogo: [FILA_DEL_CATALOGO], informes_carrera_versiones: [conIa(1), conIa(2)] }, { [RPC_MOTOR.abrir]: 3, [RPC_MOTOR.guardar]: 3 });
    const r = await generarVersion(c, "coach", ID, "regenerar", {}, dep({ redactor: () => (async () => ({ textos: null, uso: null })) as never, topeDeVersionesConIa: 2, segundoPlano: () => undefined }));
    expect(r).toMatchObject({ ok: true, datos: { enCurso: true, conIa: false, aviso: expect.stringContaining("tope 2") } });
  });
});

describe("lo que cabe en la base", () => {
  it("los topes son los de los CHECK de la versión y de la fila (motor único; `cifras`, la 43)", () => {
    const migracion = (f: string) => readFileSync(path.resolve(__dirname, "../../../supabase/migrations", f), "utf8");
    for (const [col, tope] of Object.entries(TOPES_DE_LA_VERSION)) {
      // La última que lo fija: `cifras` lo sube la 43 (64 KB); lo demás sigue como en el motor único.
      const sql = migracion(col === "cifras" ? "20261130120000_cifras_64kb.sql" : "20261128160000_motor_unico.sql");
      const re = new RegExp(`octet_length\\(${col}::text\\) <= (\\d+)`, "g");
      const vistos = [...sql.matchAll(re)].map((m) => Number(m[1]));
      expect(vistos.length, col).toBeGreaterThan(0);
      for (const v of vistos) expect(v, col).toBe(tope);
    }
  });

  it("mide como Postgres (`\": \"` y `\", \"`) y dice la primera columna que no cabe, antes de la IA", () => {
    expect(bytesComoLaBase({ a: [1, 2], b: "ñ" })).toBe('{"a": [1, 2], "b": "ñ"}'.length + 1);
    expect(columnaQueNoCabe({ cifras: { x: "a".repeat(100) } })).toBeNull();
    const grande = { plan: { tomas: "x".repeat(TOPES_DE_LA_VERSION.cifras) } };
    expect(columnaQueNoCabe({ entradas: {}, cifras: grande })).toMatch(/^demasiado_grande:cifras:\d+:65536$/);
  });

  it("el motivo corto de la base: el de la RPC, el nombre del CHECK o el código (nunca datos)", () => {
    expect(motivoCorto({ message: "informe_version_guardar: version_no_abierta" })).toBe("version_no_abierta");
    expect(motivoCorto({ code: "23514", message: 'new row for relation "x" violates check constraint "informes_carrera_versiones_cifras_check"' })).toBe("informes_carrera_versiones_cifras_check");
    expect(motivoCorto({ code: "22P02", message: 'invalid input syntax for type uuid: "Carla"' })).toBe("22P02");
  });
});

describe("reintentar una versión fallida o colgada", () => {
  const EXP = { id: ID, athlete_id: ATLETA, catalogo_id: CATALOGO, estado: "listo", version: 3, tipo: "personal", entradas: {}, solicitud: { objetivo: "terminar" } };
  const ligera = (n: number, estado: string, motivo = "solicitud", creada_at = "2026-11-30T17:20:12Z") => ({ informe_id: ID, n, estado, motivo, creada_at });
  const AHORA = () => new Date("2026-11-30T17:25:00Z");
  const TARDE = () => new Date("2026-11-30T17:45:00Z");
  const conVersiones = (vs: unknown[], rpcs: Record<string, unknown> = {}) =>
    clienteFalso({ informes_carrera: [EXP], carreras_catalogo: [FILA_DEL_CATALOGO], informes_carrera_versiones: vs }, { [RPC_MOTOR.abrir]: 5, [RPC_MOTOR.guardar]: 5, ...rpcs });

  it("una en `error`: abre otra con el mismo motivo", async () => {
    const { c, llamadas } = conVersiones([ligera(3, "entregada"), ligera(4, "error", "respuestas")]);
    expect((await reintentar(c, "coach", ID, 4, dep({ ahora: AHORA }))).ok).toBe(true);
    expect(llamadas.find((l) => l.fn === RPC_MOTOR.abrir)!.args).toMatchObject({ p_motivo: "respuestas" });
    expect(llamadas.some((l) => l.fn === RPC_MOTOR.darPorFallida)).toBe(false);
  });

  it("una que aún genera (5 minutos): no, ni toca la base", async () => {
    const { c, llamadas } = conVersiones([ligera(4, "generando")]);
    expect(await reintentar(c, "coach", ID, 4, dep({ ahora: AHORA }))).toEqual({ ok: false, error: "Aún se está generando." });
    expect(llamadas).toEqual([]);
  });

  it("LA v4 DE CARLA: generando desde hace 25 minutos → la base la da por fallida (10 min) y se abre la siguiente", async () => {
    const { c, llamadas } = conVersiones([ligera(3, "entregada"), ligera(4, "generando")], { [RPC_MOTOR.darPorFallida]: true });
    expect((await reintentar(c, "coach", ID, 4, dep({ ahora: TARDE }))).ok).toBe(true);
    expect(llamadas.map((l) => l.fn).slice(0, 2)).toEqual([RPC_MOTOR.darPorFallida, RPC_MOTOR.abrir]);
    expect(llamadas[0]!.args).toEqual({ p_informe_id: ID, p_n: 4, p_minutos: MINUTOS_PARA_DAR_POR_PERDIDA });
    expect(llamadas[1]!.args).toMatchObject({ p_motivo: "solicitud" });
  });

  it("si la base dice que ya no estaba generando, no abre nada", async () => {
    const { c, llamadas } = conVersiones([ligera(4, "generando")], { [RPC_MOTOR.darPorFallida]: false });
    expect((await reintentar(c, "coach", ID, 4, dep({ ahora: TARDE }))).ok).toBe(false);
    expect(llamadas.some((l) => l.fn === RPC_MOTOR.abrir)).toBe(false);
  });

  it("solo la última; ni una que no ha fallado; la de D-7 se reintenta como «regenerar»", async () => {
    expect((await reintentar(conVersiones([ligera(4, "error"), ligera(5, "borrador")]).c, "coach", ID, 4, dep())).ok).toBe(false);
    expect(await reintentar(conVersiones([ligera(4, "borrador")]).c, "coach", ID, 4, dep())).toEqual({ ok: false, error: "Esa versión no ha fallado." });
    const { c, llamadas } = conVersiones([ligera(4, "error", "d7")]);
    expect((await reintentar(c, "coach", ID, 4, dep())).ok).toBe(true);
    expect(llamadas.find((l) => l.fn === RPC_MOTOR.abrir)!.args).toMatchObject({ p_motivo: "regenerar" });
  });
});

describe("«Nueva versión» de lo entregado", () => {
  const EXP = (o: Record<string, unknown> = {}) => ({ id: ID, athlete_id: ATLETA, catalogo_id: CATALOGO, estado: "listo", version: 3, tipo: "personal", entradas: {}, solicitud: { objetivo: "terminar" }, version_borrador: null, ...o });
  const cliente = (o: Record<string, unknown> = {}) => clienteFalso({ informes_carrera: [EXP(o)], carreras_catalogo: [FILA_DEL_CATALOGO] }, { [RPC_MOTOR.abrir]: 4, [RPC_MOTOR.guardar]: 4 });

  it("las respuestas pasan a la petición (validadas) y se abre la siguiente como «solicitud»", async () => {
    const { c, llamadas } = cliente();
    const r = await nuevaVersion(c, "coach", ID, { objetivo: "mejorar", tiempo_objetivo_min: 210, peso: undefined }, dep());
    expect(r).toMatchObject({ ok: true, datos: { n: 4 } });
    expect(llamadas.map((l) => l.fn).slice(0, 2)).toEqual([RPC_MOTOR.respuestasNuevas, RPC_MOTOR.abrir]);
    expect(llamadas[0]!.args).toEqual({ p_informe_id: ID, p_respuestas: { objetivo: "mejorar", tiempo_objetivo_min: 210 } });
    expect(llamadas[1]!.args).toMatchObject({ p_motivo: "solicitud" });
  });

  it("con algo abierto, o respuestas que no valen: ni se llama a la base", async () => {
    const abierto = cliente({ version_borrador: 4 });
    expect(await nuevaVersion(abierto.c, "coach", ID, { objetivo: "mejorar" }, dep())).toEqual({ ok: false, error: "Hay un borrador abierto: descártalo antes." });
    expect(abierto.llamadas).toEqual([]);
    const malo = cliente();
    expect(await nuevaVersion(malo.c, "coach", ID, { objetivo: "ganar" }, dep())).toEqual({ ok: false, error: "No vale el objetivo." });
    expect(malo.llamadas).toEqual([]);
  });

  it("la guía no lleva respuestas: solo se regenera", async () => {
    const { c, llamadas } = cliente({ tipo: "guia", athlete_id: null });
    expect((await nuevaVersion(c, "coach", ID, { objetivo: "mejorar" }, dep())).ok).toBe(true);
    expect(llamadas.some((l) => l.fn === RPC_MOTOR.respuestasNuevas)).toBe(false);
    expect(llamadas.find((l) => l.fn === RPC_MOTOR.abrir)!.args).toMatchObject({ p_motivo: "regenerar" });
  });
});

describe("la biblioteca de ideas de hidratos (A6): cuál, su copia y cambiarla", () => {
  const B_DEFECTO = "44444444-4444-4444-8444-444444444444";
  const B_OTRA = "55555555-5555-4555-8555-555555555555";
  /** Una biblioteca válida del entrenador: la del sistema con «{nombre}» como ÚNICA idea de cada momento. */
  const contenido = (nombre: string): Biblioteca => {
    const arroz = BIBLIOTECA_DEL_SISTEMA.alimentos.find((a) => a.clave === "arroz")!;
    return {
      alimentos: [...structuredClone(BIBLIOTECA_DEL_SISTEMA.alimentos), { ...structuredClone(arroz), clave: "arroz_casa", texto: `{x} g de ${nombre} (peso en crudo)` }],
      plantillas: Object.fromEntries(MOMENTOS_DE_LA_CARGA.map((m) => [m, [["arroz_casa"]]])) as Biblioteca["plantillas"],
    };
  };
  const fila = (id: string, o: Record<string, unknown>) => ({ id, coach_id: "coach", nombre: "Mía", version: 1, estado: "aprobada", por_defecto: false, contenido: contenido("arroz bomba"), created_at: "", updated_at: "", ...o });
  const EXP = (o: Record<string, unknown> = {}) => ({ id: ID, athlete_id: ATLETA, catalogo_id: CATALOGO, estado: "pendiente", version: 1, tipo: "personal", entradas: {}, solicitud: { objetivo: "terminar" }, adulto: true, ...o });
  const cliente = (exp: Record<string, unknown> = {}, bibliotecas: unknown[] = [fila(B_DEFECTO, { por_defecto: true })], rpcs: Record<string, unknown> = {}) =>
    clienteFalso({ informes_carrera: [EXP(exp)], carreras_catalogo: [FILA_DEL_CATALOGO], bibliotecas_de_hidratos: bibliotecas }, { [RPC_MOTOR.abrir]: 1, [RPC_MOTOR.guardar]: 1, ...rpcs });
  type Llamadas = Array<{ fn: string; args: Record<string, unknown> }>;
  type Guardado = { estado: string; entradas: { parametros: { R3?: { plantillas?: Record<string, string[][]>; raciones?: Array<{ clave: string; texto: string }> } } | null } };
  const guardado = (llamadas: Llamadas) => llamadas.find((l) => l.fn === RPC_MOTOR.guardar)!.args.p_contenido as Guardado;
  const textoDeLaCopia = (llamadas: Llamadas) => guardado(llamadas).entradas.parametros?.R3?.raciones?.find((r) => r.clave === "arroz_casa")?.texto ?? null;

  it("sin elegir en el informe: la «por defecto» aprobada, copiada en `entradas.parametros`", async () => {
    const { c, llamadas } = cliente();
    expect((await generarVersion(c, "coach", ID, "solicitud", {}, dep())).ok).toBe(true);
    expect(guardado(llamadas).estado).toBe("borrador");
    expect(guardado(llamadas).entradas.parametros?.R3?.plantillas?.comida).toEqual([["arroz_casa"]]);
    expect(textoDeLaCopia(llamadas)).toBe("{x} g de arroz bomba (peso en crudo)");
  });

  it("la del informe manda sobre la «por defecto»; si ya no está aprobada, la «por defecto»", async () => {
    const otra = fila(B_OTRA, { contenido: contenido("arroz de la otra") });
    const a = cliente({ biblioteca_id: B_OTRA }, [fila(B_DEFECTO, { por_defecto: true }), otra]);
    expect((await generarVersion(a.c, "coach", ID, "solicitud", {}, dep())).ok).toBe(true);
    expect(textoDeLaCopia(a.llamadas)).toBe("{x} g de arroz de la otra (peso en crudo)");
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const b = cliente({ biblioteca_id: B_OTRA }, [fila(B_DEFECTO, { por_defecto: true }), { ...otra, estado: "retirada" }]);
    expect((await generarVersion(b.c, "coach", ID, "solicitud", {}, dep())).ok).toBe(true);
    expect(textoDeLaCopia(b.llamadas)).toBe("{x} g de arroz bomba (peso en crudo)");
    info.mockRestore();
  });

  it("sin ninguna (o una que no pasa el validador): la del sistema, sin copia", async () => {
    const a = cliente({}, []);
    expect((await generarVersion(a.c, "coach", ID, "solicitud", {}, dep())).ok).toBe(true);
    expect(guardado(a.llamadas).entradas.parametros).toBeNull();
    const conMenu = contenido("arroz");
    conMenu.alimentos.at(-1)!.texto = "{x} g de menú del día";
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const b = cliente({}, [fila(B_DEFECTO, { por_defecto: true, contenido: conMenu })]);
    expect((await generarVersion(b.c, "coach", ID, "solicitud", {}, dep())).ok).toBe(true);
    expect(guardado(b.llamadas).entradas.parametros).toBeNull();
    expect(info.mock.calls.some(([m]) => String(m).includes("competiciones.biblioteca_no_valida"))).toBe(true);
    info.mockRestore();
  });

  it("sin la migración 54: la del sistema, con un registro, y la versión sale igual", async () => {
    const { c, llamadas } = cliente();
    const from = c.from;
    c.from = (t: string) => {
      const cadena = from(t);
      if (t === "bibliotecas_de_hidratos") cadena.maybeSingle = () => Promise.resolve({ data: null, error: { code: "42P01", message: "relation public.bibliotecas_de_hidratos does not exist" } });
      return cadena;
    };
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    expect((await generarVersion(c, "coach", ID, "solicitud", {}, dep())).ok).toBe(true);
    expect(guardado(llamadas).estado).toBe("borrador");
    expect(guardado(llamadas).entradas.parametros).toBeNull();
    expect(info.mock.calls.some(([m]) => String(m).includes("competiciones.biblioteca_del_sistema") && String(m).includes("sin_activar"))).toBe(true);
    info.mockRestore();
  });

  it("un menor o sin constar adulto: ni se lee ni se copia (X9)", async () => {
    for (const adulto of [false, null]) {
      const { c, llamadas } = cliente({ adulto });
      const pedidas: string[] = [];
      const from = c.from;
      c.from = (t: string) => {
        pedidas.push(t);
        return from(t);
      };
      expect((await generarVersion(c, "coach", ID, "solicitud", {}, dep())).ok).toBe(true);
      expect(pedidas).not.toContain("bibliotecas_de_hidratos");
      expect(guardado(llamadas).entradas.parametros).toBeNull();
    }
  });

  it("cambiarla en un informe: la apunta y abre otra versión `parametros` con la copia nueva", async () => {
    const { c, llamadas } = cliente({ biblioteca_id: B_OTRA }, [fila(B_DEFECTO, { por_defecto: true }), fila(B_OTRA, { contenido: contenido("arroz de la otra") })], { informe_biblioteca_asignar: null });
    const r = await cambiarBiblioteca(c, "coach", ID, B_OTRA, dep());
    expect(r).toMatchObject({ ok: true, datos: { n: 1 } });
    expect(llamadas.map((l) => l.fn).slice(0, 2)).toEqual(["informe_biblioteca_asignar", RPC_MOTOR.abrir]);
    expect(llamadas[0]!.args).toEqual({ p_informe: ID, p_biblioteca: B_OTRA });
    expect(llamadas[1]!.args).toMatchObject({ p_motivo: "parametros" });
    expect(textoDeLaCopia(llamadas)).toBe("{x} g de arroz de la otra (peso en crudo)");
  });

  it("cambiarla sin la migración, o una que no vale: el motivo y ninguna versión", async () => {
    const { c, llamadas } = cliente();
    c.rpc = (fn: string, args: Record<string, unknown> = {}) => {
      llamadas.push({ fn, args });
      return Promise.resolve({ data: null, error: { code: "PGRST202", message: "Could not find the function public.informe_biblioteca_asignar" } });
    };
    expect(await cambiarBiblioteca(c, "coach", ID, B_OTRA, dep())).toEqual({ ok: false, error: "Falta activar las bibliotecas en la base.", sinActivar: true });
    expect(llamadas.map((l) => l.fn)).toEqual(["informe_biblioteca_asignar"]);
    expect(await cambiarBiblioteca(c, "coach", ID, "no-es-un-uuid", dep())).toEqual({ ok: false, error: "Elige la biblioteca." });
  });

  it("lanzar con una elegida la apunta antes de generar; si la base no la deja, va la por defecto y se avisa", async () => {
    const pedido = { destino: { tipo: "atleta" as const, athlete_id: ATLETA }, catalogoId: CATALOGO, respuestas: { objetivo: "terminar" }, adulto: null, bibliotecaId: B_OTRA };
    const a = cliente({}, undefined, { [RPC_MOTOR.lanzar]: ID, informe_biblioteca_asignar: null });
    expect(await lanzar(a.c, "coach", pedido, dep())).toEqual({ ok: true, datos: { informeId: ID, n: 1, conIa: false } });
    expect(a.llamadas.map((l) => l.fn).slice(0, 3)).toEqual([RPC_MOTOR.lanzar, "informe_biblioteca_asignar", RPC_MOTOR.abrir]);
    const b = cliente({}, undefined, { [RPC_MOTOR.lanzar]: ID });
    const rpc = b.c.rpc;
    b.c.rpc = (fn: string, args: Record<string, unknown> = {}) =>
      fn === "informe_biblioteca_asignar" ? Promise.resolve({ data: null, error: { code: "22023", message: "informe_biblioteca: no_valida" } }) : rpc(fn, args);
    expect(await lanzar(b.c, "coach", pedido, dep())).toMatchObject({ ok: true, datos: { aviso: "Esa biblioteca no está aprobada. Va la por defecto." } });
    // La guía no lleva carga: no se apunta nada.
    const g = cliente({ tipo: "guia", athlete_id: null }, undefined, { [RPC_MOTOR.lanzar]: ID });
    expect((await lanzar(g.c, "coach", { ...pedido, destino: { tipo: "guia" }, respuestas: {} }, dep())).ok).toBe(true);
    expect(g.llamadas.map((l) => l.fn)).not.toContain("informe_biblioteca_asignar");
  });

  it("«al recibir» (sin sesión): solo la «por defecto» que da su RPC con el secreto, o la del sistema", async () => {
    const { c, llamadas } = clienteFalso({}, { [RPC_BIBLIOTECA_AL_RECIBIR]: contenido("arroz por defecto") });
    expect(await bibliotecaParaGenerar(c, ID, "secreto")).toMatchObject({ origen: "por_defecto" });
    expect(llamadas[0]).toEqual({ fn: RPC_BIBLIOTECA_AL_RECIBIR, args: { p_secreto: "secreto", p_informe_id: ID } });
    expect(await bibliotecaParaGenerar(clienteFalso({}, {}).c, ID, "secreto")).toEqual({ biblioteca: null, origen: "sistema" });
    const sin = clienteFalso({}).c;
    sin.rpc = () => Promise.resolve({ data: null, error: { code: "42883", message: "function public.informe_auto_biblioteca does not exist" } });
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    expect(await bibliotecaParaGenerar(sin, ID, "secreto")).toEqual({ biblioteca: null, origen: "sistema" });
    expect(info).toHaveBeenCalled();
    info.mockRestore();
  });

  it("el selector: solo las aprobadas y la del informe (si sigue aprobada); sin nada que elegir, null", async () => {
    const { c } = cliente({ biblioteca_id: B_OTRA }, [fila(B_DEFECTO, { por_defecto: true }), fila(B_OTRA, { nombre: "Otra" }), fila("66666666-6666-4666-8666-666666666666", { estado: "borrador" })]);
    expect(await bibliotecasParaElegir(c, ID)).toEqual({
      opciones: [
        { id: B_DEFECTO, nombre: "Mía", version: 1, por_defecto: true },
        { id: B_OTRA, nombre: "Otra", version: 1, por_defecto: false },
      ],
      elegida: B_OTRA,
    });
    expect(await bibliotecasParaElegir(cliente({}, []).c)).toBeNull();
  });
});
