"use server";

/**
 * Las actions de `/competiciones/hidratos` (PLAN-INTEGRACION-PABLO §4 A5): FINAS. Cada una
 * comprueba que es un entrenador, valida con `validarBiblioteca` (A3, con el catálogo de
 * productos como lista negra de marcas: decisión 6 del dueño) y escribe con
 * `bibliotecas/queries.ts` (A4); la RLS limita todo a las suyas.
 *
 * Decisiones del dueño (3-dic) que se cumplen aquí:
 *   · editar el CONTENIDO de una `aprobada` la devuelve a `borrador` (`volverABorrador`): hay
 *     que aprobarla otra vez; la base ya sube la versión, borra la firma y le quita el «por
 *     defecto» (trigger de la migración 54);
 *   · ninguna idea lleva un producto del catálogo ni una marca;
 *   · la firma solo con `nutricion_firma_dn_activa = 1` (la base la rechaza si no).
 *
 * `buscarAlimentosAction` busca en `alimentos_de_referencia` (migración 53) por el nombre en
 * español (con o sin tildes) o en inglés. Sin las migraciones: `sin_activar`, nunca «no hay nada».
 */

import { revalidatePath } from "next/cache";

import {
  casaConLaBusqueda,
  ordenarResultados,
  patronSinTildes,
  textoDeLaBusqueda,
  type AlimentoDeReferencia,
} from "@/components/competiciones/bibliotecas/modelo-del-editor";
import { requireCoach } from "@/lib/auth";
import { BIBLIOTECA_DEL_SISTEMA, type Biblioteca } from "@/lib/preparacion-carrera/bibliotecas/biblioteca";
import {
  anotarFirma,
  aprobarBiblioteca,
  actualizarBiblioteca,
  crearBiblioteca,
  leerBiblioteca,
  marcarPorDefecto,
  retirarBiblioteca,
  volverABorrador,
  type BibliotecaGuardada,
  type ClienteDeBibliotecas,
  type FalloDeBiblioteca,
  type FirmaDeBiblioteca,
} from "@/lib/preparacion-carrera/bibliotecas/queries";
import { validarBiblioteca, type MotivoDeRechazo } from "@/lib/preparacion-carrera/bibliotecas/validar";
import { esChatSinActivar as esSinActivar } from "@/lib/grupo-chat/contrato";
import { leerTablaDeProductos } from "@/lib/preparacion-carrera/motor/queries";
import { createClient } from "@/lib/supabase/server";

export type ResultadoDeBiblioteca<T> = { ok: true; datos: T } | { ok: false; motivo: FalloDeBiblioteca; motivos?: MotivoDeRechazo[] };

const RUTA = "/competiciones/hidratos";

/** El cliente con la sesión; la puerta (`requireCoach`) la llama cada acción explícitamente. */
async function cliente(): Promise<ClienteDeBibliotecas> {
  return (await createClient()) as unknown as ClienteDeBibliotecas;
}

/** Valida con el catálogo como lista negra (si el catálogo no se puede leer, sin él: las marcas escritas siguen cayendo). */
async function validar(c: ClienteDeBibliotecas, contenido: unknown): Promise<{ ok: true; biblioteca: Biblioteca } | { ok: false; motivo: "no_valida"; motivos: MotivoDeRechazo[] }> {
  const productos = await leerTablaDeProductos(c as unknown as Parameters<typeof leerTablaDeProductos>[0]);
  const catalogo = productos.ok ? productos.datos.map((p) => ({ marca: p.marca, nombre: p.nombre })) : [];
  const r = validarBiblioteca(contenido, { catalogo });
  return r.ok ? r : { ok: false, motivo: "no_valida", motivos: r.motivos };
}

const fallo = <T>(r: { ok: false; motivo: FalloDeBiblioteca }): ResultadoDeBiblioteca<T> => ({ ok: false, motivo: r.motivo });

/** Una nueva, en borrador: copia de la del sistema o de otra suya (`desde`). Devuelve su id. */
export async function crearBibliotecaAction(nombre: string, desde: string | null = null): Promise<ResultadoDeBiblioteca<string>> {
  await requireCoach();
  const c = await cliente();
  let contenido: unknown = BIBLIOTECA_DEL_SISTEMA;
  if (desde) {
    const origen = await leerBiblioteca(c, desde);
    if (!origen.ok) return { ok: false, motivo: origen.sinActivar ? "sin_activar" : "error" };
    if (!origen.datos) return { ok: false, motivo: "no_encontrada" };
    contenido = origen.datos.contenido;
  }
  const v = await validar(c, contenido);
  if (!v.ok) return v;
  const r = await crearBiblioteca(c, { nombre, contenido: v.biblioteca });
  if (!r.ok) return fallo(r);
  revalidatePath(RUTA);
  return { ok: true, datos: r.datos.id };
}

/**
 * Guarda el nombre y el contenido. Si el contenido cambia en una `aprobada`, vuelve a
 * `borrador` (hay que aprobarla otra vez). Una `retirada` no se edita: antes, «Recuperar».
 */
