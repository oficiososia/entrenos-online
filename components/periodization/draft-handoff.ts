/**
 * Traspaso del borrador entre la superficie conversacional y el formulario
 * clásico ("Prefiero el formulario").
 *
 * Antes, ese enlace navegaba a `/periodization?form=1` y el entrenador PERDÍA
 * todo lo que ya había dicho: el diálogo clásico se abría en blanco. Ahora la
 * superficie conversacional deja el borrador en `sessionStorage` justo antes de
 * navegar y el launcher lo recoge para sembrar el diálogo.
 *
 * Por qué sessionStorage y no la URL: el borrador lleva nombre del atleta, su id
 * y fechas; no tiene por qué viajar en una query string (ni quedarse en el
 * historial del navegador), y además son ~15 campos + la estructura de
 * mesociclos. Es de un solo uso: `readDraftHandoff` consume y borra.
 *
 * Vive en `components/periodization/` porque es transporte de UI entre dos
 * componentes hermanos, no lógica de dominio.
 */

const HANDOFF_KEY = "periodization:new:draft-handoff";

/** Estructura de mesociclos tal y como la editan ambas superficies. */
export interface HandoffMeso {
  phase_code: string;
  start_date: string;
  end_date: string;
  notes: string;
}

/** Lo que viaja de la superficie conversacional al formulario clásico. */
export interface PeriodizationDraftHandoff {
  athlete_id: string;
  periodization_name: string;
  start_date: string;
  end_date: string;
  event_name: string;
  event_date: string;
  priority: string;
  sport: string;
  distance: string;
  notes: string;
  /**
   * Preferencias del plan — VIAJA APARTE de `notes`, no concatenada.
   *
   * El lienzo distingue "Preferencias del plan (guían a la IA)" de "Notas del
   * plan (la IA no las usa)" y cada una tiene su columna
   * (`periodizations.preferences_text`, migración 20260809125251). El traspaso
   * las fundía en `notes`, así que pasar por "Prefiero el formulario"
   * DESHACÍA esa separación: lo que el coach había escrito como preferencia
   * acababa en la columna que ningún prompt lee.
   *
   * Opcional en la práctica: un borrador viejo en sessionStorage sin este
   * campo se normaliza a "" (ver `parseDraftHandoff`).
   */
  preferences_text: string;
  methodology_id: string;
  mesos: HandoffMeso[];
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

function parseMesos(v: unknown): HandoffMeso[] {
  if (!Array.isArray(v)) return [];
  return v.filter(isRecord).map((m) => ({
    phase_code: str(m.phase_code),
    start_date: str(m.start_date),
    end_date: str(m.end_date),
    notes: str(m.notes),
  }));
}

/**
 * Normaliza un objeto desconocido (lo que había en sessionStorage) al contrato.
 * Puro y testeable: el saneo no depende del navegador.
 */
export function parseDraftHandoff(
  raw: unknown,
): PeriodizationDraftHandoff | null {
  if (!isRecord(raw)) return null;
  return {
    athlete_id: str(raw.athlete_id),
    periodization_name: str(raw.periodization_name),
    start_date: str(raw.start_date),
    end_date: str(raw.end_date),
    event_name: str(raw.event_name),
    event_date: str(raw.event_date),
    priority: str(raw.priority),
    sport: str(raw.sport),
    distance: str(raw.distance),
    notes: str(raw.notes),
    preferences_text: str(raw.preferences_text),
    methodology_id: str(raw.methodology_id),
    mesos: parseMesos(raw.mesos),
  };
}

/** Deja el borrador listo para que lo recoja el formulario clásico. */
export function writeDraftHandoff(draft: PeriodizationDraftHandoff): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(HANDOFF_KEY, JSON.stringify(draft));
  } catch {
    // sessionStorage lleno o bloqueado: el traspaso es best-effort, el
    // formulario se abrirá vacío pero la navegación no debe romperse.
  }
}

/** Lee y CONSUME el borrador traspasado. null si no hay nada (o está corrupto). */
export function readDraftHandoff(): PeriodizationDraftHandoff | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(HANDOFF_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(HANDOFF_KEY);
    return parseDraftHandoff(JSON.parse(raw));
  } catch {
    return null;
  }
}
