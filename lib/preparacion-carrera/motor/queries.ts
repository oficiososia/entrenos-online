/**
 * LO QUE LEE EL ENTRENADOR del motor único de «Preparar carrera», con SU
 * sesión (la RLS de `…_motor_unico.sql` lo limita a lo suyo:
 * `private.informe_es_del_entrenador`). Diseño en
 * docs/specs/preparar-carrera/MOTOR-UNICO.md §3–§5 y §10.
 *
 *   · `leerBandeja`: los expedientes (`informes_carrera`) con su fase
 *     derivada (§3.1), la carrera, el destinatario, las versiones y las
 *     enmiendas vigentes; la pinta `/competiciones`.
 *   · `leerExpediente`: uno entero, con sus versiones, sus enmiendas y sus
 *     entregas (`/competiciones/[id]`), y el contenido de UNA versión.
 *   · `leerPendientes`: el contador del menú (D10), lo mismo que suman las
 *     pestañas «Por revisar» y «Solicitados» (`contarPendientes`).
 *   · `leerProductosPorId` y `leerCatalogoDeProductos`: el catálogo de
 *     `productos_nutricion` (NUTRICION-TOMAS §1.1 y §2). El primero, en UNA
 *     consulta, los elegidos y los de la carrera antes de preparar una versión
 *     (`servidor.ts` y la D-7, `regenerar-d7.ts`: también los inactivos, que
 *     una versión aprobada puede citar); el segundo, los activos para los
 *     selectores de «Lanzar» y de la revisión.
 *
 * La FASE de la bandeja no se guarda: la deriva `faseDeLaBandeja` (pura, en
 * `motor/ciclo.ts`, con los estados, los motivos y los modos de la D-7) de la
 * fila y de sus versiones; aquí solo las pestañas y su orden. Sin la
 * migración del motor, todo devuelve
 * `sinActivar` y nunca «no hay nada». Solo lee (nada de insert, update ni rpc):
 * escribir es cosa de `servidor.ts`.
 */
import "server-only";

import { esChatSinActivar as esSinActivar } from "@/lib/grupo-chat/contrato";

import type { ClienteDelCatalogo, LecturaDelCatalogo } from "../catalogo-queries";
import { desdeLaMejorReferencia, filasDeLaUltimaCarga, lugarDeFila, TABLA_DEL_ENTORNO, type LugarDelEntorno } from "../entorno-del-informe";
import {
  COLUMNAS_INFORME,
  informeDeFila,
  TABLAS_PREPARAR,
  validarRespuestas,
  type CifrasDelInforme,
  type EntradasDelInforme,
  type EntradasParaLaIA,
  type InformeDeCarrera,
  type RespuestasDelFormulario,
  type SeccionDelInforme,
} from "../modelo";
import {
  COLUMNAS_PRODUCTO,
  COLUMNAS_PRODUCTO_SIN_VARIANTES,
  esColumnaQueFalta,
  productoDeFila,
  TABLA_DE_PRODUCTOS,
  type ProductoDeNutricion,
} from "../productos";
import { diasEntre } from "../reglas";
import { esPendiente, llegoALaPersona, viaDeLaEntrega, type ViaDeEntrega } from "./bandeja";
import {
  ESTADOS_DE_VERSION,
  faseDeLaBandeja,
  MODOS_D7,
  MOTIVOS_DE_VERSION,
  versionAbierta,
  versionVigente,
  type EstadoDeVersion,
  type ExpedienteParaLaFase,
  type FaseDeLaBandeja,
  type ModoD7,
  type MotivoDeVersion,
} from "./ciclo";

/* ── Los nombres en la base (contrato §4.2–4.4) ───────────────────────────── */

export const TABLAS_MOTOR = {
  versiones: "informes_carrera_versiones",
  enmiendas: "informes_carrera_enmiendas",
  entregas: "informes_carrera_entregas",
} as const;

/**
 * Las columnas del expediente que solo lee el entrenador (§4.1). Las que lee
 * también el atleta (`solicitado_at`, `rechazado_at`, `rechazo_motivo`,
 * `entregado_at`, `entregas_n`) van en `COLUMNAS_INFORME` (modelo.ts), con
 * `informeDeFila`.
 */
export const COLUMNAS_EXPEDIENTE =
  "coach_id, tipo, origen, solicitud, solicitado_por, etiqueta, adulto, version_borrador, aprobado_por, aprobado_at, d7_modo, d7_autorizado_por";

