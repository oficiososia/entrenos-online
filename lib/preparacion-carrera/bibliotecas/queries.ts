/**
 * Las BIBLIOTECAS DE IDEAS DE HIDRATOS del entrenador, en la base (migración 54,
 * `20261203100000_bibliotecas_de_hidratos.sql`; PLAN-INTEGRACION-PABLO §2.1 y A4).
 *
 * Con SU sesión: la RLS ya lo limita a las suyas (otro entrenador no las ve; el
 * atleta no tiene ningún permiso: lee la copia de su versión aprobada). Listar,
 * leer una, crear, editar (nombre y contenido; el contenido sube la versión y
 * borra la firma, lo hace el trigger), aprobar, retirar, marcar «por defecto»
 * (RPC, un solo paso), anotar o quitar la firma (solo con el interruptor
 * `nutricion_firma_dn_activa` a 1) y apuntar la de un informe.
 *
 * NO valida el contenido: eso es `validar.ts` (A3) y lo llama la action antes
 * de escribir (A5). La base solo pone los topes de forma y tamaño.
 *
 * Sin la migración: `sinActivar`, nunca «no hay nada». Lo llaman
 * `app/(app)/competiciones/hidratos/actions.ts` (A5) y el motor (A6).
 */
import "server-only";

import { esChatSinActivar as esSinActivar } from "@/lib/grupo-chat/contrato";

import type { Biblioteca } from "./biblioteca";

export const TABLA_BIBLIOTECAS = "bibliotecas_de_hidratos";

export type EstadoDeBiblioteca = "borrador" | "aprobada" | "retirada";

export interface FirmaDeBiblioteca {
  nombre: string;
  colegio: string;
  numero: string;
  /** AAAA-MM-DD; no puede ser futura. */
  fecha: string;
}

/** Lo que pinta la tabla de la lista (sin el contenido). */
export interface ResumenDeBiblioteca {
  id: string;
  nombre: string;
  version: number;
  estado: EstadoDeBiblioteca;
  por_defecto: boolean;
  firma: FirmaDeBiblioteca | null;
  created_at: string;
  updated_at: string;
}

export interface BibliotecaGuardada extends ResumenDeBiblioteca {
  coach_id: string;
  contenido: Biblioteca;
}

export interface ClienteDeBibliotecas {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (tabla: string) => any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rpc: (fn: string, args?: Record<string, unknown>) => any;
}

export type LecturaDeBibliotecas<T> = { ok: true; datos: T } | { ok: false; sinActivar: boolean };

export type FalloDeBiblioteca =
  | "sin_activar"
  | "no_encontrada"
  | "no_es_tuya"
  | "no_aprobada"
  | "firma_no_activa"
  | "no_valida"
  | "demasiadas"
  | "error";

export type EscrituraDeBiblioteca<T> = { ok: true; datos: T } | { ok: false; sinActivar: boolean; motivo: FalloDeBiblioteca };

const COLUMNAS_RESUMEN =
  "id, nombre, version, estado, por_defecto, firma_dn_nombre, firma_dn_colegio, firma_dn_numero, firma_dn_fecha, created_at, updated_at";
const COLUMNAS = `${COLUMNAS_RESUMEN}, coach_id, contenido`;

type Fila = Record<string, unknown>;
type ErrorDeBase = { code?: string | null; message?: string | null };
type Respuesta = { data: unknown; error: ErrorDeBase | null };

const ESTADOS: ReadonlyArray<EstadoDeBiblioteca> = ["borrador", "aprobada", "retirada"];

function firmaDeFila(f: Fila): FirmaDeBiblioteca | null {
  const { firma_dn_nombre: nombre, firma_dn_colegio: colegio, firma_dn_numero: numero, firma_dn_fecha: fecha } = f;
  if (typeof nombre !== "string" || typeof colegio !== "string" || typeof numero !== "string" || typeof fecha !== "string") return null;
  return { nombre, colegio, numero, fecha };
}

export function resumenDeFila(f: Fila): ResumenDeBiblioteca {
  const estado = ESTADOS.includes(f.estado as EstadoDeBiblioteca) ? (f.estado as EstadoDeBiblioteca) : "borrador";
  return {
    id: String(f.id),
    nombre: String(f.nombre ?? ""),
    version: Number(f.version ?? 1),
    estado,
    por_defecto: f.por_defecto === true,
    firma: firmaDeFila(f),
    created_at: String(f.created_at ?? ""),
    updated_at: String(f.updated_at ?? ""),
  };
}

export function bibliotecaDeFila(f: Fila): BibliotecaGuardada {
  return { ...resumenDeFila(f), coach_id: String(f.coach_id ?? ""), contenido: f.contenido as Biblioteca };
}

