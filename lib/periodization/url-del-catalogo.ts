/**
 * url-del-catalogo.ts — LA URL de `GET /api/library/workouts` y su lectura en
 * el servidor, UNA vez. Antes la construían por su cuenta tres componentes
 * (`buscador-de-biblioteca.tsx`, `workouts-side-panel.tsx`,
 * `add-assignment-sheet.tsx`) y los tres perdían el nivel al elegir «Todas»:
 * solo mandaban el de la disciplina elegida, así que «Catálogo a su nivel»
 * enseñaba entrenos de todos los niveles.
 *
 * El nivel viaja SIEMPRE por disciplina (`niveles=natacion:8,ciclismo:6`), sea
 * cual sea el chip; el servidor filtra cada disciplina por el suyo
 * (`fetchSuggestedWorkouts`). `level` (un número, con una disciplina) se sigue
 * leyendo para las llamadas antiguas.
 *
 * PURO (sirve igual en el navegador y en la ruta). Lo prueba
 * `url-del-catalogo.test.ts`.
 */

/** Lo que se le pide al catálogo. */
export interface PeticionAlCatalogo {
  /** Un código de disciplina o `"all"` (todas). */
  disciplina: string;
  /** Nivel del atleta por disciplina: filtra cada disciplina al suyo. */
  niveles: Readonly<Record<string, number>>;
  /** Texto libre (vacío = sin filtro). */
  q?: string;
  /** `Z1`…`Z8`, o `"all"`/vacío = sin filtro. */
  zona?: string | null;
  /** `objectives.code` (el «tipo» del selector del hueco); vacío = sin filtro. */
  objetivo?: string | null;
  /** Códigos de etiqueta: el bloque debe llevarlas TODAS. */
  etiquetas?: readonly string[];
  limite: number;
}

const RUTA = "/api/library/workouts";

/** `{natacion: 8, ciclismo: 6}` → `natacion:8,ciclismo:6` (orden estable). */
function nivelesEnTexto(niveles: Readonly<Record<string, number>>): string {
  return Object.entries(niveles)
    .filter(([, n]) => typeof n === "number" && Number.isFinite(n))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([d, n]) => `${d}:${n}`)
    .join(",");
}

/** La URL de la búsqueda en el catálogo. */
export function urlDelCatalogo(p: PeticionAlCatalogo): string {
  const params = new URLSearchParams({ limit: String(p.limite) });
  params.set("discipline", p.disciplina || "all");
  const niveles = nivelesEnTexto(p.niveles);
  if (niveles) params.set("niveles", niveles);
  const q = p.q?.trim() ?? "";
  if (q) params.set("q", q);
  if (p.zona && p.zona !== "all") params.set("zone", p.zona);
  if (p.objetivo) params.set("objective", p.objetivo);
  if (p.etiquetas && p.etiquetas.length > 0) params.set("tags", p.etiquetas.join(","));
  return `${RUTA}?${params.toString()}`;
}

/**
 * Los niveles por disciplina que trae la URL: `niveles=` y, de las llamadas
 * antiguas, `level` con una disciplina concreta.
 */
export function nivelesDeLaUrl(params: URLSearchParams): Record<string, number> {
  const out: Record<string, number> = {};
  for (const par of (params.get("niveles") ?? "").split(",")) {
    const [d, n] = par.split(":");
    const nivel = Number.parseInt(n ?? "", 10);
    if (d && Number.isFinite(nivel)) out[d.trim()] = nivel;
  }
  const disciplina = params.get("discipline") ?? "all";
  const level = Number.parseInt(params.get("level") ?? "", 10);
  if (disciplina !== "all" && Number.isFinite(level) && out[disciplina] == null) out[disciplina] = level;
  return out;
}
