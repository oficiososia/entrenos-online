/**
 * equipo-queries.ts — LA LECTURA de la tabla del equipo (la vista Temporada de `/athletes`):
 * los atletas activos del entrenador, su grupo y los planes que tienen en
 * marcha o por empezar, con sus bloques y semanas, todo ya en la forma que
 * `semanas-del-equipo.ts` (puro) convierte en filas y celdas.
 *
 * Cada cosa en su fuente única, las mismas del mapa de temporada del atleta
 * (`mapa-temporada/fuente-del-atleta-queries.ts`), pero en TANDA para todo el
 * equipo en vez de un atleta cada vez:
 *   · atleta → `atletaDelMapa` (horas por `horasDelAtleta`, ciclo por
 *     `resolverCicloDeRecuperacion`, carreras por su resolvedor);
 *   · pertenencia a su grupo → `leerPertenenciasDeVariosConFallo`;
 *   · carreras → `leerCarrerasEfectivasDeVarios` (las del grupo ∪ las suyas);
 *   · bloques y semanas de todos los planes → `leerEstructurasGuardadas`, la
 *     ÚNICA lectura de la estructura, en tanda (las fases una vez; bloques,
 *     semanas y casillas por trozos de ids; sin «huecos»: aquí nadie quita
 *     semanas).
 * Los atletas de prueba se quitan ANTES de leer sus planes (salvo que se
 * pidan): no se lee lo que no se va a enseñar.
 * No lee el CTL ni las mezclas de zonas: no mueven ni las horas ni el tipo de
 * semana, y el CTL cuesta una consulta por atleta.
 *
 * Un fallo de lectura nunca se pinta como «no hay planes»: va a
 * `lecturasCaidas` y la pantalla lo dice. Cliente estructural, sin
 * `server-only`: lo prueba `equipo-queries.test.ts` con un cliente de guion.
 * Lo llama `app/(app)/athletes/page.tsx` (la vista Temporada).
 */

import { hideTestAthletes } from "@/lib/athletes/test-visibility";
import { leerCarrerasEfectivasDeVarios, leerPertenenciasDeVariosConFallo } from "@/lib/carreras/leer-carreras";
import { carrerasParaElMotor, type ParticipacionLeida } from "@/lib/grupos/mapa-del-grupo";
import type { SupabaseLike } from "@/lib/periodization/mapa-temporada/casillas-queries";
import { leerEstructurasGuardadas } from "@/lib/periodization/mapa-temporada/estructura-guardada-queries";
import { atletaDelMapa, COLUMNAS_FICHA_DEL_MAPA, nombreDeFicha, type FichaParaElMapa } from "@/lib/periodization/mapa-temporada/fuente-del-atleta";
import { lunesDe } from "@/lib/periodization/mapa-temporada/temporada";
import { shiftIso, todayIso } from "@/lib/periodization/utils";
import { leerMiniSemanasParaElMapa } from "@/lib/periodization/mini-semana-queries";
import { construirEquipo, type AtletaConPlanes, type FilaDelEquipo, type PlanParaElEquipo } from "./semanas-del-equipo";

const COLUMNAS_CARRERA = "name, event_date, priority, distance, sport";
const COLUMNAS_PLAN = "id, name, start_date, end_date, athlete_id, recovery_cycle_weeks_override";

export interface EquipoLeido {
  hoy: string;
  filas: FilaDelEquipo[];
  /**
   * Lo que no se pudo leer, dicho en palabras del entrenador. Con algo aquí,
   * lo que falte en la tabla NO significa «no tiene plan»: la pantalla lo dice.
   */
  lecturasCaidas: string[];
  /** Atletas activos que no se ven por ser de prueba (para decir «solo de prueba» solo cuando es verdad). */
  ocultosDePrueba: number;
}

interface FilaDePlanLeida {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  athlete_id: string;
  recovery_cycle_weeks_override: number | null;
}

/**
 * La tabla del equipo: todos los atletas activos del entrenador (RLS lo
 * acota) con sus planes en marcha o por empezar (`end_date >= lunes de hoy`).
 * Los atletas de prueba (`idsDePrueba`) se ocultan salvo `incluirDePrueba`;
 * `idsDePrueba = null` = no se pudo saber cuáles son: se enseñan todos y se
 * avisa.
 */
