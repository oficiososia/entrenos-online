/**
 * LO QUE EL SCRIPT DE LA GUÍA PONE DE SU CASA, no de la estructura
 * (GUIA-CARRERA.md §6 bis): las fotos ya bajadas por `fotos.ts` (Wikimedia
 * Commons, con su crédito). Solo lee ficheros locales: ni base ni red. La letra
 * de Nexo y el CSS van con el pintor (`lib/preparacion-carrera/guia-recursos.ts`).
 *
 * La carrera, el entorno y el tiempo ya no se leen aquí (ni JSON local, ni
 * Nominatim, ni Overpass en vivo): vienen en la versión aprobada que hizo el
 * motor (`leer.ts`).
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { FotoDeLaGuia, FotosDeLaGuia } from "@/lib/preparacion-carrera/fotos-de-la-guia";

/* ── Las fotos (ya bajadas por fotos.ts) ─────────────────────────────────── */

export function leerFotos(carpeta: string, clave: string): { fotos: FotosDeLaGuia; aviso: string | null } {
  const dir = join(carpeta, clave);
  const indice = join(dir, "fotos.json");
  if (!existsSync(indice)) return { fotos: { portada: null, secciones: [] }, aviso: `sin fotos (npx tsx scripts/guia-carrera/fotos.ts --clave=${clave} --carpeta=${carpeta})` };
  const d = JSON.parse(readFileSync(indice, "utf8")) as { fotos: Array<{ archivo: string; titulo: string; autor: string; licencia: string; licencia_url: string | null; origen_url: string }> };
  const fotos: FotoDeLaGuia[] = d.fotos
    .filter((x) => existsSync(join(dir, x.archivo)))
    .map((x) => ({
      src: `data:image/jpeg;base64,${readFileSync(join(dir, x.archivo)).toString("base64")}`,
      autor: x.autor,
      licencia: x.licencia,
      licencia_url: x.licencia_url,
      origen_url: x.origen_url,
      titulo: x.titulo,
    }));
  return { fotos: { portada: fotos[0] ?? null, secciones: fotos.slice(1) }, aviso: null };
}