const COLUMNAS_VERSION_LIGERA = "informe_id, n, basada_en, motivo, estado, clima_origen, modelo, coste_usd, creada_por, creada_at, tomada_por, tomada_at, aprobada_por, aprobada_at, aprobacion, descartada_por, descartada_at";
const COLUMNAS_VERSION_ENTERA = `${COLUMNAS_VERSION_LIGERA}, entradas, entradas_ia, cifras, secciones, cambios, validacion, reglas_version, motor_version, error_mensaje, final_hash, final`;
const COLUMNAS_ENMIENDA = "id, informe_id, version_n, ruta, antes, despues, motivo, autor, creada_at, retirada_por, retirada_at, conflicto_en";
const COLUMNAS_ENTREGA = "id, informe_id, version_n, canal, por, resultado, at";

/* ── Los tipos ────────────────────────────────────────────────────────────── */

export const CANALES = ["nexo", "correo", "pdf"] as const;
export type Canal = (typeof CANALES)[number];
/**
 * Los de `informes_carrera_entregas.resultado` (su CHECK; la 44 añadió
 * `enviado_por_entrenador`: el correo que manda él desde su buzón, sin prueba
 * de envío). Un test de migracion-correo-del-entrenador.test.ts los cruza.
 */
export const RESULTADOS_DE_ENTREGA = ["ok", "sin_suscripcion", "sin_proveedor", "fallo", "enviado_por_entrenador"] as const;
export type ResultadoDeEntrega = (typeof RESULTADOS_DE_ENTREGA)[number];

export interface VersionLigera {
  informe_id: string;
  n: number;
  basada_en: number | null;
  motivo: MotivoDeVersion;
  estado: EstadoDeVersion;
  clima_origen: string | null;
  modelo: string | null;
  coste_usd: number | null;
  creada_por: string | null;
  creada_at: string;
  tomada_por: string | null;
  tomada_at: string | null;
  aprobada_por: string | null;
  aprobada_at: string | null;
  aprobacion: "manual" | "previa" | null;
  descartada_por: string | null;
  descartada_at: string | null;
}

export interface VersionEntera extends VersionLigera {
  entradas: EntradasDelInforme | null;
  /** Lo que vio la IA (va tal cual a la fila al aprobar). */
  entradas_ia: EntradasParaLaIA | null;
  cifras: CifrasDelInforme | null;
  secciones: SeccionDelInforme[] | null;
  cambios: Record<string, unknown> | null;
  /** Rechazos del validador por sección, solo claves (G-01). */
  validacion: Record<string, string[]> | null;
  reglas_version: string | null;
  motor_version: string | null;
  error_mensaje: string | null;
  final_hash: string | null;
  /** La estructura final aprobada (versión + enmiendas); null sin aprobar. Es lo que pasa a la fila al entregar. */
  final: Record<string, unknown> | null;
}

export interface Enmienda {
  id: string;
  informe_id: string;
  version_n: number;
  ruta: string;
  antes: unknown;
  despues: unknown;
  motivo: string | null;
  autor: string;
  creada_at: string;
  retirada_por: string | null;
  retirada_at: string | null;
  conflicto_en: number | null;
}

export interface Entrega {
  id: string;
  informe_id: string;
  version_n: number;
  canal: Canal;
  por: string | null;
  resultado: ResultadoDeEntrega;
  at: string;
}

/** El expediente: la fila entregada (`InformeDeCarrera`, con lo que ve también el atleta) más lo que solo ve el entrenador. */
export interface Expediente extends InformeDeCarrera {
  coach_id: string | null;
  tipo: "personal" | "guia";
  origen: "nexo" | "publica" | "entrenador" | null;
  /** Las respuestas de la última petición (pueden ser distintas de las entregadas). */
  solicitud: RespuestasDelFormulario | null;
  solicitado_por: string | null;
  etiqueta: string | null;
  version_borrador: number | null;
  aprobado_por: string | null;
  aprobado_at: string | null;
  d7_modo: ModoD7 | null;
  /** Lo que declaró el entrenador al lanzar (externo); null = no lo dijo. */
  adulto: boolean | null;
  d7_autorizado_por: string | null;
}

export type TipoDeDestinatario = "atleta" | "peticion" | "externo" | "guia";

export interface Destinatario {
  tipo: TipoDeDestinatario;
  nombre: string;
}

export interface CarreraDeLaBandeja {
  id: string | null;
  nombre: string;
  fecha: string | null;
  ciudad: string | null;
}

export interface FilaDeLaBandeja {
  id: string;
  tipo: "personal" | "guia";
  destinatario: Destinatario;
  origen: Expediente["origen"];
  carrera: CarreraDeLaBandeja;
  /** Días que faltan a la carrera (negativo: ya pasó); null sin fecha. */
  dias: number | null;
  fase: FaseDeLaBandeja;
  /** La versión abierta (borrador, en revisión, D-7…) y la última entregada o aprobada. */
  abierta: number | null;
  vigente: number | null;
  /** Enmiendas vigentes y, de ellas, en conflicto. */
  enmiendas: number;
  conflictos: number;
  d7_modo: ModoD7 | null;
  entregado_at: string | null;
  aprobacion: "manual" | "previa" | null;
  /** Por dónde le llegó la versión vigente (`viaDeLaEntrega`: el correo que mandó el entrenador, aparte). */
  canales: ViaDeEntrega[];
  /** (55) La hora a la que sale sola la versión programada (`conLasProgramadas`); sin ella, no viene. */
  entregar_a?: string;
}

