/**
 * APLICAR LA IMPORTACIÓN — apunta la importación, crea los atletas y los grupos
 * de la lista que el entrenador pegó y deja apuntado todo lo que creó, para
 * poder deshacerlo. **NO guarda ninguna sesión de TrainingPeaks**: eso lo hace
 * `sesiones-core.ts` después, atleta a atleta y por trozos, con el
 * `importacionId` que devuelve esto (un server action admite ~1 MB y los ZIP
 * viajan en trozos). Los atletas creados aquí y los que ya existían se tratan
 * igual cuando llegan sus sesiones.
 *
 * Lo llama la server action fina de la pantalla de importación. Recibe
 * el cliente de Supabase del entrenador (la RLS decide qué es suyo): nada
 * salta RLS ni usa service_role.
 *
 * ## Qué hace, en este orden
 *
 *   1. Comprueba el consentimiento (declarado y de la versión vigente).
 *   2. Lee el roster y los grupos de AHORA y vuelve a leer el texto contra
 *      ellos (`leerAlta`): el servidor no se fía de los estados que le manda
 *      el navegador, que pueden estar viejos (otra pestaña, otro dispositivo).
 *   3. Si alguna línea sale con error, para: ninguna ambigüedad se resuelve
 *      sola. Las `ya_existe` se saltan (no se duplican ni se mueven). Sin
 *      ninguna línea NUEVA tampoco hay nada que crear, SALVO que la pantalla
 *      diga que hay ficheros asignados (`conFicheros`): entonces la importación
 *      solo apunta el sello al que se colgarán las sesiones de atletas que ya
 *      existen.
 *   4. Apunta la importación en `tp_importaciones` ANTES de crear nada, con el
 *      consentimiento declarado (fecha + versión del texto): todo lo que se
 *      cree después queda sellado por ella.
 *   5. Crea los grupos que faltan (`crearGrupo`), uno por nombre.
 *   6. Crea cada atleta con `crearAtleta` (`lib/athletes/alta.ts`: el MISMO
 *      camino que el diálogo «Nuevo atleta») y actualiza el sello después de
 *      cada uno: si la función se corta a medias, lo ya creado está apuntado.
 *   7. Mete a cada atleta en su grupo con `moverAtletas` y guarda
 *      `pertenencias_antes` (para unos atletas recién creados es vacío, pero
 *      es lo que `restaurarPertenencias` espera).
 *
 * Si algo falla, para y lo dice: lo escrito queda sellado y se puede deshacer
 * (`deshacer-core.ts`) o reintentar (los atletas ya creados salen entonces
 * como `ya_existe` y no se duplican).
 *
 * ## Sin la migración
 *
 * Si `tp_importaciones` no existe devuelve «falta aplicar la migración …» y no
 * crea nada (`importaciones.ts`).
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { crearAtleta } from "@/lib/athletes/alta";
import type { Database, Json } from "@/lib/database.types";
import { crearGrupo, moverAtletas } from "@/lib/grupos/grupos-escritura";
import type { PertenenciaCruda } from "@/lib/grupos/grupos";
import { claveDeGrupo, gruposACrear, leerAlta, type LineaAlta } from "./alta-en-bloque";
import { CONSENTIMIENTO_VERSION } from "./consentimiento";
import { errorDeImportaciones, leerRosterYGrupos } from "./importaciones";

type Cliente = SupabaseClient<Database>;

export interface EntradaAplicar {
  /** La lista pegada tal cual: el servidor la vuelve a leer. */
  texto: string;
  /** La casilla de arriba del paso 3. */
  consentimiento: { declarado: boolean; version: string };
  /** El grupo de las líneas que no traen uno (ver `ContextoDelAlta`). */
  grupoPorDefecto?: string | null;
  /** Grupos nuevos desmarcados en «crear el grupo X» (ver `ContextoDelAlta`). */
  gruposQueNoSeCrean?: readonly string[];
  /** Las cifras de la pasada en seco, para enseñarlas luego en «Importaciones anteriores». */
  resumen?: Json;
  /**
   * La pantalla tiene ficheros asignados con sesiones por guardar: la
   * importación puede apuntarse aunque no haya ningún atleta NUEVO que crear
   * (las sesiones son de atletas que ya existen).
   */
  conFicheros?: boolean;
}

