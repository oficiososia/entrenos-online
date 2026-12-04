/**
 * `--publicar` y `--despublicar` del script de la guía (`generar.ts`): EL
 * ENLACE PÚBLICO de la guía genérica (la 56). Sube la versión APROBADA, ya
 * pintada, al bucket público `guias` en rutas ESTABLES sin versión
 * (`<entrenador>/<carrera>/guia.html`, `movil.pdf`, `a4.pdf`), y Nexo la sirve
 * en `/preparar/guia/<entrenador>/<carrera>`. `<entrenador>` es la dirección del
 * formulario público del DUEÑO de la guía (`formularios_publicos.slug`) y
 * `<carrera>` la clave del catálogo: los mismos tramos que el formulario.
 *
 * Lo único que ESCRIBE el script, y solo en Storage (nunca en tablas), con la
 * clave de servicio: la 56 no deja escribir en el bucket a nadie más. La forma
 * de las rutas, las subidas y el HTML con «Descargar PDF» viven en
 * `lib/preparacion-carrera/guia-publica.ts` (probado); aquí, el destino, los
 * avisos y las URL que se imprimen.
 */
import { enlaceDelFormularioPublico, type FormularioDelEntrenador } from "@/lib/preparacion-carrera/formulario-del-entrenador";
import {
  carpetaDeLaGuia,
  htmlDeLaGuiaPublicada,
  enlaceDeLaGuiaPublica,
  nombreDelPdf,
  quitarLaGuia,
  rutaDeLaGuiaPublica,
  subirLaGuia,
  urlPublicaDeLaGuia,
  type ObjetosDeLaGuia,
} from "@/lib/preparacion-carrera/guia-publica";

import { clienteDeServicio } from "./leer";

export interface DestinoDeLaGuia {
  carpeta: string;
  /** El enlace para compartir (la página de Nexo); null sin `NEXT_PUBLIC_ATHLETE_APP_URL` https (entonces, la ruta). */
  pagina: string | null;
  ruta: string;
  /** Las URL públicas de los tres objetos en Storage. */
  html: string;
  movil: string;
  a4: string;
  /** Las de los PDF como adjuntos con nombre (las que enlaza «Descargar PDF»). */
  descargaMovil: string;
  descargaA4: string;
  /** El formulario público del entrenador para esta carrera (el del gancho «Hacer mi plan»); null si está apagado o falta la base de Nexo: sin gancho. */
  formulario: string | null;
}

/**
 * Dónde va la guía: la dirección del formulario del dueño y la clave de la
 * carrera. Lanza (con el porqué) si el dueño no tiene dirección o la clave no
 * tiene forma; un formulario APAGADO solo avisa: la guía es pública igual.
 */
export function destinoDeLaGuia(
  coachId: string | null,
  formulario: FormularioDelEntrenador | null,
  clave: string,
  env: Record<string, string | undefined> = process.env,
): DestinoDeLaGuia {
  if (!coachId) throw new Error("--publicar: la guía no tiene dueño (coach_id): no hay de quién es la dirección");
  if (!formulario) throw new Error(`--publicar: el dueño de la guía (${coachId}) no tiene dirección en formularios_publicos: créala antes (la dirección es el primer tramo del enlace)`);
  const carpeta = carpetaDeLaGuia(formulario.slug, clave);
  const ruta = rutaDeLaGuiaPublica(formulario.slug, clave);
  if (!carpeta || !ruta) throw new Error(`--publicar: «${formulario.slug}/${clave}» no tiene la forma de una dirección y una clave`);
  const supabase = env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabase) throw new Error("--publicar necesita NEXT_PUBLIC_SUPABASE_URL (con --env-file=.env.local)");
  const alFormulario = enlaceDelFormularioPublico(env.NEXT_PUBLIC_ATHLETE_APP_URL, formulario, clave);
  if (!formulario.encendido) console.log(`  · el formulario «${formulario.slug}» está APAGADO: la guía se publica igual, SIN el gancho «Hacer mi plan» (y su cierre sin el enlace al formulario)`);
  else if (!alFormulario) console.log("  · falta NEXT_PUBLIC_ATHLETE_APP_URL (https://): la guía se publica SIN el gancho «Hacer mi plan»");
  return {
    carpeta,
    ruta,
    pagina: enlaceDeLaGuiaPublica(env.NEXT_PUBLIC_ATHLETE_APP_URL, formulario.slug, clave),
    html: urlPublicaDeLaGuia(supabase, carpeta, "html"),
    movil: urlPublicaDeLaGuia(supabase, carpeta, "movil"),
    a4: urlPublicaDeLaGuia(supabase, carpeta, "a4"),
    descargaMovil: urlPublicaDeLaGuia(supabase, carpeta, "movil", nombreDelPdf(clave, "movil")),
    descargaA4: urlPublicaDeLaGuia(supabase, carpeta, "a4", nombreDelPdf(clave, "a4")),
    formulario: alFormulario,
  };
}

/**
 * El HTML de la vista web (móvil) con la barra «Descargar PDF» apuntando a los dos PDF del destino
 * y, si el formulario está encendido, el gancho «Hacer mi plan» firmado por el nombre que presenta la guía.
 */
export function htmlParaPublicar(htmlWeb: string, d: DestinoDeLaGuia, entrenador: string | null): string {
  return htmlDeLaGuiaPublicada(htmlWeb, { pdf: { movil: d.descargaMovil, a4: d.descargaA4 }, formulario: d.formulario, entrenador });
}

function imprimirUrls(d: DestinoDeLaGuia): void {
  console.log(`\nPublicada en el bucket «guias» (${d.carpeta}):`);
  console.log(`→ ${d.html}`);
  console.log(`→ ${d.movil}`);
  console.log(`→ ${d.a4}`);
  console.log(`\nEl enlace para compartir (Nexo): ${d.pagina ?? `${d.ruta} (falta NEXT_PUBLIC_ATHLETE_APP_URL https:// para el enlace entero)`}`);
}

/** Sube los tres objetos (upsert, caché de 60 s) e imprime las URL. */
export async function publicarLaGuia(d: DestinoDeLaGuia, o: ObjetosDeLaGuia): Promise<void> {
  await subirLaGuia(clienteDeServicio(), d.carpeta, o);
  imprimirUrls(d);
}

/** Quita los tres objetos y dice cuáles había. */
export async function despublicarLaGuia(d: DestinoDeLaGuia): Promise<void> {
  const quitados = await quitarLaGuia(clienteDeServicio(), d.carpeta);
  if (quitados.length === 0) console.log(`\nNo había nada publicado en «guias/${d.carpeta}».`);
  else console.log(`\nQuitados de «guias»:\n${quitados.map((q) => `→ ${q}`).join("\n")}\n\n${d.pagina ?? d.ruta} ya da 404 (tras la caché de 60 s).`);
}
