/**
 * LO QUE LEE EL SCRIPT DE LA GUÍA (GUIA-CARRERA.md §7): la versión APROBADA de
 * un expediente `tipo = 'guia'` y el nombre del entrenador, con la clave de
 * servicio y SOLO SELECT (nada de insert, update ni rpc); o, para ver el diseño
 * sin base (`--fichero`), una estructura ya hecha o la que da el motor POR
 * REGLAS (`motor/preparar.ts`, `prepararPorReglas`, alcance genérico): el
 * script no calcula nada propio. Un concepto, un sitio.
 *
 * Qué versión se pinta lo decide `estructuraAprobadaDe` (guia-carrera.ts, pura
 * y probada): la última aprobada o entregada; si no, la fila entregada.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { catalogoDesdeJson, type FilaDelCatalogo } from "@/lib/preparacion-carrera/catalogo-desde-json";
import { lugarDeFila, type LugarDelEntorno } from "@/lib/preparacion-carrera/entorno-del-informe";
import { estructuraAprobadaDe, estructuraDelBorradorDe, type EstructuraDeLaGuia, type GuiaAprobada, type GuiaEnBorrador } from "@/lib/preparacion-carrera/guia-carrera";
import type { Logistica } from "@/lib/preparacion-carrera/logistica";
import { COLUMNAS_INFORME, TABLAS_PREPARAR, type EntradaDelCatalogo } from "@/lib/preparacion-carrera/modelo";
import { leerEntradaDelCatalogo } from "@/lib/preparacion-carrera/catalogo-queries";
import type { ClimaDelInforme } from "@/lib/preparacion-carrera/modelo";
import { pedidoDePrevision, prepararPorReglas, type PedidoDePrevision } from "@/lib/preparacion-carrera/motor/preparar";
import { leerEntornoDeLaCarrera } from "@/lib/preparacion-carrera/motor/queries";
import { aplicarEnmiendas } from "@/lib/preparacion-carrera/motor/enmiendas";
import { COLUMNAS_EXPEDIENTE, expedienteDeFila, leerEnmiendasVigentes, leerVersion, TABLAS_MOTOR } from "@/lib/preparacion-carrera/motor/queries";

/* ── La base: la versión aprobada (solo SELECT) ──────────────────────────── */

/** La clave de servicio: el expediente de una guía no tiene atleta y la RLS solo deja verlo a su entrenador con sesión. Nunca se escribe en tablas; solo `--publicar`/`--despublicar` suben y quitan en el bucket `guias` (`publicar.ts`, la 56). */
export function clienteDeServicio(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const clave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !clave) throw new Error("--informe necesita NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (con --env-file=.env.local)");
  return createClient(url, clave, { auth: { persistSession: false, autoRefreshToken: false } });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const POR_QUE: Record<Exclude<GuiaAprobada, { ok: true }>["motivo"], string> = {
  no_es_guia: "ese expediente es un informe personal, no una guía (el PDF de la guía solo pinta `tipo = 'guia'`)",
  sin_aprobar: "la guía aún no tiene ninguna versión aprobada: apruébala en Competiciones y vuelve a lanzar el script",
  no_es_generica: "la versión aprobada no es de alcance genérico",
};

export interface GuiaLeida {
  estructura: EstructuraDeLaGuia;
  n: number;
  de: "version" | "fila";
  entregada: boolean;
  /** `profiles.display_name` del dueño del expediente, si lo tiene. */
  perfil: { display_name: string | null } | null;
  /** El dueño del expediente (para su formulario público, `--formulario`). */
  coachId: string | null;
}

export async function leerGuiaAprobada(sb: SupabaseClient, id: string): Promise<GuiaLeida> {
  if (!UUID.test(id)) throw new Error(`--informe: «${id}» no es un id`);
  const ex = await sb.from(TABLAS_PREPARAR.informes).select(`${COLUMNAS_INFORME}, ${COLUMNAS_EXPEDIENTE}`).eq("id", id).maybeSingle();
  if (ex.error) throw new Error(`expediente: ${ex.error.message}`);
  if (!ex.data) throw new Error(`no hay ningún expediente con id ${id}`);
  const expediente = expedienteDeFila(ex.data as Record<string, unknown>);
  const vs = await sb.from(TABLAS_MOTOR.versiones).select("n, estado, final").eq("informe_id", id).in("estado", ["aprobada", "entregada"]).order("n", { ascending: false });
  if (vs.error) throw new Error(`versiones: ${vs.error.message}`);
  const versiones = ((vs.data ?? []) as Array<Record<string, unknown>>).map((v) => ({
    n: Number(v.n),
    estado: String(v.estado),
    final: v.final && typeof v.final === "object" ? (v.final as Record<string, unknown>) : null,
  }));
  const elegida = estructuraAprobadaDe(expediente, versiones);
  if (!elegida.ok) throw new Error(POR_QUE[elegida.motivo]);
  let perfil: GuiaLeida["perfil"] = null;
  if (expediente.coach_id) {
    const p = await sb.from("profiles").select("display_name").eq("id", expediente.coach_id).maybeSingle();
    if (!p.error && p.data) perfil = { display_name: typeof p.data.display_name === "string" ? p.data.display_name : null };
  }
  return { estructura: elegida.estructura, n: elegida.n, de: elegida.de, entregada: elegida.entregada, perfil, coachId: expediente.coach_id ?? null };
}