export async function guardarBibliotecaAction(id: string, cambios: { nombre: string; contenido: unknown }): Promise<ResultadoDeBiblioteca<BibliotecaGuardada>> {
  await requireCoach();
  const c = await cliente();
  const actual = await leerBiblioteca(c, id);
  if (!actual.ok) return { ok: false, motivo: actual.sinActivar ? "sin_activar" : "error" };
  if (!actual.datos) return { ok: false, motivo: "no_encontrada" };
  if (actual.datos.estado === "retirada") return { ok: false, motivo: "no_valida" };
  const v = await validar(c, cambios.contenido);
  if (!v.ok) return v;
  const otroContenido = JSON.stringify(v.biblioteca) !== JSON.stringify(actual.datos.contenido);
  const r = await actualizarBiblioteca(c, id, { nombre: cambios.nombre, ...(otroContenido ? { contenido: v.biblioteca } : {}) });
  if (!r.ok) return fallo(r);
  let fuera = r.datos;
  if (otroContenido && actual.datos.estado === "aprobada") {
    const b = await volverABorrador(c, id);
    if (!b.ok) return fallo(b);
    fuera = b.datos;
  }
  revalidatePath(RUTA);
  return { ok: true, datos: fuera };
}

/** La aprueba, si lo guardado pasa el validador. */
export async function aprobarBibliotecaAction(id: string): Promise<ResultadoDeBiblioteca<BibliotecaGuardada>> {
  await requireCoach();
  const c = await cliente();
  const actual = await leerBiblioteca(c, id);
  if (!actual.ok) return { ok: false, motivo: actual.sinActivar ? "sin_activar" : "error" };
  if (!actual.datos) return { ok: false, motivo: "no_encontrada" };
  const v = await validar(c, actual.datos.contenido);
  if (!v.ok) return v;
  const r = await aprobarBiblioteca(c, id);
  if (!r.ok) return fallo(r);
  revalidatePath(RUTA);
  return { ok: true, datos: r.datos };
}

export async function retirarBibliotecaAction(id: string): Promise<ResultadoDeBiblioteca<BibliotecaGuardada>> {
  await requireCoach();
  const r = await retirarBiblioteca(await cliente(), id);
  if (!r.ok) return fallo(r);
  revalidatePath(RUTA);
  return { ok: true, datos: r.datos };
}

/** Una retirada vuelve a borrador (para editarla y aprobarla otra vez). */
export async function recuperarBibliotecaAction(id: string): Promise<ResultadoDeBiblioteca<BibliotecaGuardada>> {
  await requireCoach();
  const r = await volverABorrador(await cliente(), id);
  if (!r.ok) return fallo(r);
  revalidatePath(RUTA);
  return { ok: true, datos: r.datos };
}

/** La marca «por defecto» (solo una aprobada); null la quita. */
export async function marcarPorDefectoAction(id: string | null): Promise<ResultadoDeBiblioteca<string | null>> {
  await requireCoach();
  const r = await marcarPorDefecto(await cliente(), id);
  if (!r.ok) return fallo(r);
  revalidatePath(RUTA);
  return { ok: true, datos: r.datos };
}

/** Anota (o quita, con null) la firma; la base la rechaza con el interruptor a 0. */
export async function anotarFirmaAction(id: string, firma: FirmaDeBiblioteca | null): Promise<ResultadoDeBiblioteca<BibliotecaGuardada>> {
  await requireCoach();
  const r = await anotarFirma(await cliente(), id, firma);
  if (!r.ok) return fallo(r);
  revalidatePath(RUTA);
  return { ok: true, datos: r.datos };
}

const TABLA_ALIMENTOS = "alimentos_de_referencia";
const COLUMNAS_ALIMENTO = "fdc_id, conjunto, nombre_es, nombre_en, categoria, hidratos_100, fibra_alta, unidad";
const LEIDAS = 80;
const DEVUELTAS = 20;

export type ResultadoDeLaBusqueda = { ok: true; alimentos: AlimentoDeReferencia[] } | { ok: false; sinActivar: boolean };

/** Busca alimentos de USDA por su nombre en español (con o sin tildes) o en inglés. */
export async function buscarAlimentosAction(q: string): Promise<ResultadoDeLaBusqueda> {
  await requireCoach();
  const c = await cliente();
  const t = textoDeLaBusqueda(q);
  if (!t) return { ok: true, alimentos: [] };
  const primera = t.split(" ")[0]!;
  try {
    const { data, error } = await c
      .from(TABLA_ALIMENTOS)
      .select(COLUMNAS_ALIMENTO)
      .or(`nombre_es.ilike.${patronSinTildes(primera)},nombre_en.ilike.%${primera}%`)
      .order("nombre_es", { ascending: true })
      .limit(LEIDAS);
    if (error) {
      if (!esSinActivar(error)) console.error("[hidratos.buscar]", error.code, error.message);
      return { ok: false, sinActivar: esSinActivar(error) };
    }
    const filas = ((data ?? []) as Array<Record<string, unknown>>).map(
      (f): AlimentoDeReferencia => ({
        fdc_id: Number(f.fdc_id),
        conjunto: String(f.conjunto ?? ""),
        nombre_es: String(f.nombre_es ?? ""),
        nombre_en: String(f.nombre_en ?? ""),
        categoria: String(f.categoria ?? ""),
        hidratos_100: Number(f.hidratos_100),
        fibra_alta: f.fibra_alta === true,
        unidad: f.unidad === "ml" ? "ml" : "g",
      }),
    );
    return { ok: true, alimentos: ordenarResultados(filas.filter((f) => casaConLaBusqueda(f, t)), t).slice(0, DEVUELTAS) };
  } catch (e) {
    console.error("[hidratos.buscar]", e);
    return { ok: false, sinActivar: false };
  }
}
