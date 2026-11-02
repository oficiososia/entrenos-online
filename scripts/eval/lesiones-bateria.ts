/**
 * lesiones-bateria.ts — LA BATERÍA DE ADAPTACIÓN POR LESIÓN sobre una semana
 * real del grupo (Adarraga, 26-oct-2026: 4 nados, 4 bicis, 4 carreras con
 * series Z5-Z8 y la larga, 2 de fuerza). Pura: sin red, sin BD, sin LLM.
 *
 * Pasa la semana por `adaptarLasSesiones` (el mismo camino que «Aplicar» del
 * grupo, «Poner la semana» y «Duplicar») para CADA combinación que el modelo
 * permite:
 *   · las 16 zonas × tejido × etapa (la plantilla de `plantillaDeEtapas`, la
 *     que monta la app al dar de alta la lesión) × lado × gravedad;
 *   · las fases del bloque (la matriz cambia con la fase);
 *   · cada tipo de restricción suelto (sin:, tope_zona, tope_duracion,
 *     tope_bloque, sin_fuerza, sin_cuestas, solo_rodillo, evitar);
 *   · varias lesiones a la vez (tobillo + hombro…);
 *   · la vuelta con su escalera y la vuelta ya avanzada (semana 3).
 *
 * Escribe `scripts/eval/_bucle/lesiones/informe.md` (las comprobaciones
 * arriba; luego zona → etapa con «original → opción 1 / opción 2») y
 * `resumen.json` (los fallos por comprobación, para comparar antes/después).
 *
 *   npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/lesiones-bateria.ts
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  BODY_ZONES,
  INJURY_SEVERITIES,
  INJURY_SIDES,
  parseRestrictions,
  type AthleteInjuryRow,
  type BodyZone,
  type EngineConstraints,
  type InjurySeverity,
  type InjurySide,
} from "@/lib/athletes/injuries";
import { plantillaDeEtapas, TEJIDOS, type Etapa, type InjuryStageRow, type ObjetivoDeGestion, type Tejido } from "@/lib/athletes/lesiones/etapas";
import { DISC, NIVEL, indice } from "@/lib/athletes/lesiones/datos-de-prueba";
import { adaptarLasSesiones, type LineaPorLesion, type SesionParaAdaptar } from "@/lib/athletes/lesiones/por-lesion";
import { partirLibre } from "@/lib/periodization/disciplina-del-libre";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";
import { maxZone } from "@/lib/workouts/segmentar-sesion";
import { leerSesion } from "@/lib/workouts/sesion-leida";
import type { Step } from "@/lib/workouts/structure";
import { duracionDelTexto, esTextoParcial } from "@/lib/workouts/trasladar-sesion";

/* -------------------------------------------------------------------------- */
/* La semana real (Adarraga 26-oct → 1-nov)                                    */
/* -------------------------------------------------------------------------- */

const HOY = "2026-10-25";
const LUNES = "2026-10-26";
const dia = (n: number) => `2026-10-${String(25 + n).padStart(2, "0")}`.replace("2026-10-32", "2026-11-01");

const NADO_VIE = `Natación\n4x150/10" pa AL Z1 2x 8x75/10" 25Z1-25PN ESP-25Z1 8x25/10" PROG 1-4 -------- 2x 8x25/30" SUB OND 200z1 respc3/c5`;
const NADO_LUN = `Natación\n6x100/10" 75Z1-25DESC 8x100/10" AL N1BZO 8x50/10" PROG 1-3 (Z1-Z2)`;
const NADO_MIE = `Natación\n3x100/10" 75Z1-25DESC 6x100/10" AL N1BZO `;
const NADO_DOM = `Natación\n4x150/10" pa AL Z1 2x 4x75/10" 25Z1-25PN `;
const SERIES_MIE = `Carrera\n12' Z1\n4x30" Progresivos\n2x(3x100Z8 r=2')R=5'Z1\n2x2'Z6/2' suaves\n10' suaves`;
const PROG_VIE = `Carrera\n16'Z1 4x40" PROG 3x1'Z5/1'Z1/1'Z6/1'Z1/30"Z7/1'Z1 10'Z1`;
const FUERZA_PIERNA = `Fuerza · 4 x 6 (12) ~75% 1RM. R:2m\nTrabajo acumulado: Sentadillas Peso muerto Zancadas Gemelo Plancha`;
const FUERZA_TRONCO = `Fuerza · 3 x 8 (20) ~65% 1RM. R:1m30\nTrabajo acumulado: Cargada Press de banca Sentadillas Press de Hombro Dorsal remo`;

const SEMANA: SesionParaAdaptar[] = [
  s("L-carrera", 1, "carrera", "Carrera\n40'Z1", 2400),
  s("L-bici", 1, "ciclismo", "Ciclismo\n20'Z1 3x10'Z3/3'Z1 10'Z1", 3540),
  s("L-nado", 1, "natacion", NADO_LUN, 2682),
  s("L-fuerza", 1, "gimnasio", FUERZA_PIERNA, 2700),
  s("M-bici", 2, "ciclismo", "Ciclismo\n100'Z1", 6000),
  s("X-carrera", 3, "carrera", SERIES_MIE, 3690),
  s("X-nado", 3, "natacion", NADO_MIE, 1200),
  s("J-bici", 4, "ciclismo", `Ciclismo\n2x(6x10" ALL OUT)`, 5160),
  s("J-fuerza", 4, "gimnasio", FUERZA_TRONCO, 2700),
  s("V-carrera", 5, "carrera", PROG_VIE, 3000),
  s("V-nado", 5, "natacion", NADO_VIE, 2842),
  s("S-bici", 6, "ciclismo", "Ciclismo\n170'Z1", 10200),
  s("D-carrera", 7, "carrera", "Carrera\n65'Z1", 3900),
  s("D-nado", 7, "natacion", NADO_DOM, 1500),
];

