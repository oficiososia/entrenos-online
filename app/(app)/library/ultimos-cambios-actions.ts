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

const comoResultado = async (p: Promise<{ ok: true } | { ok: false; error: string }>): Promise<ResultadoDeDeshacer> => {
  const r = await p;
  return r.ok ? { ok: true } : { ok: false, error: r.error };
};

const REGISTRO_BIBLIOTECA: RegistroDeAmbito = {
  [TIPO_ESCRIBIR_ENTRENO]: { boton: "Deshacer", deshacer: (t) => comoResultado(deshacerEscribirEntreno(t as TokenDeshacer)) },
  [TIPO_ESCRIBIR_VARIOS]: { boton: "Deshacer", deshacer: (t) => comoResultado(deshacerEscribirVarios(t as TokenDeshacerLote)) },
  [TIPO_BAJAR_NIVELES]: { boton: "Deshacer", deshacer: (t) => comoResultado(deshacerGenerarDiezNiveles(t)) },
  [TIPO_BAJAR_NIVEL_ENTERO]: { boton: "Deshacer", deshacer: (t) => comoResultado(deshacerNivelEnDiezAccion(t)) },
  [TIPO_GUARDAR_TRANSICION]: { boton: "Deshacer", deshacer: (t) => comoResultado(deshacerGuardarTransicion(t)) },
  [TIPO_DESCARTAR_DERIVADA]: { boton: "Recuperar", deshacer: (t) => comoResultado(deshacerDescarte(t as DescarteHecho)) },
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
  await requireCoach();
  const supabase = await createClient();
  const r: LecturaDeCambios = await leerCambios(supabase, "biblioteca");
  if (!r.ok) return r;
  return { ok: true, data: paraLaLista(r.data), ...(r.sinTabla ? { sinTabla: true } : {}) };
}

const idSchema = z.string().uuid();

export async function deshacerCambioDeLaBiblioteca(id: string): Promise<ResultadoDeDeshacer> {
  await requireCoach();
  const p = idSchema.safeParse(id);
  if (!p.success) return { ok: false, error: "Cambio no válido." };
  const supabase = await createClient();
  const c = await leerCambio(supabase, p.data);
  if (!c || c.ambito !== "biblioteca") return { ok: false, error: "Ese cambio ya no está." };
  // La acción de su tipo deshace Y marca la fila (la misma que el toast).
  return deshacerConElRegistro(REGISTRO_BIBLIOTECA, c);
}
