/**
 * LA GUÍA DE UNA VERSIÓN, para enseñarla en la app (GUIA-CARRERA.md, D7): lee
 * con la sesión del entrenador (la RLS de siempre: un expediente ajeno no
 * existe) un expediente `tipo = 'guia'` y la versión pedida, y elige qué
 * estructura se pinta:
 *   · la versión abierta (borrador, en revisión, D-7): con las enmiendas
 *     vigentes encima (`revisionDe`), es decir, LO QUE SE APROBARÍA;
 *   · una aprobada o entregada: su `final`, lo que ve la persona.
 * Solo lo aprobado sale sin la marca de vista previa.
 *
 * `guiaParaLaApp` arma la guía con lo que la app tiene sin coste: las fotos
 * públicas de Wikimedia con su crédito (`fotos-de-la-guia.ts`), el lector de
 * horarios de OSM, el nombre del entrenador (el de su formulario público, la
 * 50/51; si no, el de su perfil), el enlace de SU formulario público si está encendido (`formulario-del-entrenador.ts`, la 49;
 * Nexo en `NEXT_PUBLIC_ATHLETE_APP_URL`) y el perfil de
 * desnivel y los mapas del recorrido del catálogo (`extra.altimetria` y
 * `mapa_base`, `mapa/mapa-base-queries.ts`; MAPA-RECORRIDO.md); sin el PNG de
 * «Alrededores», que pinta el script.
 *
 * Lo llama la ruta `app/(app)/competiciones/[id]/guia/route.ts`; el HTML lo
 * pinta el navegador con `guia-html.ts`. Solo servidor.
 */
import "server-only";

import { ATRIBUCION_OPEN_METEO } from "@/lib/meteo/open-meteo";
import { todayIso } from "@/lib/periodization/utils";

import type { ClienteDelCatalogo } from "./catalogo-queries";
import { fotosDeLaCarrera } from "./fotos-de-la-guia";
import { enlaceDelFormularioPublico, leerFormularioDelEntrenador, type ClienteConRpc } from "./formulario-del-entrenador";
import { guiaDeLaCarrera, marcaDelEntrenador, type EstructuraDeLaGuia, type GuiaDeCarrera } from "./guia-carrera";
import { abiertoEn } from "./horario-osm";
import { esEditable, versionAbierta, versionVigente } from "./motor/ciclo";
import { esVigente } from "./motor/enmiendas";
import { leerExpediente, leerVersion, type Enmienda, type VersionEntera } from "./motor/queries";
import { estructuraDe, revisionDe } from "./motor/servidor";
import type { MapaBaseDeLaCarrera } from "./mapa/base";
import { leerLoDelMapa } from "./mapa/mapa-base-queries";
import { altimetriaDe, type AltimetriaDeLaCarrera } from "./perfil/altimetria";

export interface GuiaParaVer {
  guia: GuiaDeCarrera;
  n: number;
  /** Aprobada o entregada: es lo que se reparte (sin marca de vista previa). */
  aprobada: boolean;
  /** La atribución que pide Open-Meteo, solo con previsión. */
  atribucionDelTiempo: string | null;
}

/** La atribución del tiempo que pide Open-Meteo, solo con previsión. */
export const atribucionDelTiempoDe = (g: GuiaDeCarrera): string | null => (g.tiempo.origen === "prevision" ? ATRIBUCION_OPEN_METEO : null);

/** La guía con lo que la app tiene sin coste (fotos públicas, horarios de OSM, el nombre del perfil, la altimetría del catálogo). */
export function guiaParaLaApp(
  estructura: EstructuraDeLaGuia,
  o: {
    hoy: string;
    /** Su perfil y, si lo tiene, el nombre con el que firma su formulario (`marcaDelEntrenador`). */
    perfil: { display_name: string | null; nombre_del_formulario?: string | null } | null;
    altimetria?: AltimetriaDeLaCarrera | null;
    mapaBase?: MapaBaseDeLaCarrera | null;
    /** El enlace del formulario público del entrenador (`enlaceDelFormularioPublico`); sin él, «Escríbeme…». */
    enlaceFormulario?: string | null;
  },
): GuiaDeCarrera {
  return guiaDeLaCarrera(estructura, {
    hoy: o.hoy,
    ruta: null,
    altimetria: o.altimetria ?? null,
    mapaBase: o.mapaBase ?? null,
    abiertoEn,
    fotos: fotosDeLaCarrera(estructura.entradas.carrera?.clave ?? ""),
    entrenador: marcaDelEntrenador(o.perfil, { nombre: null, whatsapp: null, correo: null, enlace_formulario: o.enlaceFormulario ?? null }),
  });
}