function s(clave: string, n: number, disciplina: string, titulo: string, duracionS: number): SesionParaAdaptar {
  return { clave, fecha: dia(n), disciplina, zona: null, tipo: null, duracionS, workoutId: null, titulo, peldano: null };
}

/* -------------------------------------------------------------------------- */
/* Las lesiones                                                                */
/* -------------------------------------------------------------------------- */

interface Etiqueta {
  grupo: string;
  zona: string;
  etapa: string;
  variante: string;
}

interface Combo {
  id: string;
  etiqueta: Etiqueta;
  lesiones: AthleteInjuryRow[];
  fase: string | null;
  /** Combos que deben dar EXACTAMENTE lo mismo (solo cambia el lado o la gravedad). */
  equivalencia?: string;
}

let nId = 0;
function lesion(p: {
  zona: BodyZone;
  lado?: InjurySide | null;
  gravedad?: InjurySeverity | null;
  tejido?: Tejido | null;
  etapa: Etapa;
  restricciones: string[];
  inicio?: string;
  objetivo?: ObjetivoDeGestion | null;
  vueltaFamily?: string | null;
}): AthleteInjuryRow {
  const id = `inj-${++nId}`;
  const st: InjuryStageRow = {
    id: `${id}-e`,
    injury_id: id,
    orden: 1,
    etapa: p.etapa,
    inicio_previsto: p.inicio ?? LUNES,
    inicio_real: p.inicio ?? LUNES,
    fin_previsto: null,
    fin_real: null,
    restrictions: p.restricciones,
    solo_aviso: [],
    politica: {},
    vuelta_family_id: p.vueltaFamily ?? null,
    vuelta_peldano_inicial: null,
    vuelta_ritmo: null,
    umbral_dolor: null,
    criterio_paso: null,
  };
  return {
    id,
    athlete_id: "atleta",
    body_zone: p.zona,
    side: p.lado === undefined ? "der" : p.lado,
    status: p.etapa === "alta" ? "historica" : p.etapa === "vuelta" ? "recuperandose" : "activa",
    severity: p.gravedad === undefined ? "moderada" : p.gravedad,
    title: null,
    notes: null,
    started_on: "2026-10-01",
    resolved_on: p.etapa === "alta" ? LUNES : null,
    source: "coach",
    created_at: "",
    updated_at: "",
    tejido: p.tejido ?? null,
    objetivo_gestion: p.objetivo === undefined ? "mantener_forma" : p.objetivo,
    etapa_actual_id: st.id,
    etapas: [st],
  };
}

const FASES = ["base", "especifico", "pico", "descarga", "transicion"] as const;
const RODILLO = [false, true] as const;