/* ── Conversión de filas ──────────────────────────────────────────────────── */

const texto = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const numero = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
const objeto = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
function deLista<T extends string>(v: unknown, lista: readonly T[], porDefecto: T): T;
function deLista<T extends string>(v: unknown, lista: readonly T[], porDefecto: null): T | null;
function deLista<T extends string>(v: unknown, lista: readonly T[], porDefecto: T | null): T | null {
  return typeof v === "string" && (lista as readonly string[]).includes(v) ? (v as T) : porDefecto;
}

export function expedienteDeFila(f: Record<string, unknown>): Expediente {
  return {
    ...informeDeFila(f),
    coach_id: texto(f.coach_id),
    tipo: f.tipo === "guia" ? "guia" : "personal",
    origen: deLista(f.origen, ["nexo", "publica", "entrenador"] as const, null),
    solicitud: f.solicitud ? validarRespuestas(f.solicitud) : null,
    solicitado_por: texto(f.solicitado_por),
    etiqueta: texto(f.etiqueta),
    version_borrador: numero(f.version_borrador),
    aprobado_por: texto(f.aprobado_por),
    aprobado_at: texto(f.aprobado_at),
    d7_modo: deLista(f.d7_modo, MODOS_D7, null),
    adulto: typeof f.adulto === "boolean" ? f.adulto : null,
    d7_autorizado_por: texto(f.d7_autorizado_por),
  };
}

export function versionLigeraDeFila(f: Record<string, unknown>): VersionLigera {
  return {
    informe_id: String(f.informe_id ?? ""),
    n: numero(f.n) ?? 0,
    basada_en: numero(f.basada_en),
    motivo: deLista(f.motivo, MOTIVOS_DE_VERSION, "solicitud"),
    estado: deLista(f.estado, ESTADOS_DE_VERSION, "error"),
    clima_origen: texto(f.clima_origen),
    modelo: texto(f.modelo),
    coste_usd: numero(f.coste_usd),
    creada_por: texto(f.creada_por),
    creada_at: String(f.creada_at ?? ""),
    tomada_por: texto(f.tomada_por),
    tomada_at: texto(f.tomada_at),
    aprobada_por: texto(f.aprobada_por),
    aprobada_at: texto(f.aprobada_at),
    aprobacion: deLista(f.aprobacion, ["manual", "previa"] as const, null),
    descartada_por: texto(f.descartada_por),
    descartada_at: texto(f.descartada_at),
  };
}

export function versionEnteraDeFila(f: Record<string, unknown>): VersionEntera {
  const validacion = objeto(f.validacion);
  return {
    ...versionLigeraDeFila(f),
    entradas: objeto(f.entradas) as EntradasDelInforme | null,
    entradas_ia: objeto(f.entradas_ia) as EntradasParaLaIA | null,
    cifras: objeto(f.cifras) as CifrasDelInforme | null,
    secciones: Array.isArray(f.secciones) ? (f.secciones as SeccionDelInforme[]) : null,
    cambios: objeto(f.cambios),
    validacion: validacion ? (Object.fromEntries(Object.entries(validacion).map(([k, v]) => [k, Array.isArray(v) ? v.map(String) : []])) as Record<string, string[]>) : null,
    reglas_version: texto(f.reglas_version),
    motor_version: texto(f.motor_version),
    error_mensaje: texto(f.error_mensaje),
    final_hash: texto(f.final_hash),
    final: objeto(f.final),
  };
}

export function enmiendaDeFila(f: Record<string, unknown>): Enmienda {
  return {
    id: String(f.id ?? ""),
    informe_id: String(f.informe_id ?? ""),
    version_n: numero(f.version_n) ?? 0,
    ruta: String(f.ruta ?? ""),
    antes: f.antes ?? null,
    despues: f.despues ?? null,
    motivo: texto(f.motivo),
    autor: String(f.autor ?? ""),
    creada_at: String(f.creada_at ?? ""),
    retirada_por: texto(f.retirada_por),
    retirada_at: texto(f.retirada_at),
    conflicto_en: numero(f.conflicto_en),
  };
}

export function entregaDeFila(f: Record<string, unknown>): Entrega {
  return {
    id: String(f.id ?? ""),
    informe_id: String(f.informe_id ?? ""),
    version_n: numero(f.version_n) ?? 0,
    canal: deLista(f.canal, CANALES, "nexo"),
    por: texto(f.por),
    resultado: deLista(f.resultado, RESULTADOS_DE_ENTREGA, "fallo"),
    at: String(f.at ?? ""),
  };
}

