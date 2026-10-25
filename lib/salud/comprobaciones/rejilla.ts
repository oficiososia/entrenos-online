/**
 * LA REJILLA DE LA BIBLIOTECA — clase `lectura`: cuesta TIEMPO, no dinero.
 *
 * Desde el 15-oct la rejilla de un nivel es la DERIVADA
 * (`docs/specs/rejilla-derivada/propuesta.md` §3): sus peldaños en su orden y,
 * de cada uno, sus versiones −vol · −dens · +dens · +vol. Lo que esta
 * comprobación vigila es lo que la propuesta pidió para el paso P6:
 * **derivadas que rompen un rechazo = 0**.
 *
 * ── Se mide LO QUE ÉL VE ────────────────────────────────────────────────────
 * Cada nivel se reconstruye por la MISMA lectura que la pantalla:
 * `leerCeldaDerivable` + `rejillaDeNivel` (la acción `leerRejillaDerivada` no
 * hace más que llamarlas con la sesión). Antes había que inyectar la puerta de
 * la pantalla desde el guion porque vivía en `app/`; ahora las dos piezas viven
 * en `lib/` y se llaman directas.
 *
 * ── Qué se vuelve a comprobar, por fuera del motor ──────────────────────────
 * El motor ya filtra sus candidatas con sus rechazos; esto los vuelve a mirar
 * leyendo el TEXTO de cada derivada que ofrece, sin pasar por su código, para
 * que una avería en el filtro (o alguien que lo quite) se vea aquí. Solo las
 * leyes innegociables, las que no son «a calibrar»:
 *   · se lee entera (`parsed`) si su peldaño se lee entero;
 *   · menos de 30 repeticiones (`REPETICIONES_MAXIMAS`, la de la ley dura);
 *   · −vol baja el volumen y +vol lo sube, sin saltar más que el `saltoMaximo`
 *     del motor (`OPCIONES_POR_DEFECTO`, hoy 1/3: UN valor, no una copia);
 *   · no cambia la unidad;
 *   · en el agua, distancias múltiplo de 25;
 *   · nunca `1x…` con una recuperación detrás;
 *   · una `r=`/`R=` en METROS no cambia de valor (él no las mueve, DOCTRINA).
 * Lo calibrable (tope continuo, piso de descanso, techo del nivel de arriba,
 * diagonal del 15 %) se queda en el motor: son parámetros, no leyes.
 *
 * Vocabulario: en los `titulo`, SUS palabras — su «celda» es la casilla del
 * código (`docs/biblioteca/VOCABULARIO.md`).
 *
 * SOLO LECTURA.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { leerCeldaDerivable } from "@/lib/library/derivar/celda-queries";
import { COLUMNAS, OPCIONES_POR_DEFECTO, type Columna } from "@/lib/library/derivar-nivel";
import { rejillaDeNivel, type RejillaDerivadaVista } from "@/lib/library/rejilla-derivada";
import { REPETICIONES_MAXIMAS } from "@/lib/workouts/ley-dura";
import type { DisciplineCode } from "@/lib/workouts/parser";
import { leerSesion } from "@/lib/workouts/sesion-leida";
import type { Step } from "@/lib/workouts/structure";
import { asDisciplineCode } from "@/lib/workouts/codigos";

import type { Medida } from "../tipos";
import { leerPeldanos } from "./catalogo";

/** Una `r=`/`R=` escrita en metros: el número sin marca de tiempo detrás. */
const RECUPERACION_EN_METROS = /([rR])=\s*(\d+)(?![\d’'"´:.,])/g;

function recuperacionesEnMetros(texto: string): Set<string> {
  return new Set([...texto.matchAll(RECUPERACION_EN_METROS)].map((m) => `${m[1]}=${m[2]}`));
}

function recorrer(steps: readonly Step[], f: (s: Step) => void): void {
  for (const s of steps) {
    f(s);
    if (s.children) recorrer(s.children, f);
  }
}

/**
 * Por qué una derivada rompe una ley innegociable, o `null` si no rompe
 * ninguna. Puro: lo prueban los tests sobre sus peldaños reales.
 */
export function motivoDeRechazo(
  disciplina: DisciplineCode,
  zona: string,
  origen: string,
  columna: Columna,
  derivada: string,
): string | null {
  const o = leerSesion(origen, disciplina, { zonaDeCelda: zona });
  const d = leerSesion(derivada, disciplina, { zonaDeCelda: zona });
  if (!d) return "no se lee";
  if (o?.status === "parsed" && d.status !== "parsed") return "no se lee entera";
  if (d.repsTotales > REPETICIONES_MAXIMAS) return `${d.repsTotales} repeticiones: <30 siempre`;
  if (o && o.volumen > 0) {
    if (d.unidad !== o.unidad) return "cambia la unidad";
    if (columna === "menos_vol" && !(d.volumen < o.volumen)) return "−vol que no baja el volumen";
    if (columna === "mas_vol" && !(d.volumen > o.volumen)) return "+vol que no sube el volumen";
    const dv = (d.volumen - o.volumen) / o.volumen;
    if (Math.abs(dv) > OPCIONES_POR_DEFECTO.saltoMaximo + 1e-9) return `salto de volumen del ${Math.round(dv * 100)} %`;
  }
  let motivo: string | null = null;
  recorrer(d.structure.steps, (s) => {
    if (motivo) return;
    if (
      disciplina === "natacion" &&
      (s.type === "interval" || s.type === "ramp") &&
      s.distance_m !== undefined &&
      s.distance_m % 25 !== 0
    ) {
      motivo = `${s.distance_m} m no es múltiplo de 25`;
    }
    if (s.type === "repeat" && s.reps === 1 && s.children?.some((x) => x.type === "rest")) {
      motivo = "1x con una recuperación detrás";
    }
  });
  if (motivo) return motivo;
  const suyas = recuperacionesEnMetros(origen);
  for (const r of recuperacionesEnMetros(derivada)) {
    if (!suyas.has(r)) return `mueve una recuperación en metros (${r})`;
  }
  return null;
}

/** Lo contado sobre la rejilla de un nivel. Puro. */
export interface CuentaDeNivel {
  derivadas: number;
  rotas: string[];
  casillas: number;
  vacias: number;
}

export function contarNivel(
  disciplina: DisciplineCode,
  zona: string,
  vista: RejillaDerivadaVista,
  etiqueta: string,
): CuentaDeNivel {
  const c: CuentaDeNivel = { derivadas: 0, rotas: [], casillas: 0, vacias: 0 };
  for (const f of vista.filas) {
    for (const col of COLUMNAS) {
      c.casillas++;
      const ds = f.derivadas[col];
      if (ds.length === 0) c.vacias++;
      for (const d of ds) {
        c.derivadas++;
        const motivo = motivoDeRechazo(disciplina, zona, f.texto, col, d.texto);
        if (motivo) c.rotas.push(`${etiqueta} #${f.variation_index} ${col}: ${d.texto} — ${motivo}`);
      }
    }
  }
  return c;
}

export async function medirRejilla(db: SupabaseClient): Promise<Medida[]> {
  const { filas } = await leerPeldanos(db);

  // Las coordenadas (su «bloque»: disciplina × zona × objetivo) y sus niveles.
  const coordenadas = new Map<string, Set<number>>();
  for (const f of filas) {
    const wb = f.workout_blocks;
    const k = `${wb.disciplines.code}|${wb.zones.code}|${wb.objectives.code}`;
    if (!coordenadas.has(k)) coordenadas.set(k, new Set());
    coordenadas.get(k)!.add(wb.athlete_levels.n);
  }

  let niveles = 0;
  let derivadas = 0;
  let casillas = 0;
  let vacias = 0;
  const rotas: string[] = [];
  const noSeLeen: string[] = [];

  for (const [k, ns] of coordenadas) {
    const [disc, zona, objetivo] = k.split("|") as [string, string, string];
    const disciplina = asDisciplineCode(disc);
    if (!disciplina) {
      noSeLeen.push(`${k} — disciplina desconocida`);
      continue;
    }
    const celda = await leerCeldaDerivable(db as unknown as SupabaseClient<Database>, {
      discipline_code: disciplina,
      zone_code: zona,
      objective_code: objetivo,
    });
    if (!celda.ok) {
      noSeLeen.push(`${k} — ${celda.error}`);
      continue;
    }
    for (const n of [...ns].sort((a, b) => a - b)) {
      if (n < 1 || n > 10) continue;
      niveles++;
      const c = contarNivel(disciplina, zona, rejillaDeNivel(celda.data, n), `${k}|N${n}`);
      derivadas += c.derivadas;
      casillas += c.casillas;
      vacias += c.vacias;
      rotas.push(...c.rotas);
    }
  }

  if (niveles === 0) {
    throw new Error(
      `no se ha podido leer ni un nivel sobre ${coordenadas.size} bloques — ` +
        `eso no es un catálogo sano, es un barrido roto.`,
    );
  }

  return [
    {
      clave: "derivadas-que-rompen-un-rechazo",
      titulo: "Versiones de la rejilla que rompen una ley tuya",
      n: rotas.length,
      poblacion: { n: derivadas, que: "derivadas que ofrece la rejilla (todas las de cada celda)" },
      unidad: "derivadas",
      mejor: "menos",
      deberia: 0,
      muestras: rotas.slice(0, 15),
    },
    {
      clave: "celdas-vacias",
      titulo: "Celdas de la rejilla que se quedan en blanco",
      n: vacias,
      poblacion: { n: casillas, que: "celdas derivables (4 por peldaño)" },
      unidad: "celdas",
      // CONTEXTO: una celda vacía es una derivada que no pasa sus rechazos, y
      // eso es la rejilla haciendo su trabajo, no una avería.
      mejor: "contexto",
      deberia: null,
    },
    {
      clave: "bloques-que-no-se-pueden-leer",
      titulo: "Bloques cuya rejilla no se puede leer",
      n: noSeLeen.length,
      poblacion: { n: coordenadas.size, que: "bloques del catálogo (disciplina × zona × objetivo)" },
      unidad: "bloques",
      mejor: "menos",
      deberia: 0,
      muestras: noSeLeen.slice(0, 12),
    },
  ];
}
