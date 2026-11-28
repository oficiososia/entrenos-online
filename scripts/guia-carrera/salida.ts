/**
 * Dónde dejan sus ficheros los scripts de la guía de carrera: SIEMPRE fuera del
 * repo. Por defecto, la carpeta temporal del sistema (`<tmp>/guia-carrera`);
 * se cambia con `GUIA_CARRERA_SALIDA` o con `--salida=` / `--carpeta=`.
 */
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export function carpetaPorDefecto(): string {
  return process.env.GUIA_CARRERA_SALIDA ?? join(tmpdir(), "guia-carrera");
}

/** ¿Está dentro del repo? (no se escribe ahí: los PDF y las fotos no son código). */
export function dentroDelRepo(ruta: string, repo = process.cwd()): boolean {
  const a = resolve(ruta).toLowerCase();
  const b = resolve(repo).toLowerCase();
  return a === b || a.startsWith(b + "\\") || a.startsWith(`${b}/`);
}
