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
import { estructuraAprobadaDe, type EstructuraDeLaGuia, type GuiaAprobada } from "@/lib/preparacion-carrera/guia-carrera";
import type { Logistica } from "@/lib/preparacion-carrera/logistica";
import { COLUMNAS_INFORME, TABLAS_PREPARAR, type EntradaDelCatalogo } from "@/lib/preparacion-carrera/modelo";
import { prepararPorReglas } from "@/lib/preparacion-carrera/motor/preparar";
import { COLUMNAS_EXPEDIENTE, expedienteDeFila, TABLAS_MOTOR } from "@/lib/preparacion-carrera/motor/queries";

/* ── La base: la versión aprobada (solo SELECT) ──────────────────────────── */

/** La clave de servicio: el expediente de una guía no tiene atleta y la RLS solo deja verlo a su entrenador con sesión. Nunca se escribe. */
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
