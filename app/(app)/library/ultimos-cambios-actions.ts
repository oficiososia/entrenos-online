"use server";

/**
 * «Últimos cambios» de la biblioteca: leer la semana y deshacer uno. FINAS:
 * el historial es el genérico de `lib/ultimos-cambios/`; aquí está el REGISTRO
 * de la biblioteca (qué tipos apunta y con qué acción se deshace cada uno: la
 * misma que el «Deshacer» de su toast, que además marca la fila).
 * Lo monta `components/library/ultimos-cambios-de-la-biblioteca.tsx`.
 */

import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { leerCambio, leerCambios, type LecturaDeCambios } from "@/lib/ultimos-cambios/queries";
import { botonDe, deshacerConElRegistro, type RegistroDeAmbito, type ResultadoDeDeshacer } from "@/lib/ultimos-cambios/registro";
import { avisoDeArrastre, type CambioApuntado, type CambioEnLaLista, type LecturaDeLaLista } from "@/lib/ultimos-cambios/cambios";
import {
  TIPO_BAJAR_NIVELES,
  TIPO_BAJAR_NIVEL_ENTERO,
  TIPO_DESCARTAR_DERIVADA,
  TIPO_ESCRIBIR_ENTRENO,
  TIPO_ESCRIBIR_VARIOS,
  TIPO_GUARDAR_TRANSICION,
} from "@/lib/library/ultimos-cambios";
import {
  deshacerEscribirEntreno,
  deshacerEscribirVarios,
  type TokenDeshacer,
  type TokenDeshacerLote,
} from "./escribir-entreno-actions";
import { deshacerGenerarDiezNiveles, deshacerNivelEnDiezAccion } from "./generar-diez-niveles-actions";
import { deshacerDescarte, type DescarteHecho } from "./rejilla-derivada-actions";
import { deshacerGuardarTransicion } from "./transiciones-actions";

const comoResultado = async (
  p: Promise<{ ok: true; data?: { aviso?: string } | void } | { ok: false; error: string }>,
): Promise<ResultadoDeDeshacer> => {
  const r = await p;
  if (!r.ok) return { ok: false, error: r.error };
  const aviso = r.data ? r.data.aviso : undefined;
  return aviso ? { ok: true, aviso } : { ok: true };
};

const REGISTRO_BIBLIOTECA: RegistroDeAmbito = {
  [TIPO_ESCRIBIR_ENTRENO]: { boton: "Deshacer", deshacer: (t, id) => comoResultado(deshacerEscribirEntreno(t as TokenDeshacer, id)) },
  [TIPO_ESCRIBIR_VARIOS]: { boton: "Deshacer", deshacer: (t, id) => comoResultado(deshacerEscribirVarios(t as TokenDeshacerLote, id)) },
  [TIPO_BAJAR_NIVELES]: { boton: "Deshacer", deshacer: (t, id) => comoResultado(deshacerGenerarDiezNiveles(t, id)) },
  [TIPO_BAJAR_NIVEL_ENTERO]: { boton: "Deshacer", deshacer: (t, id) => comoResultado(deshacerNivelEnDiezAccion(t, id)) },
  [TIPO_GUARDAR_TRANSICION]: { boton: "Deshacer", deshacer: (t, id) => comoResultado(deshacerGuardarTransicion(t, id)) },
  [TIPO_DESCARTAR_DERIVADA]: { boton: "Recuperar", deshacer: (t, id) => comoResultado(deshacerDescarte(t as DescarteHecho, id)) },
};

function paraLaLista(lista: CambioApuntado[]): CambioEnLaLista[] {
  return lista.map((c) => ({
    id: c.id,
    que: c.que,
    fecha: c.fecha,
    deshecho: c.deshecho,
    boton: botonDe(REGISTRO_BIBLIOTECA, c),
    aviso: c.deshecho ? null : avisoDeArrastre(lista, c.id),
  }));
}

export async function leerUltimosCambiosDeLaBiblioteca(): Promise<LecturaDeLaLista> {
  const user = await requireCoach();
  const supabase = await createClient();
  // Por dueño: el super admin solo ve los SUYOS (ver la cabecera de `queries.ts`).
  const r: LecturaDeCambios = await leerCambios(supabase, "biblioteca", user.id);
  if (!r.ok) return r;
  return { ok: true, data: paraLaLista(r.data), ...(r.sinTabla ? { sinTabla: true } : {}) };
}

const idSchema = z.string().uuid();

export async function deshacerCambioDeLaBiblioteca(id: string): Promise<ResultadoDeDeshacer> {
  const user = await requireCoach();
  const p = idSchema.safeParse(id);
  if (!p.success) return { ok: false, error: "Cambio no válido." };
  const supabase = await createClient();
  const c = await leerCambio(supabase, p.data, user.id);
  if (!c || c.ambito !== "biblioteca") return { ok: false, error: "Ese cambio ya no está." };
  // La acción de su tipo RECLAMA la fila por su id, deshace y, si falla, la
  // suelta (la misma acción que el toast, con el mismo id).
  return deshacerConElRegistro(REGISTRO_BIBLIOTECA, c);
}