const POR_QUE_SIN_BORRADOR: Record<Exclude<GuiaEnBorrador, { ok: true }>["motivo"], string> = {
  no_es_guia: "ese expediente es un informe personal, no una guía",
  sin_borrador: "la guía no tiene un borrador abierto con contenido (¿aún generando, en error o ya aprobada?)",
  no_es_generica: "el borrador no es de alcance genérico",
};

export interface BorradorLeido extends Omit<GuiaLeida, "de" | "entregada"> {
  /** `MARCA_DEL_BORRADOR`: un borrador no se pinta sin ella. */
  marca: string;
  enmiendas: number;
}

/**
 * `--borrador`: el borrador ABIERTO de la guía (`version_borrador`), con las
 * enmiendas vigentes encima (`aplicarEnmiendas`, lo mismo que firmará
 * aprobar), para revisarlo antes de aprobar. Solo SELECT; sale marcado.
 */
export async function leerGuiaEnBorrador(sb: SupabaseClient, id: string): Promise<BorradorLeido> {
  if (!UUID.test(id)) throw new Error(`--informe: «${id}» no es un id`);
  const ex = await sb.from(TABLAS_PREPARAR.informes).select(`${COLUMNAS_INFORME}, ${COLUMNAS_EXPEDIENTE}`).eq("id", id).maybeSingle();
  if (ex.error) throw new Error(`expediente: ${ex.error.message}`);
  if (!ex.data) throw new Error(`no hay ningún expediente con id ${id}`);
  const expediente = expedienteDeFila(ex.data as Record<string, unknown>);
  const n = expediente.version_borrador;
  const v = n === null ? null : await leerVersion(sb, id, n);
  if (v && !v.ok) throw new Error(`no se pudo leer la versión ${n}`);
  const version = v && v.ok ? v.datos : null;
  const elegida = estructuraDelBorradorDe(expediente, version);
  if (!elegida.ok) throw new Error(POR_QUE_SIN_BORRADOR[elegida.motivo]);
  const vigentes = await leerEnmiendasVigentes(sb, id);
  if (!vigentes.ok) throw new Error("no se pudieron leer las enmiendas");
  const { estructura, conflictos } = aplicarEnmiendas({ ...elegida.estructura, entradas_ia: version!.entradas_ia ?? ({} as never) }, vigentes.datos);
  if (conflictos.length > 0) console.log(`  · ${conflictos.length} enmienda(s) en conflicto: no se aplican`);
  let perfil: GuiaLeida["perfil"] = null;
  if (expediente.coach_id) {
    const p = await sb.from("profiles").select("display_name").eq("id", expediente.coach_id).maybeSingle();
    if (!p.error && p.data) perfil = { display_name: typeof p.data.display_name === "string" ? p.data.display_name : null };
  }
  return {
    estructura: { entradas: estructura.entradas, cifras: estructura.cifras, secciones: estructura.secciones },
    n: elegida.n,
    marca: elegida.marca,
    enmiendas: vigentes.datos.length,
    perfil,
    coachId: expediente.coach_id ?? null,
  };
}

/* ── Sin base: para ver el diseño ─────────────────────────────────────────── */

const MUESTRA_DEL_ENTORNO = join(process.cwd(), "lib", "preparacion-carrera", "entorno-de-muestra.json");

/**
 * Una fila de un fichero de datos (`catalogoDesdeJson`) como entrada del
 * catálogo: lo que la base añade (id, sede, resumen de la normativa) va vacío.
 */
export function entradaDesdeFila(f: FilaDelCatalogo, extra: Partial<EntradaDelCatalogo> = {}): EntradaDelCatalogo {
  const { origen: _o, origen_detalle: _d, ...resto } = f;
  void [_o, _d];
  return { ...resto, id: "", lat: null, lon: null, descripcion: null, normativa_texto: null, normativa_resumen: null, verificado_at: null, ...extra };
}

