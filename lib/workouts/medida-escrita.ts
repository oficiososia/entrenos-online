/**
 * medida-escrita.ts — LA DURACIÓN Y LA DISTANCIA que el entrenador ESCRIBE a
 * mano en los modales del entreno (el del hueco del grupo y el del atleta),
 * como en TrainingPeaks: «1:15:00», «1:15» o «75» (minutos); «8,74» km en
 * bici y carrera, metros en natación. Leer lo escrito y volver a escribirlo. PURO.
 *
 * Lo usan `components/grupos/plan-del-grupo/modal-del-hueco.tsx` y
 * `components/periodization/planificado-y-hecho.tsx`.
 */

/** `4500` → «1:15:00» (siempre con horas, como TrainingPeaks). PURA. */
export function relojLargo(s: number | null | undefined): string {
  if (s == null || !Number.isFinite(s) || s <= 0) return "";
  const t = Math.round(s);
  return `${Math.floor(t / 3600)}:${String(Math.floor((t % 3600) / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

/**
 * Lo que escribe en «Duración» a segundos: «1:15:00», «1:15» (h:mm), «75»
 * (minutos), «1h30». Vacío → null; lo que no se entiende → `false`. PURA.
 */
export function leerDuracion(texto: string): number | null | false {
  const t = texto.trim().replace(/[hH]/g, ":").replace(/[′'’]/g, "");
  if (!t) return null;
  if (/^\d+([.,]\d+)?$/.test(t)) {
    const min = Number(t.replace(",", "."));
    return min > 0 ? Math.round(min * 60) : false;
  }
  const partes = t.split(":").map((p) => p.trim());
  if (partes.length < 2 || partes.length > 3 || partes.some((p) => !/^\d+$/.test(p))) return false;
  const [h = 0, m = 0, s = 0] = partes.map(Number);
  if (m > 59 || s > 59) return false;
  const total = h * 3600 + m * 60 + s;
  return total > 0 ? total : false;
}

/** En qué se escribe la distancia: metros en natación, kilómetros en lo demás. PURA. */
export function unidadDeDistancia(disciplina: string | null | undefined): "m" | "km" {
  return disciplina === "natacion" ? "m" : "km";
}

/** `8740` → «8,74» (km) o «2000» (m). PURA. */
export function distanciaEnTexto(metros: number | null | undefined, disciplina: string | null | undefined): string {
  if (metros == null || !Number.isFinite(metros) || metros <= 0) return "";
  if (unidadDeDistancia(disciplina) === "m") return String(Math.round(metros));
  return (Math.round(metros / 10) / 100).toLocaleString("es-ES", { maximumFractionDigits: 2 });
}

/** Lo escrito en «Distancia» (en su unidad) a metros. Vacío → null; lo que no se entiende → `false`. PURA. */
export function leerDistancia(texto: string, disciplina: string | null | undefined): number | null | false {
  const enMetros = unidadDeDistancia(disciplina) === "m";
  const t = texto
    .trim()
    .replace(/\s*(km|m)$/i, "")
    .replace(/\./g, enMetros ? "" : ".")
    .replace(",", ".");
  if (!t) return null;
  if (!/^\d+(\.\d+)?$/.test(t)) return false;
  const v = Number(t);
  if (!(v > 0)) return false;
  return Math.round(enMetros ? v : v * 1000);
}