/* ── Las pestañas de la bandeja (puro) ───────────────────────────────────── */

/**
 * ¿Espera algo del entrenador? El contador del menú (D10) es la suma de las
 * pestañas «Por revisar» y «Solicitados» de la bandeja: sale de la misma
 * `GRUPO_DE_LA_FASE`, para que los dos cuenten lo mismo.
 */
/** Cuántos expedientes esperan al entrenador: su fase (`faseDeLaBandeja`, la de la bandeja) es pendiente. */
export function contarPendientes(expedientes: readonly (ExpedienteParaLaFase & { id: string })[], versiones: readonly VersionLigera[]): number {
  return expedientes.filter((e) => esPendiente(faseDeLaBandeja(e, versiones.filter((v) => v.informe_id === e.id)))).length;
}

/* ── Las lecturas ─────────────────────────────────────────────────────────── */

type Respuesta = { data: unknown; error: { code?: string; message: string } | null };

async function leerFilas(etiqueta: string, consulta: PromiseLike<Respuesta>): Promise<LecturaDelCatalogo<Array<Record<string, unknown>>>> {
  try {
    const { data, error } = await consulta;
    if (error) {
      if (!esSinActivar(error)) console.error(`[competiciones.${etiqueta}]`, error.code, error.message);
      return { ok: false, sinActivar: esSinActivar(error) };
    }
    return { ok: true, datos: (data ?? []) as Array<Record<string, unknown>> };
  } catch (e) {
    console.error(`[competiciones.${etiqueta}]`, e instanceof Error ? e.message : "error");
    return { ok: false, sinActivar: false };
  }
}

function nombreDeAtleta(a: { first_name?: unknown; last_name?: unknown }): string {
  return `${typeof a.first_name === "string" ? a.first_name : ""} ${typeof a.last_name === "string" ? a.last_name : ""}`.trim() || "Atleta";
}

/** Los nombres de sus atletas por id (lo que no se pueda leer, sin nombre). */
async function nombresDeAtletas(cliente: ClienteDelCatalogo, ids: readonly string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const r = await leerFilas("atletas", cliente.from("athletes").select("id, first_name, last_name").in("id", [...new Set(ids)]));
  return new Map(r.ok ? r.datos.map((a) => [String(a.id), nombreDeAtleta(a)]) : []);
}

/** Las carreras del catálogo por id: nombre, fecha y ciudad. */
async function carrerasDelCatalogo(cliente: ClienteDelCatalogo, ids: readonly string[]): Promise<Map<string, CarreraDeLaBandeja>> {
  if (ids.length === 0) return new Map();
  const r = await leerFilas("carreras", cliente.from(TABLAS_PREPARAR.catalogo).select("id, nombre, fecha, ciudad").in("id", [...new Set(ids)]));
  return new Map(r.ok ? r.datos.map((c) => [String(c.id), { id: String(c.id), nombre: String(c.nombre ?? "Carrera"), fecha: texto(c.fecha), ciudad: texto(c.ciudad) }]) : []);
}

export function destinatarioDe(e: Pick<Expediente, "tipo" | "athlete_id" | "peticion_id" | "etiqueta">, nombres: ReadonlyMap<string, string>): Destinatario {
  if (e.tipo === "guia") return { tipo: "guia", nombre: "Guía" };
  if (e.athlete_id) return { tipo: "atleta", nombre: nombres.get(e.athlete_id) ?? "Atleta" };
  if (e.etiqueta) return { tipo: "externo", nombre: e.etiqueta };
  return { tipo: "peticion", nombre: "Petición pública" };
}

function carreraDe(e: Expediente, catalogo: ReadonlyMap<string, CarreraDeLaBandeja>): CarreraDeLaBandeja {
  const c = e.catalogo_id ? catalogo.get(e.catalogo_id) : undefined;
  if (c) return c;
  const foto = e.entradas.carrera;
  return { id: e.catalogo_id, nombre: foto?.nombre ?? "Carrera", fecha: e.fecha_carrera ?? foto?.fecha ?? null, ciudad: foto?.ciudad ?? null };
}