export type LecturaDeLaGuia = { ok: true; datos: GuiaParaVer } | { ok: false; estado: 404 | 409 | 500; error: string };

/** Qué estructura se enseña de una versión (puro): la de aprobar si está abierta; si no, su `final`. */
export function estructuraParaVer(version: VersionEntera, enmiendas: readonly Enmienda[], abierta: boolean): { estructura: EstructuraDeLaGuia; aprobada: boolean } | null {
  const final = version.final && typeof version.final === "object" ? estructuraDe(version.final as Pick<VersionEntera, "entradas" | "entradas_ia" | "cifras" | "secciones">) : null;
  const elegida = abierta
    ? { estructura: revisionDe(version, enmiendas).estructura, aprobada: false }
    : final
      ? { estructura: final, aprobada: version.estado === "aprobada" || version.estado === "entregada" }
      : { estructura: estructuraDe(version), aprobada: false };
  if (!elegida.estructura || !elegida.estructura.entradas.carrera) return null;
  if ((elegida.estructura.entradas.alcance ?? "personal") !== "generico") return null;
  return { estructura: elegida.estructura, aprobada: elegida.aprobada };
}

/** `pedida`: la versión `?v=n`; sin ella, la vigente (aprobada o entregada) y, si no hay, la abierta. */
export async function leerGuiaParaVer(cliente: ClienteDelCatalogo & ClienteConRpc, informeId: string, pedida: number | null): Promise<LecturaDeLaGuia> {
  const r = await leerExpediente(cliente, informeId);
  if (!r.ok) return { ok: false, estado: 500, error: "No se pudo leer la guía." };
  if (!r.datos || r.datos.expediente.tipo !== "guia") return { ok: false, estado: 404, error: "No hay ninguna guía con ese id." };
  const { expediente: e, versiones, enmiendas } = r.datos;
  const n = versiones.find((v) => v.n === pedida)?.n ?? versionVigente(versiones)?.n ?? versionAbierta(e, versiones)?.n ?? null;
  if (n === null) return { ok: false, estado: 409, error: "La guía aún no tiene ninguna versión." };
  const lv = await leerVersion(cliente, informeId, n);
  if (!lv.ok) return { ok: false, estado: 500, error: "No se pudo leer la versión." };
  if (!lv.datos) return { ok: false, estado: 404, error: "No hay esa versión." };
  const abierta = esEditable(lv.datos.estado) && e.version_borrador === n;
  const elegida = estructuraParaVer(lv.datos, enmiendas.filter(esVigente), abierta);
  if (!elegida) return { ok: false, estado: 409, error: "Esta versión aún no tiene contenido." };

  let perfil: { display_name: string | null } | null = null;
  if (e.coach_id) {
    const p = await cliente.from("profiles").select("display_name").eq("id", e.coach_id).maybeSingle();
    if (!p.error && p.data) perfil = { display_name: typeof p.data.display_name === "string" ? p.data.display_name : null };
  }
  const foto = elegida.estructura.entradas.carrera;
  const [delMapa, formulario] = await Promise.all([
    foto ? leerLoDelMapa(cliente, foto.clave, foto.edicion) : null,
    leerFormularioDelEntrenador(cliente, e.coach_id),
  ]);
  const guia = guiaParaLaApp(elegida.estructura, {
    hoy: todayIso(),
    perfil: { display_name: perfil?.display_name ?? null, nombre_del_formulario: formulario?.nombre ?? null },
    altimetria: altimetriaDe(delMapa?.extra),
    mapaBase: delMapa?.mapaBase ?? null,
    enlaceFormulario: enlaceDelFormularioPublico(process.env.NEXT_PUBLIC_ATHLETE_APP_URL, formulario, foto?.clave),
  });
  return { ok: true, datos: { guia, n, aprobada: elegida.aprobada, atribucionDelTiempo: atribucionDelTiempoDe(guia) } };
}