/** El fallo de la base, con su motivo para la pantalla. */
export function motivoDelFallo(error: ErrorDeBase): FalloDeBiblioteca {
  if (esSinActivar(error)) return "sin_activar";
  const m = error.message ?? "";
  if (/firma_no_activa/.test(m)) return "firma_no_activa";
  if (/no_aprobada/.test(m)) return "no_aprobada";
  if (/demasiadas/.test(m)) return "demasiadas";
  if (/no_es_tuyo/.test(m) || error.code === "42501") return "no_es_tuya";
  // CHECK (23514: forma, tamaño, «aprobada» vacía, firma a medias), datos malos (22023, 22P02, 23502).
  if (["23514", "22023", "22P02", "23502", "23503", "23505"].includes(error.code ?? "") || /no_valida/.test(m)) return "no_valida";
  return "error";
}

async function leer<T>(etiqueta: string, consulta: PromiseLike<Respuesta>, convertir: (d: unknown) => T): Promise<LecturaDeBibliotecas<T>> {
  try {
    const { data, error } = await consulta;
    if (error) {
      if (!esSinActivar(error)) console.error(`[bibliotecas.${etiqueta}]`, error.code, error.message);
      return { ok: false, sinActivar: esSinActivar(error) };
    }
    return { ok: true, datos: convertir(data) };
  } catch (e) {
    console.error(`[bibliotecas.${etiqueta}]`, e);
    return { ok: false, sinActivar: false };
  }
}

/** `conFila`: la escritura devuelve la fila y, si no llega (la RLS esconde las de otro), «no encontrada». */
async function escribir<T>(etiqueta: string, consulta: PromiseLike<Respuesta>, convertir: (d: unknown) => T | null, conFila = true): Promise<EscrituraDeBiblioteca<T>> {
  try {
    const { data, error } = await consulta;
    if (error) {
      const motivo = motivoDelFallo(error);
      if (motivo === "error") console.error(`[bibliotecas.${etiqueta}]`, error.code, error.message);
      return { ok: false, sinActivar: motivo === "sin_activar", motivo };
    }
    const datos = convertir(data);
    if (conFila && datos === null) return { ok: false, sinActivar: false, motivo: "no_encontrada" };
    return { ok: true, datos: datos as T };
  } catch (e) {
    console.error(`[bibliotecas.${etiqueta}]`, e);
    return { ok: false, sinActivar: false, motivo: "error" };
  }
}

const unaFila = (d: unknown) => (d ? bibliotecaDeFila(d as Fila) : null);

function nombreValido(nombre: string): string | null {
  const n = nombre.trim();
  return n.length >= 1 && n.length <= 80 ? n : null;
}

const noValida = <T>(): EscrituraDeBiblioteca<T> => ({ ok: false, sinActivar: false, motivo: "no_valida" });

// ── Leer ───────────────────────────────────────────────────────────────────

/** Las suyas, la «por defecto» primero y luego por nombre (sin el contenido). */
export function leerBibliotecas(cliente: ClienteDeBibliotecas): Promise<LecturaDeBibliotecas<ResumenDeBiblioteca[]>> {
  return leer(
    "lista",
    cliente.from(TABLA_BIBLIOTECAS).select(COLUMNAS_RESUMEN).order("por_defecto", { ascending: false }).order("nombre", { ascending: true }),
    (d) => ((d ?? []) as Fila[]).map(resumenDeFila),
  );
}

/** Una suya, entera; null si no existe o no es suya. */
export function leerBiblioteca(cliente: ClienteDeBibliotecas, id: string): Promise<LecturaDeBibliotecas<BibliotecaGuardada | null>> {
  return leer("una", cliente.from(TABLA_BIBLIOTECAS).select(COLUMNAS).eq("id", id).maybeSingle(), unaFila);
}

/**
 * La «por defecto» (aprobada) de un entrenador; null si no tiene. Con su sesión
 * basta la RLS; con el cliente del servidor (entrega al recibir) se filtra por
 * `coachId`.
 */
export function leerBibliotecaPorDefecto(cliente: ClienteDeBibliotecas, coachId?: string): Promise<LecturaDeBibliotecas<BibliotecaGuardada | null>> {
  let consulta = cliente.from(TABLA_BIBLIOTECAS).select(COLUMNAS).eq("por_defecto", true).eq("estado", "aprobada");
  if (coachId) consulta = consulta.eq("coach_id", coachId);
  return leer("por_defecto", consulta.maybeSingle(), unaFila);
}

/** ¿Puede anotar la firma de un dietista-nutricionista? (interruptor de §3.3). Sin la migración: no. */
export async function leerFirmaActiva(cliente: ClienteDeBibliotecas): Promise<LecturaDeBibliotecas<boolean>> {
  return leer("firma_activa", cliente.rpc("bibliotecas_firma_activa"), (d) => d === true);
}

// ── Escribir ───────────────────────────────────────────────────────────────