/** La bandeja entera del entrenador (`hoy` para los días a la carrera). */
export async function leerBandeja(cliente: ClienteDelCatalogo, hoy: string): Promise<LecturaDelCatalogo<FilaDeLaBandeja[]>> {
  const ex = await leerFilas(
    "bandeja",
    cliente.from(TABLAS_PREPARAR.informes).select(`${COLUMNAS_INFORME}, ${COLUMNAS_EXPEDIENTE}`).order("fecha_carrera", { ascending: true, nullsFirst: false }),
  );
  if (!ex.ok) return ex;
  const expedientes = ex.datos.map(expedienteDeFila);
  const ids = expedientes.map((e) => e.id);
  if (ids.length === 0) return { ok: true, datos: [] };
  const [vs, ens, ents, nombres, catalogo] = await Promise.all([
    leerFilas("bandeja.versiones", cliente.from(TABLAS_MOTOR.versiones).select(COLUMNAS_VERSION_LIGERA).in("informe_id", ids)),
    leerFilas("bandeja.enmiendas", cliente.from(TABLAS_MOTOR.enmiendas).select("informe_id, conflicto_en, version_n").in("informe_id", ids).is("retirada_at", null)),
    leerFilas("bandeja.entregas", cliente.from(TABLAS_MOTOR.entregas).select("informe_id, version_n, canal, resultado").in("informe_id", ids)),
    nombresDeAtletas(cliente, expedientes.map((e) => e.athlete_id).filter((x): x is string => !!x)),
    carrerasDelCatalogo(cliente, expedientes.map((e) => e.catalogo_id).filter((x): x is string => !!x)),
  ]);
  if (!vs.ok) return vs;
  if (!ens.ok) return ens;
  if (!ents.ok) return ents;
  const versiones = vs.datos.map(versionLigeraDeFila);
  const enmiendas = ens.datos.map((f) => ({ informe_id: String(f.informe_id ?? ""), conflicto_en: numero(f.conflicto_en) }));
  const entregas = ents.datos.map((f) => ({ informe_id: String(f.informe_id ?? ""), version_n: numero(f.version_n), canal: deLista(f.canal, CANALES, "nexo"), resultado: deLista(f.resultado, RESULTADOS_DE_ENTREGA, "fallo") }));
  return {
    ok: true,
    datos: expedientes.map((e) => {
      const suyas = versiones.filter((v) => v.informe_id === e.id);
      const abierta = versionAbierta(e, suyas);
      const vigente = versionVigente(suyas);
      const carrera = carreraDe(e, catalogo);
      const ens = enmiendas.filter((x) => x.informe_id === e.id);
      return {
        id: e.id,
        tipo: e.tipo,
        destinatario: destinatarioDe(e, nombres),
        origen: e.origen,
        carrera,
        dias: carrera.fecha ? diasEntre(hoy, carrera.fecha) : null,
        fase: faseDeLaBandeja(e, suyas, new Date()),
        abierta: abierta?.n ?? null,
        vigente: vigente?.n ?? null,
        enmiendas: ens.length,
        conflictos: ens.filter((x) => x.conflicto_en !== null).length,
        d7_modo: e.d7_modo,
        entregado_at: e.entregado_at,
        aprobacion: vigente?.aprobacion ?? null,
        canales: [...new Set(entregas.filter((x) => x.informe_id === e.id && x.version_n === vigente?.n && llegoALaPersona(x.canal, x.resultado)).map((x) => viaDeLaEntrega(x.canal, x.resultado)))],
      };
    }),
  };
}

/**
 * Cuántos expedientes esperan al entrenador (D10): los mismos que suman las
 * pestañas «Por revisar» y «Solicitados» de la bandeja (`contarPendientes`,
 * con la misma fase derivada y las mismas versiones). Ligera: solo las
 * columnas que mira la fase. `null` si no se puede leer (sin la migración, o
 * fuera de sesión): el menú entonces no pinta número.
 */
export async function leerPendientes(cliente: ClienteDelCatalogo): Promise<number | null> {
  const r = await leerFilas(
    "pendientes",
    cliente.from(TABLAS_PREPARAR.informes).select("id, estado, version_borrador, solicitado_at, entregado_at, aprobado_at, rechazado_at").limit(1000),
  );
  if (!r.ok) return null;
  const expedientes = r.datos.map(expedienteDeFila);
  if (expedientes.length === 0) return 0;
  const vs = await leerFilas(
    "pendientes.versiones",
    cliente.from(TABLAS_MOTOR.versiones).select("informe_id, n, estado, motivo, aprobacion, aprobada_at").in("informe_id", expedientes.map((e) => e.id)),
  );
  if (!vs.ok) return null;
  return contarPendientes(expedientes, vs.datos.map(versionLigeraDeFila));
}

export interface ExpedienteEntero {
  expediente: Expediente;
  destinatario: Destinatario;
  carrera: CarreraDeLaBandeja;
  versiones: VersionLigera[];
  enmiendas: Enmienda[];
  entregas: Entrega[];
  /** Nombres para el historial: entrenadores (profiles) y atleta. */
  nombres: Record<string, string>;
  fase: FaseDeLaBandeja;
}