export interface EstructuraDePrueba {
  estructura: EstructuraDeLaGuia;
  avisos: string[];
}

/**
 * `--fichero`: si el JSON ya es una estructura (`{ entradas, cifras,
 * secciones }`, p. ej. el `final` de una versión), tal cual. Si es un fichero
 * de datos del catálogo, la estructura del motor POR REGLAS para esa carrera,
 * con la sede, la logística situada y los lugares de `entorno-de-muestra.json`
 * si los tiene (lugares INVENTADOS: solo para ver el diseño).
 */
export function estructuraDePrueba(ruta: string, clave: string | undefined, edicion: number, hoy: string): EstructuraDePrueba {
  const json: unknown = JSON.parse(readFileSync(ruta, "utf8"));
  if (json && typeof json === "object" && !Array.isArray(json) && "entradas" in json && "cifras" in json && "secciones" in json) {
    return { estructura: json as EstructuraDeLaGuia, avisos: ["estructura leída tal cual del fichero"] };
  }
  if (!clave || !Number.isInteger(edicion)) throw new Error("--fichero con un fichero de datos necesita --clave y --edicion");
  const leido = catalogoDesdeJson(json, edicion, ruta.split(/[\\/]/).at(-1)!);
  if (leido.errores.length > 0) throw new Error(`${ruta}: ${leido.errores.slice(0, 3).join(" · ")}`);
  const fila = leido.filas.find((f) => f.clave === clave);
  if (!fila) throw new Error(`${clave} ${edicion} no está en ${ruta}`);
  const avisos = leido.avisos.filter((a) => a.includes(fila.nombre));
  const muestras = JSON.parse(readFileSync(MUESTRA_DEL_ENTORNO, "utf8")) as Record<string, { sede?: { lat: number; lon: number }; logistica?: Logistica; hora_salida?: string; entorno?: unknown[] } | string>;
  const m = muestras[clave];
  const muestra = m && typeof m === "object" ? m : null;
  const carrera = entradaDesdeFila(fila, muestra?.sede ? { lat: muestra.sede.lat, lon: muestra.sede.lon } : {});
  if (muestra?.logistica) carrera.logistica = muestra.logistica;
  if (muestra?.hora_salida) carrera.hora_salida = muestra.hora_salida;
  const entorno: LugarDelEntorno[] = (muestra?.entorno ?? []).map((f) => lugarDeFila(f as Record<string, unknown>)).filter((x): x is LugarDelEntorno => x !== null);
  if (muestra) avisos.push(`sede, logística y ${entorno.length} lugares de entorno-de-muestra.json (los lugares son INVENTADOS)`);
  const estructura = prepararPorReglas({ carrera, alcance: "generico", respuestas: {}, adulto: null, prevision: null, entorno, hoy });
  return { estructura, avisos: [...avisos, "estructura del motor por reglas (motor/preparar.ts), SIN aprobar"] };
}

/**
 * `--catalogo=<id>`: LO QUE SALDRÍA AL REGENERAR la guía de una carrera, sin tocar
 * nada: la ficha y el entorno del catálogo (solo SELECT), la previsión como la pide el
 * motor al generar (`pedidoDePrevision`: dentro del umbral y con sede; si no, lo típico
 * del catálogo) y el motor POR REGLAS (sin IA: los textos son los de las plantillas).
 */
export async function estructuraDelCatalogo(
  sb: SupabaseClient,
  id: string,
  hoy: string,
  prevision: (p: PedidoDePrevision) => Promise<ClimaDelInforme | null>,
): Promise<EstructuraDePrueba> {
  const [c, entorno] = await Promise.all([leerEntradaDelCatalogo(sb, id), leerEntornoDeLaCarrera(sb, id)]);
  if (!c.ok || !c.datos) throw new Error(`la carrera ${id} no está en el catálogo (o no se pudo leer)`);
  const pedido = pedidoDePrevision(c.datos, hoy, null);
  const clima = pedido ? await prevision(pedido).catch(() => null) : null;
  const avisos = [
    pedido ? (clima ? `previsión de Open-Meteo para ${pedido.fecha} (${pedido.hora ?? "sin hora"}), consultada ahora` : "dentro del umbral, pero la previsión no llegó: sale lo típico") : "fuera del umbral (o sin sede): lo típico del catálogo",
    "estructura del motor por reglas (motor/preparar.ts), SIN IA y SIN aprobar",
  ];
  const estructura = prepararPorReglas({ carrera: c.datos, alcance: "generico", respuestas: {}, adulto: null, prevision: clima, entorno: entorno.ok ? entorno.datos : [], hoy });
  return { estructura, avisos };
}