/** Una nueva, en borrador y versión 1. `coach_id` lo pone la base. */
export function crearBiblioteca(cliente: ClienteDeBibliotecas, datos: { nombre: string; contenido: Biblioteca }): Promise<EscrituraDeBiblioteca<BibliotecaGuardada>> {
  const nombre = nombreValido(datos.nombre);
  if (!nombre) return Promise.resolve(noValida());
  return escribir("crear", cliente.from(TABLA_BIBLIOTECAS).insert({ nombre, contenido: datos.contenido }).select(COLUMNAS).single(), unaFila);
}

function actualizar(cliente: ClienteDeBibliotecas, etiqueta: string, id: string, cambios: Record<string, unknown>): Promise<EscrituraDeBiblioteca<BibliotecaGuardada>> {
  return escribir(etiqueta, cliente.from(TABLA_BIBLIOTECAS).update(cambios).eq("id", id).select(COLUMNAS).maybeSingle(), unaFila);
}

/** Cambia el nombre y/o el contenido. Otro contenido: versión + 1 y sin firma (trigger). */
export function actualizarBiblioteca(
  cliente: ClienteDeBibliotecas,
  id: string,
  cambios: { nombre?: string; contenido?: Biblioteca },
): Promise<EscrituraDeBiblioteca<BibliotecaGuardada>> {
  const fila: Record<string, unknown> = {};
  if (cambios.nombre !== undefined) {
    const nombre = nombreValido(cambios.nombre);
    if (!nombre) return Promise.resolve(noValida());
    fila.nombre = nombre;
  }
  if (cambios.contenido !== undefined) fila.contenido = cambios.contenido;
  if (Object.keys(fila).length === 0) return Promise.resolve(noValida());
  return actualizar(cliente, "actualizar", id, fila);
}

/** La deja `aprobada` (la base exige que tenga raciones e ideas). Validarla antes con `validarBiblioteca`. */
export function aprobarBiblioteca(cliente: ClienteDeBibliotecas, id: string): Promise<EscrituraDeBiblioteca<BibliotecaGuardada>> {
  return actualizar(cliente, "aprobar", id, { estado: "aprobada" });
}

/** La retira (deja de poder asignarse; si era la «por defecto», deja de serlo). Lo ya aprobado no cambia. */
export function retirarBiblioteca(cliente: ClienteDeBibliotecas, id: string): Promise<EscrituraDeBiblioteca<BibliotecaGuardada>> {
  return actualizar(cliente, "retirar", id, { estado: "retirada" });
}

/** La vuelve a borrador (para retocarla sin que se asigne mientras). */
export function volverABorrador(cliente: ClienteDeBibliotecas, id: string): Promise<EscrituraDeBiblioteca<BibliotecaGuardada>> {
  return actualizar(cliente, "borrador", id, { estado: "borrador" });
}

/** Marca la «por defecto» (solo una `aprobada` suya); null la quita. Devuelve el id que queda. */
export function marcarPorDefecto(cliente: ClienteDeBibliotecas, id: string | null): Promise<EscrituraDeBiblioteca<string | null>> {
  return escribir("por_defecto", cliente.rpc("biblioteca_hidratos_por_defecto", { p_biblioteca: id }), () => id, false);
}

/**
 * Anota (o quita, con null) la firma de un dietista-nutricionista colegiado.
 * Con `nutricion_firma_dn_activa` a 0 la base la rechaza (`firma_no_activa`);
 * quitarla, siempre.
 */
export function anotarFirma(cliente: ClienteDeBibliotecas, id: string, firma: FirmaDeBiblioteca | null): Promise<EscrituraDeBiblioteca<BibliotecaGuardada>> {
  if (firma) {
    const campos = [firma.nombre, firma.colegio, firma.numero].map((s) => s.trim());
    const [nombre, colegio, numero] = campos as [string, string, string];
    if (!nombre || nombre.length > 120 || !colegio || colegio.length > 120 || !numero || numero.length > 40 || !/^\d{4}-\d{2}-\d{2}$/.test(firma.fecha)) {
      return Promise.resolve(noValida());
    }
    return actualizar(cliente, "firma", id, { firma_dn_nombre: nombre, firma_dn_colegio: colegio, firma_dn_numero: numero, firma_dn_fecha: firma.fecha });
  }
  return actualizar(cliente, "firma", id, { firma_dn_nombre: null, firma_dn_colegio: null, firma_dn_numero: null, firma_dn_fecha: null });
}

/**
 * Apunta la biblioteca de UN informe suyo (null = la por defecto o la del
 * sistema). Solo la elección: la versión nueva con la copia la abre el motor (A6).
 */
export function asignarBibliotecaAlInforme(cliente: ClienteDeBibliotecas, informeId: string, bibliotecaId: string | null): Promise<EscrituraDeBiblioteca<string | null>> {
  return escribir("asignar", cliente.rpc("informe_biblioteca_asignar", { p_informe: informeId, p_biblioteca: bibliotecaId }), () => bibliotecaId, false);
}