/** Un expediente suyo por id, con su historia; `datos: null` si no existe o no es suyo (RLS). */
export async function leerExpediente(cliente: ClienteDelCatalogo, id: string): Promise<LecturaDelCatalogo<ExpedienteEntero | null>> {
  const ex = await leerFilaDelExpediente(cliente, id);
  if (!ex.ok) return ex;
  if (!ex.datos) return { ok: true, datos: null };
  const expediente = ex.datos;
  const [vs, ens, ents] = await Promise.all([
    leerFilas("expediente.versiones", cliente.from(TABLAS_MOTOR.versiones).select(COLUMNAS_VERSION_LIGERA).eq("informe_id", id).order("n", { ascending: false })),
    leerFilas("expediente.enmiendas", cliente.from(TABLAS_MOTOR.enmiendas).select(COLUMNAS_ENMIENDA).eq("informe_id", id).order("creada_at", { ascending: true })),
    leerFilas("expediente.entregas", cliente.from(TABLAS_MOTOR.entregas).select(COLUMNAS_ENTREGA).eq("informe_id", id).order("at", { ascending: false })),
  ]);
  if (!vs.ok) return vs;
  if (!ens.ok) return ens;
  if (!ents.ok) return ents;
  const versiones = vs.datos.map(versionLigeraDeFila);
  const enmiendas = ens.datos.map(enmiendaDeFila);
  const entregas = ents.datos.map(entregaDeFila);
  const personas = [
    ...versiones.flatMap((v) => [v.creada_por, v.tomada_por, v.aprobada_por, v.descartada_por]),
    ...enmiendas.flatMap((e) => [e.autor, e.retirada_por]),
    ...entregas.map((e) => e.por),
    expediente.solicitado_por,
    expediente.aprobado_por,
  ].filter((x): x is string => !!x);
  const [atletas, catalogo, perfiles] = await Promise.all([
    nombresDeAtletas(cliente, expediente.athlete_id ? [expediente.athlete_id] : []),
    carrerasDelCatalogo(cliente, expediente.catalogo_id ? [expediente.catalogo_id] : []),
    personas.length > 0
      ? leerFilas("expediente.perfiles", cliente.from("profiles").select("id, display_name").in("id", [...new Set(personas)]))
      : Promise.resolve({ ok: true as const, datos: [] as Array<Record<string, unknown>> }),
  ]);
  const nombres: Record<string, string> = {};
  if (perfiles.ok) for (const p of perfiles.datos) if (typeof p.display_name === "string" && p.display_name.trim()) nombres[String(p.id)] = p.display_name.trim();
  for (const [k, v] of atletas) nombres[k] = v;
  return {
    ok: true,
    datos: {
      expediente,
      destinatario: destinatarioDe(expediente, atletas),
      carrera: carreraDe(expediente, catalogo),
      versiones,
      enmiendas,
      entregas,
      nombres,
      fase: faseDeLaBandeja(expediente, versiones, new Date()),
    },
  };
}

/** El contenido entero de UNA versión; `datos: null` si no existe. */
export async function leerVersion(cliente: ClienteDelCatalogo, informeId: string, n: number): Promise<LecturaDelCatalogo<VersionEntera | null>> {
  const r = await leerFilas("version", cliente.from(TABLAS_MOTOR.versiones).select(COLUMNAS_VERSION_ENTERA).eq("informe_id", informeId).eq("n", n).limit(1));
  if (!r.ok) return r;
  return { ok: true, datos: r.datos[0] ? versionEnteraDeFila(r.datos[0]) : null };
}

/** La fila del expediente (lo entregado y lo que solo ve el entrenador), sin su historia; `datos: null` si no existe o no es suyo. */
export async function leerFilaDelExpediente(cliente: ClienteDelCatalogo, informeId: string): Promise<LecturaDelCatalogo<Expediente | null>> {
  const r = await leerFilas("expediente", cliente.from(TABLAS_PREPARAR.informes).select(`${COLUMNAS_INFORME}, ${COLUMNAS_EXPEDIENTE}`).eq("id", informeId).limit(1));
  if (!r.ok) return r;
  return { ok: true, datos: r.datos[0] ? expedienteDeFila(r.datos[0]) : null };
}

/** Las enmiendas VIGENTES de un expediente, de la más vieja a la más nueva (las que aplica la revisión). */
export async function leerEnmiendasVigentes(cliente: ClienteDelCatalogo, informeId: string): Promise<LecturaDelCatalogo<Enmienda[]>> {
  const r = await leerFilas("enmiendas", cliente.from(TABLAS_MOTOR.enmiendas).select(COLUMNAS_ENMIENDA).eq("informe_id", informeId).is("retirada_at", null).order("creada_at", { ascending: true }));
  return r.ok ? { ok: true, datos: r.datos.map(enmiendaDeFila).filter((e) => !e.retirada_at) } : r;
}