export async function leerEquipo(
  supabase: SupabaseLike,
  opts: { hoy?: string; incluirDePrueba: boolean; idsDePrueba: ReadonlySet<string> | null },
): Promise<EquipoLeido> {
  const hoy = opts.hoy ?? todayIso();
  const lecturasCaidas: string[] = [];
  if (opts.idsDePrueba == null) lecturasCaidas.push("Qué atletas son de prueba");
  try {
    const aRes = await supabase.from("athletes").select(COLUMNAS_FICHA_DEL_MAPA).eq("is_active", true).order("first_name", { ascending: true });
    if (aRes.error || !aRes.data) {
      console.error("[leerEquipo] atletas", aRes.error);
      return { hoy, filas: [], lecturasCaidas: [...lecturasCaidas, "Tus atletas"], ocultosDePrueba: 0 };
    }
    const todas = (aRes.data as Array<FichaParaElMapa & { id: string }>).filter((a) => a && typeof a.id === "string");
    // Los de prueba fuera ANTES de leer sus planes: no se lee lo que no se enseña.
    const fichas =
      opts.incluirDePrueba || opts.idsDePrueba == null ? todas : hideTestAthletes(todas, (a) => a.id, opts.idsDePrueba);
    const ocultosDePrueba = todas.length - fichas.length;
    const ids = fichas.map((a) => a.id);
    if (ids.length === 0) return { hoy, filas: [], lecturasCaidas, ocultosDePrueba };

    const pRes = await supabase
      .from("periodizations")
      .select(COLUMNAS_PLAN)
      .in("athlete_id", ids)
      .gte("end_date", lunesDe(hoy))
      .order("start_date", { ascending: true });
    if (pRes.error) {
      console.error("[leerEquipo] planes", pRes.error);
      lecturasCaidas.push("Los planes de tus atletas");
    }
    const planes = (pRes.error ? [] : ((pRes.data ?? []) as FilaDePlanLeida[])).filter((p) => p.athlete_id != null);
    const desde = planes.reduce((m, p) => (p.start_date < m ? p.start_date : m), shiftIso(hoy, -7));

    const [grupos, efectivas, estructuras, miniSemanas] = await Promise.all([
      leerPertenenciasDeVariosConFallo(supabase, ids),
      leerCarrerasEfectivasDeVarios<ParticipacionLeida>(supabase, ids, COLUMNAS_CARRERA, { desde }),
      leerEstructurasGuardadas(supabase, planes, async () => ({ porSemana: new Map<string, number>(), error: null })),
      // Fail-soft: sin sus mini semanas el TSS de la celda es el de siempre.
      leerMiniSemanasParaElMapa(supabase, planes.map((p) => p.id)),
    ]);
    const pertenencias = grupos.porAtleta;
    if (grupos.error) lecturasCaidas.push("Los grupos de tus atletas");
    if (efectivas.error) lecturasCaidas.push("Las carreras de tus atletas");

    const fichaDe = new Map(fichas.map((f) => [f.id, f] as const));
    const planesDe = new Map<string, PlanParaElEquipo[]>();
    for (const plan of planes) {
      const lectura = estructuras.get(plan.id);
      const ficha = fichaDe.get(plan.athlete_id);
      if (!ficha || !lectura) continue;
      if (!lectura.ok) {
        lecturasCaidas.push(`El plan «${plan.name}» de ${nombreDeFicha(ficha)}`);
        continue;
      }
      const lista = planesDe.get(plan.athlete_id) ?? [];
      lista.push({
        id: plan.id,
        nombre: plan.name,
        inicio: plan.start_date,
        fin: plan.end_date,
        guardado: lectura.data.guardado,
        miniSemanas: miniSemanas.get(plan.id) ?? null,
        atleta: atletaDelMapa({
          id: plan.athlete_id,
          ficha,
          pertenencia: pertenencias.get(plan.athlete_id) ?? null,
          cicloDelPlan: plan.recovery_cycle_weeks_override ?? null,
          ctl: null,
          niveles: {},
          carreras: efectivas.porAtleta.get(plan.athlete_id) ?? [],
          hoy,
        }),
      });
      planesDe.set(plan.athlete_id, lista);
    }

    const atletas: AtletaConPlanes[] = fichas.map((f) => {
      const g = pertenencias.get(f.id)?.grupo ?? null;
      return {
        id: f.id,
        nombre: nombreDeFicha(f),
        grupo: g ? { id: g.id, nombre: g.nombre } : null,
        planes: planesDe.get(f.id) ?? [],
        carreras: carrerasParaElMotor(efectivas.porAtleta.get(f.id) ?? []),
      };
    });

    return {
      hoy,
      filas: construirEquipo({ atletas, hoy }),
      lecturasCaidas,
      ocultosDePrueba,
    };
  } catch (err) {
    console.error("[leerEquipo]", err);
    return { hoy, filas: [], lecturasCaidas: [...lecturasCaidas, "Tus atletas y sus planes"], ocultosDePrueba: 0 };
  }
}