function combos(): Combo[] {
  const out: Combo[] = [];
  // 1 · Zona × tejido × etapa de su plantilla × lado × gravedad (fase base).
  for (const zona of BODY_ZONES) {
    for (const tejido of TEJIDOS) {
      for (const rodillo of zona === "clavicula" ? RODILLO : [false]) {
        const plantilla = plantillaDeEtapas(tejido, zona, { rodillo });
        for (const et of plantilla) {
          const etapaTxt = `${tejido} · ${et.etapa}${zona === "clavicula" ? (rodillo ? " · con rodillo" : " · sin rodillo") : ""}`;
          const eq = `${zona}|${etapaTxt}`;
          for (const lado of INJURY_SIDES) {
            for (const gravedad of INJURY_SEVERITIES) {
              out.push({
                id: `${zona}/${etapaTxt}/${lado}/${gravedad}`,
                etiqueta: { grupo: "zona", zona, etapa: etapaTxt, variante: `${lado} · ${gravedad}` },
                lesiones: [lesion({ zona, lado, gravedad, tejido, etapa: et.etapa, restricciones: et.restrictions })],
                fase: "base",
                equivalencia: eq,
              });
            }
          }
          // Las fases del bloque (lado derecho, moderada).
          for (const fase of FASES) {
            if (fase === "base") continue;
            out.push({
              id: `${zona}/${etapaTxt}/fase ${fase}`,
              etiqueta: { grupo: "zona-fase", zona, etapa: etapaTxt, variante: `fase ${fase}` },
              lesiones: [lesion({ zona, tejido, etapa: et.etapa, restricciones: et.restrictions })],
              fase,
            });
          }
          // La vuelta ya avanzada (semana 3) y la vuelta con su escalera.
          if (et.etapa === "vuelta") {
            out.push({
              id: `${zona}/${etapaTxt}/semana 3`,
              etiqueta: { grupo: "zona-vuelta", zona, etapa: etapaTxt, variante: "vuelta en su semana 3" },
              lesiones: [lesion({ zona, tejido, etapa: "vuelta", restricciones: et.restrictions, inicio: "2026-10-12" })],
              fase: "base",
            });
            out.push({
              id: `${zona}/${etapaTxt}/escalera`,
              etiqueta: { grupo: "zona-vuelta", zona, etapa: etapaTxt, variante: "vuelta con escalera de carrera" },
              lesiones: [lesion({ zona, tejido, etapa: "vuelta", restricciones: et.restrictions, vueltaFamily: "fam-3-1" })],
              fase: "base",
            });
          }
        }
      }
    }
  }
  // 2 · Cada restricción suelta (zona «otra», sin tejido: la carga no añade nada), en cada fase.
  const sueltas: string[] = ["sin_fuerza", "sin_cuestas", "solo_rodillo", "evitar:saltos"];
  for (const d of ["natacion", "ciclismo", "carrera"]) {
    sueltas.push(`sin:${d}`);
    for (const z of ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7"]) sueltas.push(`tope_zona:${d}:${z}`);
    for (const m of [30, 60, 90]) sueltas.push(`tope_duracion:${d}:${m}`);
    sueltas.push(`tope_bloque:${d}:8`);
  }
  for (const code of sueltas) {
    for (const etapa of ["aguda", "controlada", "vuelta"] as const) {
      for (const fase of FASES) {
        out.push({
          id: `restriccion/${code}/${etapa}/${fase}`,
          etiqueta: { grupo: "restriccion", zona: code, etapa, variante: `fase ${fase}` },
          lesiones: [lesion({ zona: "otra", etapa, restricciones: [code] })],
          fase,
        });
      }
    }
  }
  // 3 · Varias lesiones a la vez.
  const multi: Array<[string, AthleteInjuryRow[]]> = [
    ["tobillo hueso aguda + hombro tendón controlada", [lesion({ zona: "tobillo", tejido: "hueso", etapa: "aguda", restricciones: ["sin:carrera"] }), lesion({ zona: "hombro", tejido: "tendon", etapa: "controlada", restricciones: ["tope_zona:natacion:Z2"] })]],
    ["tobillo aguda + hombro aguda (sin nado)", [lesion({ zona: "tobillo", etapa: "aguda", restricciones: ["sin:carrera"] }), lesion({ zona: "hombro", tejido: "hueso", etapa: "aguda", restricciones: ["sin:natacion"] })]],
    ["rodilla tope Z2 + clavícula sin bici", [lesion({ zona: "rodilla", tejido: "tendon", etapa: "controlada", restricciones: ["tope_zona:carrera:Z2"] }), lesion({ zona: "clavicula", tejido: "hueso", etapa: "aguda", restricciones: ["sin:natacion", "sin:ciclismo"] })]],
    ["gemelo vuelta + clavícula con rodillo", [lesion({ zona: "gemelo_soleo", etapa: "vuelta", restricciones: [] }), lesion({ zona: "clavicula", tejido: "hueso", etapa: "controlada", restricciones: ["sin:natacion", "solo_rodillo"] })]],
    ["sin carrera + sin bici (sólo agua)", [lesion({ zona: "cadera", tejido: "hueso", etapa: "aguda", restricciones: ["sin:carrera", "sin:ciclismo"] })]],
    ["sin carrera + bici tope Z2", [lesion({ zona: "pie_fascia", tejido: "hueso", etapa: "aguda", restricciones: ["sin:carrera"] }), lesion({ zona: "espalda_lumbar", etapa: "controlada", restricciones: ["tope_zona:ciclismo:Z2"] })]],
    ["sin carrera + bici 60′ como máximo", [lesion({ zona: "tobillo", etapa: "aguda", restricciones: ["sin:carrera"] }), lesion({ zona: "espalda_lumbar", etapa: "controlada", restricciones: ["tope_duracion:ciclismo:60"] })]],
    ["dos topes de carrera (Z3 y Z2): gana Z2", [lesion({ zona: "rodilla", etapa: "controlada", restricciones: ["tope_zona:carrera:Z3"] }), lesion({ zona: "isquios", etapa: "controlada", restricciones: ["tope_zona:carrera:Z2"] })]],
    ["las tres sin (nada de resistencia)", [lesion({ zona: "otra", etapa: "aguda", restricciones: ["sin:carrera", "sin:ciclismo", "sin:natacion", "sin_fuerza"] })]],
    ["tobillo vuelta + rodilla tope Z1 + sin fuerza", [lesion({ zona: "tobillo", etapa: "vuelta", restricciones: [] }), lesion({ zona: "rodilla", etapa: "controlada", restricciones: ["tope_zona:carrera:Z1", "sin_fuerza"] })]],
  ];
  for (const [nombre, ls] of multi) {
    for (const fase of FASES) {
      out.push({ id: `multi/${nombre}/${fase}`, etiqueta: { grupo: "multi", zona: nombre, etapa: "—", variante: `fase ${fase}` }, lesiones: ls, fase });
    }
  }
  // 4 · Sin plan de gestión y los cuatro objetivos (tobillo hueso aguda).
  for (const objetivo of [null, "proteger", "llegar_a_carrera", "aprovechar"] as const) {
    out.push({
      id: `objetivo/${objetivo ?? "sin plan"}`,
      etiqueta: { grupo: "objetivo", zona: "tobillo hueso aguda", etapa: "aguda", variante: `objetivo ${objetivo ?? "sin plan"}` },
      lesiones: [lesion({ zona: "tobillo", tejido: "hueso", etapa: "aguda", restricciones: ["sin:carrera"], objetivo })],
      fase: "base",
    });
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* Medir un texto                                                              */
/* -------------------------------------------------------------------------- */

const cuerpoDe = (t: string) => partirLibre(t).cuerpo.trim();

function pasos(texto: string, d: DisciplineCode) {
  const p = parseWorkoutDescription(cuerpoDe(texto), d);
  return p.structure ? p : null;
}

/** El tramo continuo más largo (s) de trabajo (no descanso). */
function tramoMasLargo(texto: string, d: DisciplineCode): number | null {
  const p = pasos(texto, d);
  if (!p) return null;
  let max = 0;
  const visitar = (st: readonly Step[]) => {
    for (const x of st) {
      if (x.type === "repeat") visitar(x.children ?? []);
      else if (x.type !== "rest" && x.duration_s !== undefined) max = Math.max(max, x.duration_s);
    }
  };
  visitar(p.structure!.steps);
  return max;
}

const MAXIMO = /al\s*100\s*%|all\s*out|a\s*muerte|sprint/i;
const CUESTAS = /cuesta|subida|desnivel|repecho/i;
const VOCABULARIO_DE_NADO = /\b(pa|palas?|br|pull|tubo|PN|PS|ESP|BZ|N1BZO|SUB\s*OND|DESC|respc\d)\b/i;
const MATERIAL_QUE_CARGA_EL_HOMBRO = /\b(pa|palas?|br|pull|tubo)\b/i;
// Su decisión del 2-nov: sin material siempre con hombro y clavícula; codo y muñeca solo si la etapa lo dice.
const ZONAS_DE_HOMBRO = new Set(["hombro", "clavicula"]);
const EJERCICIO_POR_ZONA: Array<[RegExp, string[]]> = [
  [/sentadilla/i, ["rodilla", "cuadriceps", "cadera", "espalda_lumbar", "tobillo"]],
  [/peso muerto/i, ["isquios", "espalda_lumbar", "cadera"]],
  [/zancada/i, ["rodilla", "cuadriceps", "aductor", "cadera", "tobillo"]],
  [/elevaci[oó]n de talones|gemelo/i, ["gemelo_soleo", "tobillo", "pie_fascia"]],
  [/plancha/i, ["hombro", "codo", "muneca", "costillas"]],
  [/press (de )?banca/i, ["hombro", "clavicula", "codo", "muneca", "costillas"]],
  [/dominadas|dorsal/i, ["hombro", "codo", "muneca", "clavicula"]],
  [/remo/i, ["hombro", "codo", "espalda_lumbar"]],
  [/press (militar|de hombro)/i, ["hombro", "clavicula", "codo", "muneca", "cuello"]],
];

/* -------------------------------------------------------------------------- */
/* Comprobaciones                                                              */
/* -------------------------------------------------------------------------- */

type Clase = "BUG" | "DOCTRINA" | "LECTOR";
interface Comprobacion {
  id: string;
  clase: Clase;
  titulo: string;
}
const CHECKS: Comprobacion[] = [
  { id: "excepcion", clase: "BUG", titulo: "Excepción lanzada" },
  { id: "disciplina_prohibida", clase: "BUG", titulo: "Una disciplina prohibida sigue en la salida" },
  { id: "sobre_tope_zona", clase: "BUG", titulo: "Zona por encima de su tope_zona en la salida" },
  { id: "sobre_tope_duracion", clase: "BUG", titulo: "Duración por encima de su tope_duracion" },
  { id: "maximo_con_tope", clase: "BUG", titulo: "Esfuerzo máximo sin zona escrita (ALL OUT, al 100 %) pasa un tope de zona" },
  { id: "texto_vacio", clase: "BUG", titulo: "Texto vacío" },
  { id: "migajas", clase: "BUG", titulo: "Migajas: lo que queda dura < 10′ o < 25 % de una sesión de ≥ 30′" },
  { id: "estructura_perdida", clase: "BUG", titulo: "Trasladar perdió la estructura (otras zonas o líneas)" },
  { id: "pieza_aplastada", clase: "BUG", titulo: "Trasladar aplastó una pieza al tope (`3x20\"Z2`) en vez de quitarla" },
  { id: "factor_de_celda_ignorado", clase: "BUG", titulo: "Trasladar ignoró el factor de tiempo de su celda (bici suave → carrera ×0,5; larga → bici ×1,3)" },
  { id: "series_en_celda_suave", clase: "BUG", titulo: "Su celda pide suave (descarga, transición, proteger) y el traslado lleva series (≥ Z3)" },
  { id: "pico_fuera_de_tiempo", clase: "BUG", titulo: "Series de carrera trasladadas a bici en pico: pasan de ×0,5 × (lo suave ×2 + la calidad ×1) con su holgura" },
  { id: "suave_sin_juntar", clase: "BUG", titulo: "Trozos suaves seguidos de la misma zona sin juntar («20'Z1 39'Z1»)" },
  { id: "c1_carrera_sobre_factor", clase: "BUG", titulo: "C1 · bici → carrera por encima de ×0,5 (con su holgura)" },
  { id: "c1_esprint_maximo_a_pie", clase: "BUG", titulo: "C1 · un esprint máximo de bici se corre al máximo" },
  { id: "c2_suave_sin_doblar", clase: "BUG", titulo: "C2 · la larga de carrera a bici sin el ×2 de lo suave" },
  { id: "c3_trozo_acortado_con_reps", clase: "BUG", titulo: "C3 · al recortar se acortó el trozo de calidad con repeticiones aún por quitar" },
  { id: "metros_en_bici", clase: "BUG", titulo: "Metros sin pasar a tiempo en la bici" },
  { id: "vocabulario_de_nado_fuera", clase: "BUG", titulo: "Vocabulario de nado (pa, PN, SUB OND…) en una sesión de bici o carrera" },
  { id: "texto_y_duracion", clase: "BUG", titulo: "El texto y la duración no cuadran (>15 %)" },
  { id: "texto_sin_escalar", clase: "LECTOR", titulo: "La carga baja el tiempo pero su texto no se puede bajar (se queda el texto entero)" },
  { id: "rodillo_ignorado", clase: "BUG", titulo: "La etapa dice «solo rodillo» (la bici se mantiene) y la bici sale prohibida" },
  { id: "inconsistente", clase: "BUG", titulo: "Mismas restricciones, distinta salida (solo cambia lado/gravedad)" },
  { id: "sin_propuesta_por_lector", clase: "LECTOR", titulo: "Sin propuesta porque el lector no mide todo el texto (no se traslada)" },
  { id: "tope_bloque_ignorado", clase: "DOCTRINA", titulo: "tope_bloque: un tramo continuo pasa del tope (el motor no lo impone)" },
  { id: "cuestas_con_sin_cuestas", clase: "DOCTRINA", titulo: "sin_cuestas: hay cuestas en la salida (solo aviso)" },
  { id: "hombro_con_material", clase: "DOCTRINA", titulo: "Lesión de tren superior y el nado sigue con palas/pull/tubo" },
  { id: "fuerza_carga_la_zona", clase: "DOCTRINA", titulo: "La fuerza se queda y carga la zona lesionada" },
  { id: "impacto_sin_restriccion", clase: "DOCTRINA", titulo: "Pierna lesionada (aguda/controlada) y la carrera Z7-Z8 sigue: su etapa no restringe nada" },
];

interface Fallo {
  check: string;
  combo: string;
  sesion: string;
  detalle: string;
}

interface Salida {
  clave: string;
  accion: string;
  porque: string;
  opciones: Array<{ id: string; texto: string; disciplina?: string; zona?: string | null; duracionS?: number | null; titulo?: string | null }>;
  noCaben: Array<{ id: string; porque: string }>;
}

function salidaDe(l: LineaPorLesion | undefined, clave: string): Salida {
  if (!l) return { clave, accion: "mantener", porque: "", opciones: [], noCaben: [] };
  const a = l.ajuste;
  const opciones: Salida["opciones"] = [];
  if ("por" in a) opciones.push({ id: "propuesta", texto: a.accion, disciplina: a.por.disciplina, zona: a.por.zona, duracionS: a.por.duracionS, titulo: a.por.titulo });
  for (const x of a.alternativas) {
    if (x.accion === "quitar") opciones.push({ id: x.id, texto: x.texto });
    else opciones.push({ id: x.id, texto: x.texto, disciplina: x.por.disciplina, zona: x.por.zona, duracionS: x.por.duracionS, titulo: x.por.titulo });
  }
  const noCaben = a.accion === "elegir" || a.accion === "sin_propuesta" ? (a.noCaben ?? []).map((x) => ({ id: x.id, porque: x.porque })) : [];
  return { clave, accion: a.accion, porque: a.porque, opciones, noCaben };
}

function comprobar(combo: Combo, salidas: Salida[], c: EngineConstraints, fallos: Fallo[]) {
  const f = (check: string, sesion: string, detalle: string) => fallos.push({ check, combo: combo.id, sesion, detalle });
  const etapas = new Set(combo.lesiones.map((l) => l.etapas[0]!.etapa));
  const rodillo = combo.lesiones.some((l) => l.etapas[0]!.restrictions.includes("solo_rodillo"));
  const sinBiciEscrito = combo.lesiones.some((l) => l.etapas[0]!.restrictions.includes("sin:ciclismo"));
  if (rodillo && !sinBiciEscrito && c.excludedDisciplines.has("ciclismo")) f("rodillo_ignorado", "—", "sin:ciclismo puesto por la carga");
  const zonas = new Set(combo.lesiones.filter((l) => l.etapas[0]!.etapa !== "alta").map((l) => l.body_zone));
  // La fuerza se quita en aguda y controlada (su decisión del 2-nov); en la vuelta se hace.
  const zonasDeFuerza = new Set(combo.lesiones.filter((l) => ["aguda", "controlada"].includes(l.etapas[0]!.etapa)).map((l) => l.body_zone));
  for (const o of salidas) {
    const orig = SEMANA.find((x) => x.clave === o.clave)!;
    // Lo que sale: la sesión tal cual (mantener) o cada opción con contenido.
    const resultados: Array<{ etiqueta: string; nota?: string; disciplina: string; titulo: string | null; zona: string | null; duracionS: number | null; mismo: boolean }> =
      o.accion === "mantener"
        ? [{ etiqueta: "mantener", disciplina: orig.disciplina, titulo: orig.titulo, zona: null, duracionS: orig.duracionS, mismo: true }]
        : o.opciones
            .filter((x) => x.disciplina)
            .map((x) => ({ etiqueta: x.id, nota: x.texto, disciplina: x.disciplina!, titulo: x.titulo ?? null, zona: x.zona ?? null, duracionS: x.duracionS ?? null, mismo: false }));
    for (const r of resultados) {
      const d = r.disciplina as DisciplineCode;
      const ses = `${o.clave} [${r.etiqueta}]`;
      if (r.disciplina === "gimnasio") {
        if (c.noStrength) f("disciplina_prohibida", ses, "fuerza con sin_fuerza");
        for (const [re, zs] of EJERCICIO_POR_ZONA) {
          const z = zs.find((x) => zonasDeFuerza.has(x as BodyZone));
          if (z && re.test(r.titulo ?? "")) {
            f("fuerza_carga_la_zona", ses, `${re.source} con ${z}`);
            break;
          }
        }
        continue;
      }
      if (c.excludedDisciplines.has(d)) f("disciplina_prohibida", ses, `${r.disciplina} excluida`);
      const tope = c.zoneCapByDiscipline.get(d);
      const zTexto = r.titulo ? maxZone(cuerpoDe(r.titulo)) : null;
      const zSal = Math.max(zTexto ?? 0, r.zona ? Number(r.zona.slice(1)) : 0);
      if (tope && zSal > Number(tope.slice(1))) f("sobre_tope_zona", ses, `Z${zSal} > ${tope}`);
      if (tope && r.titulo && MAXIMO.test(cuerpoDe(r.titulo))) f("maximo_con_tope", ses, `«${cuerpoDe(r.titulo).replace(/\n/g, " ")}» con tope ${tope}`);
      const dur = r.titulo && ["natacion", "ciclismo", "carrera"].includes(d) ? duracionDelTexto(r.titulo, d) : null;
      const topeS = c.durationCapS.get(d);
      const durMax = r.mismo ? (orig.duracionS ?? 0) : (r.duracionS ?? dur ?? 0);
      if (topeS != null && durMax > topeS) f("sobre_tope_duracion", ses, `${Math.round(durMax / 60)}′ > ${topeS / 60}′`);
      const topeB = c.continuousBoutCapS.get(d);
      if (topeB != null && r.titulo) {
        const t = tramoMasLargo(r.titulo, d);
        if (t != null && t > topeB) f("tope_bloque_ignorado", ses, `tramo de ${Math.round(t / 60)}′ > ${topeB / 60}′`);
      }
      if (combo.lesiones.some((l) => l.etapas[0]!.restrictions.includes("sin_cuestas")) && r.titulo && CUESTAS.test(r.titulo)) f("cuestas_con_sin_cuestas", ses, "cuestas");
      if (d === "natacion" && [...zonas].some((z) => ZONAS_DE_HOMBRO.has(z)) && MATERIAL_QUE_CARGA_EL_HOMBRO.test(cuerpoDe(r.titulo ?? ""))) {
        f("hombro_con_material", ses, (cuerpoDe(r.titulo ?? "").match(MATERIAL_QUE_CARGA_EL_HOMBRO) ?? [""])[0]);
      }
      if (r.mismo) {
        // Lo que se queda igual: pierna e impacto sin restricción.
        const piernaAguda = combo.lesiones.some(
          (l) => ["rodilla", "tobillo", "pie_fascia", "gemelo_soleo", "isquios", "cuadriceps", "aductor", "cadera"].includes(l.body_zone) && ["aguda", "controlada"].includes(l.etapas[0]!.etapa),
        );
        if (d === "carrera" && piernaAguda && (zTexto ?? 0) >= 7) f("impacto_sin_restriccion", ses, `Z${zTexto}`);
        continue;
      }
      // Lo que cambia.
      if (r.titulo != null && cuerpoDe(r.titulo) === "") f("texto_vacio", ses, "");
      if (r.titulo && orig.titulo) {
        const durOrig = orig.duracionS ?? 0;
        const durNueva = r.duracionS ?? dur ?? 0;
        const alTope = topeS != null && durNueva >= topeS * 0.95;
        if (!alTope && durOrig >= 1800 && (durNueva < 600 || durNueva < durOrig * 0.25)) f("migajas", ses, `${Math.round(durOrig / 60)}′ → ${Math.round(durNueva / 60)}′: «${cuerpoDe(r.titulo).replace(/\n/g, " ⏎ ")}»`);
        const origCuadra = !esTextoParcial(duracionDelTexto(orig.titulo, orig.disciplina as DisciplineCode), orig.duracionS);
        if (origCuadra && dur != null && r.duracionS != null && Math.abs(dur - r.duracionS) > 0.15 * Math.max(dur, r.duracionS)) {
          f(Math.abs(dur - (duracionDelTexto(orig.titulo, d) ?? 0)) <= 0.05 * dur ? "texto_sin_escalar" : "texto_y_duracion", ses, `el texto dura ${Math.round(dur / 60)}′ y la sesión ${Math.round(r.duracionS / 60)}′`);
        }
        if (d !== "natacion" && VOCABULARIO_DE_NADO.test(cuerpoDe(r.titulo))) f("vocabulario_de_nado_fuera", ses, `«${cuerpoDe(r.titulo).replace(/\n/g, " ")}»`);
        if (d === "ciclismo") {
          const p = pasos(r.titulo, "ciclismo");
          if (p && summarizeWorkload(p.structure!).total_distance_m > 0) f("metros_en_bici", ses, cuerpoDe(r.titulo));
        }
        if (r.etiqueta === "recortar" || r.etiqueta === "propuesta") {
          const TROZO = /(\d+)x(\d+(?:['’"]\d*)?)\s?Z([3-8])/g;
          const trozos = (t: string) => [...cuerpoDe(t).matchAll(TROZO)].map((m) => ({ reps: Number(m[1]), clave: `${m[2]}Z${m[3]}` }));
          const deAntes = new Set(trozos(orig.titulo).map((x) => x.clave));
          const nuevo = trozos(r.titulo).find((x) => x.reps > 1 && !deAntes.has(x.clave));
          if (d === orig.disciplina && nuevo) f("c3_trozo_acortado_con_reps", ses, `«${cuerpoDe(r.titulo).replace(/\n/g, " ⏎ ")}»`);
        }
        if (r.etiqueta === "trasladar") {
          const lin = (t: string) => cuerpoDe(t).split("\n").length;
          // Quitar lo que pasa del tope, completar en suave o llevarla a su tiempo cambian las líneas a propósito (lo dice su nota).
          const ajustada = /sin lo que pasa|suave|×|como máximo|al \d+ %/.test(r.nota ?? "");
          if (!ajustada && lin(r.titulo) !== lin(orig.titulo)) f("estructura_perdida", ses, "otras líneas");
          const APLASTADA = /\d+x\d+["'’]\s?Z[12]\b/;
          if (APLASTADA.test(cuerpoDe(r.titulo)) && !APLASTADA.test(cuerpoDe(orig.titulo))) f("pieza_aplastada", ses, `«${cuerpoDe(r.titulo).replace(/\n/g, " ⏎ ")}»`);
          const zOrig = maxZone(cuerpoDe(orig.titulo)) ?? 0;
          const sinTopesDelDestino = !c.durationCapS.has(d) && !c.volumeFactorByDiscipline.has(d);
          if (orig.disciplina === "ciclismo" && d === "carrera" && zOrig <= 2 && !MAXIMO.test(orig.titulo) && (r.duracionS ?? 0) > 0.6 * (orig.duracionS ?? 0)) f("factor_de_celda_ignorado", ses, `bici suave ${min(orig.duracionS)} → carrera ${min(r.duracionS)}`);
          if (o.clave === "D-carrera" && d === "ciclismo" && sinTopesDelDestino && ["base", "especifico"].includes(combo.fase ?? "base") && (r.duracionS ?? 0) < 1.2 * (orig.duracionS ?? 0)) f("factor_de_celda_ignorado", ses, `larga ${min(orig.duracionS)} → bici ${min(r.duracionS)}`);
          if (combo.fase === "pico" && orig.disciplina === "carrera" && d === "ciclismo" && (maxZone(cuerpoDe(orig.titulo)) ?? 0) >= 3 && sinTopesDelDestino) {
            // Investigación del 2-nov (C2) por la fase de su celda (×0,5): lo suave ×2, la calidad ×1.
            const leida = leerSesion(cuerpoDe(orig.titulo), "carrera");
            const suave = leida ? leida.piezas.filter((x) => x.trabajo && x.unidad === "s" && x.multiplicador === 1 && (Number(x.zona?.slice(1)) || 0) <= 2).reduce((t, x) => t + x.valor, 0) : 0;
            const total = duracionDelTexto(orig.titulo, "carrera") ?? orig.duracionS ?? 0;
            const objetivo = 0.5 * (2 * suave + (total - suave));
            if ((r.duracionS ?? 0) > objetivo * 1.1 + 60) f("pico_fuera_de_tiempo", ses, `${min(orig.duracionS)} → ${min(r.duracionS)} (objetivo ${min(objetivo)})`);
          }
          const JUNTABLES = /(^|\s)\d+['’] ?(Z[12])\s+\d+['’] ?\2(?=\s|$)/;
          if (JUNTABLES.test(cuerpoDe(r.titulo)) && !JUNTABLES.test(cuerpoDe(orig.titulo))) f("suave_sin_juntar", ses, `«${cuerpoDe(r.titulo).replace(/\n/g, " ⏎ ")}»`);
          const baseDeLaBici = esTextoParcial(duracionDelTexto(orig.titulo, "ciclismo"), orig.duracionS) ? (orig.duracionS ?? 0) : (duracionDelTexto(orig.titulo, "ciclismo") ?? orig.duracionS ?? 0);
          if (orig.disciplina === "ciclismo" && d === "carrera" && (r.duracionS ?? 0) > 0.5 * baseDeLaBici * 1.1 + 60) f("c1_carrera_sobre_factor", ses, `${min(orig.duracionS)} → ${min(r.duracionS)}`);
          if (d === "carrera" && MAXIMO.test(cuerpoDe(r.titulo))) f("c1_esprint_maximo_a_pie", ses, `«${cuerpoDe(r.titulo).replace(/\n/g, " ⏎ ")}»`);
          if (o.clave === "D-carrera" && d === "ciclismo" && sinTopesDelDestino && ["base", "especifico"].includes(combo.fase ?? "base") && (r.duracionS ?? 0) < 1.8 * (orig.duracionS ?? 0)) f("c2_suave_sin_doblar", ses, `${min(orig.duracionS)} → ${min(r.duracionS)}`);
          const proteger = combo.lesiones.some((l) => l.objetivo_gestion === "proteger");
          if ((["descarga", "transicion"].includes(combo.fase ?? "") || proteger) && (zTexto ?? 0) >= 3) f("series_en_celda_suave", ses, `${combo.fase}${proteger ? " · proteger" : ""}: Z${zTexto}`);
        }
      }
    }
    if (o.accion === "sin_propuesta" && o.noCaben.some((x) => /no la leo entera/.test(x.porque))) {
      f("sin_propuesta_por_lector", o.clave, o.noCaben.map((x) => `${x.id}: ${x.porque}`).join(" · "));
    }
  }
  void etapas;
}

/* -------------------------------------------------------------------------- */
/* La pasada                                                                   */
/* -------------------------------------------------------------------------- */

function correr(combo: Combo): { salidas: Salida[]; error: string | null } {
  try {
    const fases = new Map([[LUNES, { bloque: combo.fase, porDisciplina: {}, limitadora: null }]]);
    const m = adaptarLasSesiones({
      sesiones: SEMANA,
      lesiones: combo.lesiones,
      fases,
      diasDePiscina: null,
      catalogo: { index: indice(), levelIdByN: NIVEL, discCodigoPorId: DISC, niveles: { carrera: 6, ciclismo: 6, natacion: 6 }, nivelPorDefecto: 6 },
      hoy: HOY,
    });
    return { salidas: SEMANA.map((x) => salidaDe(m.get(x.clave), x.clave)), error: null };
  } catch (e) {
    return { salidas: [], error: e instanceof Error ? `${e.message}\n${e.stack?.split("\n").slice(1, 4).join("\n")}` : String(e) };
  }
}

const compacto = (t: string | null | undefined) => (t ?? "").replace(/\r?\n/g, " ⏎ ");
const min = (s: number | null | undefined) => (s == null ? "—" : `${Math.round(s / 60)}′`);

function lineaDeSalida(o: Salida): string {
  const orig = SEMANA.find((x) => x.clave === o.clave)!;
  const izq = `\`${o.clave}\` ${compacto(orig.titulo)} (${min(orig.duracionS)})`;
  if (o.accion === "mantener") return `- ${izq} → **se mantiene**`;
  const ops = o.opciones
    .map((x) => (x.disciplina ? `**${x.id}** [${x.disciplina}${x.zona ? ` ${x.zona}` : ""} · ${min(x.duracionS)}] ${compacto(x.titulo ?? (x.texto || ""))}` : `**${x.id}**`))
    .join(" / ");
  const nc = o.noCaben.length > 0 ? ` _(no caben: ${o.noCaben.map((x) => `${x.id} — ${x.porque}`).join("; ")})_` : "";
  return `- ${izq} → \`${o.accion}\`: ${ops}${nc}`;
}

function main() {
  const t0 = Date.now();
  const todos = combos();
  const fallos: Fallo[] = [];
  const porFirma = new Map<string, { salidas: Salida[]; combos: Combo[] }>();
  const equivalencias = new Map<string, { firma: string; combo: string }>();
  let adaptaciones = 0;
  const acciones = new Map<string, number>();
  for (const combo of todos) {
    const { salidas, error } = correr(combo);
    adaptaciones += SEMANA.length;
    if (error) {
      fallos.push({ check: "excepcion", combo: combo.id, sesion: "—", detalle: error });
      continue;
    }
    // Restricciones que rigen ese lunes (la etapa empieza el lunes: igual toda la semana salvo la escalera).
    const c = parseRestrictions(combo.lesiones, null, { fecha: LUNES, hoy: HOY });
    comprobar(combo, salidas, c, fallos);
    for (const o of salidas) acciones.set(o.accion, (acciones.get(o.accion) ?? 0) + 1);
    const firma = JSON.stringify(salidas.map((o) => [o.accion, o.opciones.map((x) => [x.id, x.disciplina, x.zona, x.duracionS, x.titulo]), o.noCaben.map((x) => x.id)]));
    if (combo.equivalencia) {
      const prev = equivalencias.get(combo.equivalencia);
      if (!prev) equivalencias.set(combo.equivalencia, { firma, combo: combo.id });
      else if (prev.firma !== firma) fallos.push({ check: "inconsistente", combo: combo.id, sesion: "—", detalle: `distinta de ${prev.combo}` });
    }
    // El informe agrupa por firma de salida SIN el porqué (lado y gravedad solo cambian la etiqueta).
    const k = `${combo.etiqueta.grupo}|${firma}`;
    const g = porFirma.get(k) ?? { salidas, combos: [] };
    g.combos.push(combo);
    porFirma.set(k, g);
  }
  const ms = Date.now() - t0;

  // ---- Resumen.
  const cuenta = new Map<string, number>();
  for (const x of fallos) cuenta.set(x.check, (cuenta.get(x.check) ?? 0) + 1);
  const dir = join(process.cwd(), "scripts/eval/_bucle/lesiones");
  mkdirSync(dir, { recursive: true });
  const resumen = {
    fecha: new Date().toISOString(),
    combos: todos.length,
    adaptaciones,
    ms,
    acciones: Object.fromEntries([...acciones].sort()),
    fallos: Object.fromEntries(CHECKS.map((c) => [c.id, cuenta.get(c.id) ?? 0])),
  };
  writeFileSync(join(dir, "resumen.json"), JSON.stringify(resumen, null, 2));

  // ---- Informe.
  const md: string[] = [];
  md.push("# Batería de adaptación por lesión");
  md.push("");
  md.push(`Semana real del grupo (Adarraga, 26-oct → 1-nov): ${SEMANA.length} sesiones. ${todos.length} combinaciones · ${adaptaciones} adaptaciones · ${(ms / 1000).toFixed(1)} s.`);
  md.push("Generado por `scripts/eval/lesiones-bateria.ts` (puro: sin red, sin BD, sin LLM).");
  md.push("");
  md.push("## Comprobaciones");
  md.push("");
  md.push("| Clase | Comprobación | Fallos |");
  md.push("|---|---|---:|");
  for (const c of CHECKS) md.push(`| ${c.clase} | ${c.titulo} | ${cuenta.get(c.id) ?? 0} |`);
  md.push("");
  for (const c of CHECKS) {
    const xs = fallos.filter((x) => x.check === c.id);
    if (xs.length === 0) continue;
    md.push(`### ${c.clase} · ${c.titulo} (${xs.length})`);
    md.push("");
    // Ejemplos distintos por sesión y detalle.
    const vistos = new Set<string>();
    let n = 0;
    for (const x of xs) {
      const k = `${x.sesion}|${x.detalle}`;
      if (vistos.has(k)) continue;
      vistos.add(k);
      md.push(`- \`${x.combo}\` · ${x.sesion} · ${x.detalle.split("\n")[0]}`);
      if (++n >= 12) break;
    }
    if (vistos.size < xs.length) md.push(`- … (${xs.length} en total, ${new Set(xs.map((x) => `${x.sesion}|${x.detalle}`)).size} distintos)`);
    md.push("");
  }

  md.push("## La semana");
  md.push("");
  for (const x of SEMANA) md.push(`- \`${x.clave}\` ${x.fecha} · ${x.disciplina} · ${min(x.duracionS)} · ${compacto(x.titulo)}`);
  md.push("");

  md.push("## Salidas, por zona → etapa");
  md.push("");
  md.push("Cada bloque es una salida distinta; debajo, las combinaciones que la dan (lado y gravedad no cambian nada: se agrupan). Solo se listan las sesiones que cambian.");
  md.push("");
  const grupos = ["zona", "zona-fase", "zona-vuelta", "restriccion", "multi", "objetivo"];
  const titulos: Record<string, string> = {
    zona: "Zona × tejido × etapa (fase base; lado y gravedad)",
    "zona-fase": "Zona × tejido × etapa en otras fases",
    "zona-vuelta": "La vuelta: semana 3 y con escalera",
    restriccion: "Cada restricción suelta (zona «otra»)",
    multi: "Varias lesiones a la vez",
    objetivo: "Sin plan y los cuatro objetivos",
  };
  for (const g of grupos) {
    md.push(`### ${titulos[g]}`);
    md.push("");
    const bloques = [...porFirma.entries()].filter(([k]) => k.startsWith(`${g}|`)).map(([, v]) => v);
    bloques.sort((a, b) => `${a.combos[0]!.etiqueta.zona}${a.combos[0]!.etiqueta.etapa}`.localeCompare(`${b.combos[0]!.etiqueta.zona}${b.combos[0]!.etiqueta.etapa}`));
    for (const b of bloques) {
      const cambian = b.salidas.filter((o) => o.accion !== "mantener");
      const nombres = [...new Set(b.combos.map((c) => `${c.etiqueta.zona} · ${c.etiqueta.etapa}${g === "zona" ? "" : ` · ${c.etiqueta.variante}`}`))];
      md.push(`#### ${nombres.slice(0, 6).join(" · ")}${nombres.length > 6 ? ` · … (+${nombres.length - 6})` : ""}`);
      md.push("");
      if (cambian.length === 0) {
        md.push("_Nada cambia._");
      } else {
        md.push(`_${cambian[0]!.porque}_`);
        md.push("");
        for (const o of cambian) md.push(lineaDeSalida(o));
      }
      md.push("");
    }
  }
  writeFileSync(join(dir, "informe.md"), md.join("\n"));
  console.log(JSON.stringify(resumen, null, 2));
}

main();