/** Las versiones de un expediente, sin su contenido. */
export async function leerVersionesLigeras(cliente: ClienteDelCatalogo, informeId: string): Promise<LecturaDelCatalogo<VersionLigera[]>> {
  const r = await leerFilas("versiones", cliente.from(TABLAS_MOTOR.versiones).select(COLUMNAS_VERSION_LIGERA).eq("informe_id", informeId));
  return r.ok ? { ok: true, datos: r.datos.map(versionLigeraDeFila) } : r;
}

/**
 * Cuántas versiones de un expediente se han hecho CON IA (`modelo` puesto: la
 * IA se llamó y gastó) desde `desde` (ISO): el tope de gasto de `servidor.ts`.
 */
export async function contarVersionesConIa(cliente: ClienteDelCatalogo, informeId: string, desde: string): Promise<LecturaDelCatalogo<number>> {
  const r = await leerFilas(
    "versiones_con_ia",
    cliente.from(TABLAS_MOTOR.versiones).select("n, modelo, creada_at").eq("informe_id", informeId).gte("creada_at", desde).not("modelo", "is", null),
  );
  return r.ok ? { ok: true, datos: r.datos.filter((v) => texto(v.modelo) !== null && String(v.creada_at ?? "") >= desde).length } : r;
}

/* ── El entorno de la carrera (antes en catalogo-queries.ts) ────────────── */

/**
 * Los lugares de OpenStreetMap alrededor de una carrera del catálogo, todos
 * los tipos, por distancia. La tabla guarda como mucho unos 150 por carrera
 * y carga: el tope de 1.000 de PostgREST no se toca. Solo la ÚLTIMA carga de
 * cada tipo y, si ya hay filas medidas desde la salida, sin las de la sede
 * (`filasDeLaUltimaCarga`, `desdeLaMejorReferencia`). Sin la tabla, `sinActivar`.
 * Es público (como el catálogo): vale la sesión del entrenador y el cliente sin
 * sesión del cron de D-7. Lo llaman `motor/servidor.ts` y `regenerar-d7.ts`.
 */
export async function leerEntornoDeLaCarrera(cliente: ClienteDelCatalogo, catalogoId: string): Promise<LecturaDelCatalogo<LugarDelEntorno[]>> {
  try {
    const { data, error } = await cliente.from(TABLA_DEL_ENTORNO).select("*").eq("carrera_id", catalogoId).order("distancia_m", { ascending: true }).limit(1000);
    if (error) {
      if (!esSinActivar(error)) console.error("[preparacion.entorno.leer]", error.code, error.message);
      return { ok: false, sinActivar: esSinActivar(error) };
    }
    const filas = filasDeLaUltimaCarga((data ?? []) as Array<Record<string, unknown>>);
    const lugares = desdeLaMejorReferencia(filas.map(lugarDeFila).filter((x): x is LugarDelEntorno => x !== null));
    return { ok: true, datos: lugares };
  } catch (e) {
    console.error("[preparacion.entorno.leer]", e instanceof Error ? e.message : "error");
    return { ok: false, sinActivar: false };
  }
}

/* ── El catálogo de productos (NUTRICION-TOMAS §1.1) ─────────────────────── */

/** PostgREST corta en 1.000 filas sin avisar: el catálogo tiene ~25 y la lista de ids, como mucho 6 + los de la carrera. */
const TOPE_DE_PRODUCTOS = 1000;

/**
 * Las filas de productos con las columnas de la variante (migración
 * 20261129160000); si la base aún no las tiene (`42703`), otra vez sin ellas:
 * el selector va entonces por marca y nombre, pero no se queda sin catálogo.
 */
async function leerFilasDeProductos(etiqueta: string, consulta: (columnas: string) => PromiseLike<Respuesta>) {
  let sinVariantes = false;
  const r = await leerFilas(
    etiqueta,
    Promise.resolve(consulta(COLUMNAS_PRODUCTO)).then((x): Respuesta => {
      if (!x.error || !esColumnaQueFalta(x.error)) return x;
      sinVariantes = true;
      return { data: [], error: null };
    }),
  );
  return sinVariantes ? leerFilas(etiqueta, consulta(COLUMNAS_PRODUCTO_SIN_VARIANTES)) : r;
}

/**
 * Los productos de esos ids, en UNA consulta (los elegidos y los de la
 * carrera: `idsDeProductos`), también los inactivos (una versión aprobada los
 * cita; la RLS se los deja ver al entrenador). Sin ids no se pregunta nada.
 * Lo que no tiene forma (`productoDeFila`) se cae: ese `ref` quedará sin
 * resolver y no entra en las tomas.
 */