export interface AtletaCreado {
  id: string;
  nombre: string;
  /** Número de línea del texto pegado. */
  linea: number;
  grupo: string | null;
}

export interface GrupoCreado {
  id: string;
  nombre: string;
}

interface LoEscrito {
  importacionId: string | null;
  atletas: AtletaCreado[];
  gruposCreados: GrupoCreado[];
}

export type ResultadoAplicar =
  | (LoEscrito & {
      ok: true;
      importacionId: string;
      /** Las líneas que ya existían: no se tocaron. */
      yaExistian: LineaAlta[];
      /** Grupos que ya tienen un plan: los atletas nuevos no reciben nada solos (la pantalla ofrece la vista previa). */
      planesDeGrupo: Array<{ grupoId: string; planId: string }>;
    })
  | (LoEscrito & {
      ok: false;
      error: string;
      /** Si el fallo es por líneas con error, cuáles. */
      lineasConError?: LineaAlta[];
    });

const TOPE_ATLETAS = 200; // el de moverAtletas por llamada; una importación grande va en trozos de esto

export async function aplicarImportacion(
  supabase: Cliente,
  coachId: string,
  entrada: EntradaAplicar,
): Promise<ResultadoAplicar> {
  const hecho: LoEscrito = { importacionId: null, atletas: [], gruposCreados: [] };
  const parar = (error: string, extra: { lineasConError?: LineaAlta[] } = {}): ResultadoAplicar => ({
    ...hecho,
    ok: false,
    error,
    ...extra,
  });

  // 1 · Consentimiento.
  if (!entrada.consentimiento.declarado) {
    return parar("Marca la casilla del consentimiento: es lo que deja escrito que tienes el permiso de tus atletas.");
  }
  if (entrada.consentimiento.version !== CONSENTIMIENTO_VERSION) {
    return parar("El texto del consentimiento ha cambiado desde que lo leíste. Recarga la página, léelo y márcalo de nuevo.");
  }

  // 2 · El texto contra el roster de ahora.
  const contexto = await leerRosterYGrupos(supabase, coachId);
  if (!contexto.ok) return parar(contexto.error);
  const lineas = leerAlta(entrada.texto, {
    ...contexto,
    grupoPorDefecto: entrada.grupoPorDefecto,
    gruposQueNoSeCrean: entrada.gruposQueNoSeCrean,
  });

  // 3 · Nada se resuelve a medias.
  const conError = lineas.filter((l) => l.estado === "error");
  if (conError.length > 0) {
    return parar(
      `Hay ${conError.length} ${conError.length === 1 ? "línea con error" : "líneas con error"}: arréglalas o quítalas antes de importar. No se ha creado nada.`,
      { lineasConError: conError },
    );
  }
  const yaExistian = lineas.filter((l) => l.estado === "ya_existe");
  const nuevas = lineas.filter((l) => l.estado === "nueva");
  if (nuevas.length === 0 && !entrada.conFicheros) {
    return parar(
      lineas.length === 0
        ? "La lista está vacía: pega una línea por atleta."
        : "Todos esos atletas ya están en tu lista: no hay nada que crear.",
    );
  }

  // 4 · Apuntar la importación ANTES de crear nada.
  const { data: fila, error: errSello } = await supabase
    .from("tp_importaciones")
    .insert({
      coach_id: coachId,
      consentimiento_declarado_at: new Date().toISOString(),
      consentimiento_version: entrada.consentimiento.version,
      resumen: entrada.resumen ?? {},
    })
    .select("id")
    .single();
  if (errSello || !fila) {
    return parar(
      errorDeImportaciones("importacion_tp.apuntar", errSello ?? { message: "sin fila" }, {
        coachId,
        queIntentaba: "Apuntar la importación antes de crear los atletas y guardar las sesiones",
      }),
    );
  }
  const importacionId = fila.id;
  hecho.importacionId = importacionId;

  const sellar = async (patch: Database["public"]["Tables"]["tp_importaciones"]["Update"]): Promise<string | null> => {
    const { error } = await supabase.from("tp_importaciones").update(patch).eq("id", importacionId);
    return error
      ? errorDeImportaciones("importacion_tp.sellar", error, {
          coachId,
          queIntentaba: "Anotar lo que se ha creado en la importación",
        })
      : null;
  };
  const fallo = (motivo: string) =>
    parar(
      `${motivo} Lo creado hasta aquí queda apuntado en la importación: puedes deshacerla desde «Importaciones anteriores».`,
    );

  // 5 · Los grupos que faltan, uno por nombre.
  const grupoIdPorClave = new Map<string, string>();
  for (const nombre of gruposACrear(nuevas)) {
    const g = await crearGrupo(supabase, coachId, { nombre, color: undefined });
    if (!g.ok) return fallo(`No he podido crear el grupo «${nombre}»: ${g.error}`);
    hecho.gruposCreados.push({ id: g.data.id, nombre });
    grupoIdPorClave.set(claveDeGrupo(nombre), g.data.id);
    const e = await sellar({ grupos_creados: hecho.gruposCreados.map((x) => x.id) });
    if (e) return fallo(e);
  }

  // 6 · Los atletas, uno a uno, sellando cada vez.
  const grupoDeCada = new Map<string, string>(); // atleta → grupo
  const atletasIds: string[] = [];
  for (const l of nuevas) {
    const r = await crearAtleta(supabase, coachId, {
      first_name: l.nombre,
      last_name: l.apellidos,
      email: l.email,
    });
    if (!r.ok) {
      // La fila suelta (niveles fallidos sin poder deshacer) existe de verdad:
      // se apunta para que «Deshacer» la encuentre.
      if (r.atletaSueltoId) {
        atletasIds.push(r.atletaSueltoId);
        await sellar({ atletas_creados: atletasIds });
      }
      return fallo(`Línea ${l.numero} (${l.nombre} ${l.apellidos}): ${r.error}`);
    }
    atletasIds.push(r.id);
    const grupoId = l.grupo === null ? null : (l.grupoId ?? grupoIdPorClave.get(claveDeGrupo(l.grupo)) ?? null);
    hecho.atletas.push({ id: r.id, nombre: r.nombre, linea: l.numero, grupo: grupoId ? l.grupo : null });
    if (grupoId) grupoDeCada.set(r.id, grupoId);
    const e = await sellar({ atletas_creados: atletasIds });
    if (e) return fallo(e);
  }

  // 7 · Cada uno a su grupo.
  const porGrupo = new Map<string, string[]>();
  for (const [atletaId, grupoId] of grupoDeCada) porGrupo.set(grupoId, [...(porGrupo.get(grupoId) ?? []), atletaId]);

  const pertenenciasAntes: PertenenciaCruda[] = [];
  const planesDeGrupo: Array<{ grupoId: string; planId: string }> = [];
  for (const [grupoId, ids] of porGrupo) {
    for (let i = 0; i < ids.length; i += TOPE_ATLETAS) {
      const m = await moverAtletas(supabase, ids.slice(i, i + TOPE_ATLETAS), grupoId);
      if (!m.ok) return fallo(`No he podido meter a los atletas en su grupo: ${m.error}`);
      pertenenciasAntes.push(...m.data.anteriores);
      if (m.data.planDelDestino && !planesDeGrupo.some((p) => p.grupoId === grupoId)) {
        planesDeGrupo.push({ grupoId, planId: m.data.planDelDestino });
      }
    }
  }
  if (pertenenciasAntes.length > 0) {
    const e = await sellar({ pertenencias_antes: pertenenciasAntes as unknown as Json });
    if (e) return fallo(e);
  }

  return { ...hecho, ok: true, importacionId, yaExistian, planesDeGrupo };
}