export async function leerProductosPorId(cliente: ClienteDelCatalogo, ids: readonly string[]): Promise<LecturaDelCatalogo<ProductoDeNutricion[]>> {
  const unicos = [...new Set(ids.map((x) => x.toLowerCase()))];
  if (unicos.length === 0) return { ok: true, datos: [] };
  const r = await leerFilasDeProductos("productos.por_id", (columnas) => cliente.from(TABLA_DE_PRODUCTOS).select(columnas).in("id", unicos).limit(TOPE_DE_PRODUCTOS));
  if (!r.ok) return r;
  return { ok: true, datos: r.datos.map(productoDeFila).filter((p): p is ProductoDeNutricion => p !== null) };
}

/** Los activos del catálogo, por marca y nombre, verificados o no (el selector marca «sin verificar»). */
export async function leerCatalogoDeProductos(cliente: ClienteDelCatalogo): Promise<LecturaDelCatalogo<ProductoDeNutricion[]>> {
  const r = await leerFilasDeProductos("productos.catalogo", (columnas) =>
    cliente.from(TABLA_DE_PRODUCTOS).select(columnas).eq("activo", true).order("marca", { ascending: true }).order("nombre", { ascending: true }).limit(TOPE_DE_PRODUCTOS),
  );
  if (!r.ok) return r;
  return { ok: true, datos: r.datos.map(productoDeFila).filter((p): p is ProductoDeNutricion => p !== null && p.activo) };
}

/**
 * LA TABLA COMPLETA del catálogo (`/competiciones/productos`): todas las
 * variantes, también las inactivas (la RLS se las deja ver al entrenador),
 * con la discrepancia. El orden (marca → producto → sabor) lo pone la página
 * (`marcasDelCatalogo`).
 */
export async function leerTablaDeProductos(cliente: ClienteDelCatalogo): Promise<LecturaDelCatalogo<ProductoDeNutricion[]>> {
  const r = await leerFilasDeProductos("productos.tabla", (columnas) =>
    cliente.from(TABLA_DE_PRODUCTOS).select(columnas).order("marca", { ascending: true }).order("nombre", { ascending: true }).limit(TOPE_DE_PRODUCTOS),
  );
  if (!r.ok) return r;
  return { ok: true, datos: r.datos.map(productoDeFila).filter((p): p is ProductoDeNutricion => p !== null) };
}

/* ── Sus atletas ──────────────────────────────────────────────────────────── */

/** Sus atletas para «Lanzar»: id, nombre y fecha de nacimiento (solo para «mayor de edad», R11). */
export async function leerMisAtletas(cliente: ClienteDelCatalogo, coachId: string): Promise<LecturaDelCatalogo<Array<{ id: string; nombre: string; adulto: boolean | null }>>> {
  const r = await leerFilas("mis_atletas", cliente.from("athletes").select("id, first_name, last_name, birthdate").eq("coach_id", coachId).order("first_name", { ascending: true }));
  if (!r.ok) return r;
  return { ok: true, datos: r.datos.map((a) => ({ id: String(a.id), nombre: nombreDeAtleta(a), adulto: adultoDesde(texto(a.birthdate)) })) };
}

/** Lo que pidió un atleta desde Nexo para una carrera: con ello, «Lanzar» llega relleno y marcado «del atleta» (§5.2). */
export interface SolicitudDelAtleta {
  athleteId: string;
  catalogoId: string;
  respuestas: RespuestasDelFormulario;
}

/** Las peticiones de Nexo de sus atletas (la RLS: solo las de los suyos), con respuestas válidas. */
export async function leerSolicitudesDeMisAtletas(cliente: ClienteDelCatalogo): Promise<LecturaDelCatalogo<SolicitudDelAtleta[]>> {
  const r = await leerFilas(
    "solicitudes",
    cliente.from(TABLAS_PREPARAR.informes).select("athlete_id, catalogo_id, solicitud").eq("origen", "nexo").not("athlete_id", "is", null).not("solicitud", "is", null),
  );
  if (!r.ok) return r;
  return {
    ok: true,
    datos: r.datos.flatMap((f) => {
      const athleteId = texto(f.athlete_id);
      const catalogoId = texto(f.catalogo_id);
      const respuestas = f.solicitud ? validarRespuestas(f.solicitud) : null;
      return athleteId && catalogoId && respuestas && Object.keys(respuestas).length > 0 ? [{ athleteId, catalogoId, respuestas }] : [];
    }),
  };
}

/** ¿Mayor de edad hoy? `null` sin fecha de nacimiento. */
export function adultoDesde(nacimiento: string | null, hoy: string = new Date().toISOString().slice(0, 10)): boolean | null {
  if (!nacimiento || !/^\d{4}-\d{2}-\d{2}/.test(nacimiento)) return null;
  const [a, m, d] = nacimiento.slice(0, 10).split("-").map(Number) as [number, number, number];
  const [ha, hm, hd] = hoy.split("-").map(Number) as [number, number, number];
  const edad = ha - a - (hm < m || (hm === m && hd < d) ? 1 : 0);
  return edad >= 18;
}

