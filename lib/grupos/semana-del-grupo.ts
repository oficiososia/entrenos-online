/**
 * semana-del-grupo.ts — LA SEMANA DEL GRUPO con las piezas de la semana del
 * atleta. Los datos siguen siendo HUECOS (`group_plan_slots`, escalera +
 * peldaño): aquí no nace ninguna asignación. Lo que hace este módulo es
 * traducir cada hueco a lo que esas piezas ya saben pintar y sumar:
 *
 *   · `tarjetaDeHueco` — lo que lleva la tarjeta (`WorkoutCardBody` de
 *     `components/periodization/assignment-card.tsx`: disciplina, zona,
 *     medida —el nado en metros, `medidaDeTarjeta`—, texto) más lo propio del hueco (escalera y peldaño, fijado, no
 *     le llega). Con «ver como Luis», lo que recibe Luis a su nivel.
 *   · `cargaDeHueco` / `totalesDeHuecos` — el total de la semana
 *     (`resumen-de-la-semana.tsx`), por la ÚNICA cuenta
 *     (`totalesDeCargas`, lib/periodization/totales-por-disciplina.ts): cada
 *     hueco cuenta por su ENTRENO DE REFERENCIA (el `workout_id` que eligió al
 *     ponerlo, a su `nivel_ref`) — salvo que él PIDIERA una duración al
 *     ponerlo («2 h bici series Z4»): entonces cuenta esa (`duracionDelHueco`),
 *     que es la que le llega a cada atleta en `planned_duration_s`. Un hueco
 *     de texto libre sin duración pedida no trae duración y se cuenta aparte,
 *     nunca como cero (la regla de la casa). Con «ver como
 *     Luis», `totalesComoAtleta`: lo que RECIBE Luis, por la misma cuenta.
 *   · `huecosPorDia` — los siete días con sus huecos en el orden del día
 *     (`orden`): días dobles y triples.
 *
 * Puro. Lo pinta `components/grupos/plan-del-grupo/semanas-del-grupo.tsx`;
 * lo prueba `semana-del-grupo.test.ts`.
 */

import { medidaDeTarjeta, metrosDelNado } from "@/lib/workouts/medida-de-tarjeta";
import {
  totalesDeCargas,
  type CargaDeSesion,
  type TotalesDeAsignaciones,
} from "@/lib/periodization/totales-por-disciplina";
import type { CambioVisible, HuecoVista, RecibeElAtleta } from "./plan-del-grupo-queries";

/**
 * La duración de un hueco: la que él pidió al ponerlo si la pidió (la que le
 * llega a cada atleta), si no la de su entreno de referencia. PURA.
 */
export function duracionDelHueco(h: Pick<HuecoVista, "duracionS" | "duracionPedidaS">): number | null {
  return h.duracionPedidaS ?? h.duracionS ?? null;
}

/**
 * La duración de un hueco «viendo como» un atleta: la pedida si la pidió (le
 * llega igual, sea cual sea su nivel), si no la del entreno que RECIBE; sin
 * nada resuelto para él, la del grupo. La MISMA regla (`duracionDelHueco`). PURA.
 */
export function duracionDelHuecoPara(
  h: Pick<HuecoVista, "duracionS" | "duracionPedidaS">,
  suyo: Pick<RecibeElAtleta, "duracionS"> | null | undefined,
): number | null {
  return duracionDelHueco({ duracionS: suyo ? (suyo.duracionS ?? null) : h.duracionS, duracionPedidaS: h.duracionPedidaS });
}

/** Lo que pinta la tarjeta de un hueco. */
export interface TarjetaDelHueco {
  /** Código de disciplina (`natacion`, `ciclismo`, `carrera`, `gimnasio`…). */
  disciplina: string;
  zona: string | null;
  /** «3000 m» / «1h 10'»: la medida del entreno (`medidaDeTarjeta`: el nado en metros); null si no la tiene. */
  medida: string | null;
  /** La notación del entreno, o el texto libre. */
  texto: string;
  /** «peldaño 3/8 · N5» (o lo del atleta con «ver como»). */
  peldano: string | null;
  fijado: boolean;
  /** «Ver como»: el hueco es de un subgrupo de carrera al que no va. */
  noLeLlega: boolean;
}

/**
 * Un hueco como tarjeta. `comoAtleta` = «ver como» alguien: se pinta lo que
 * RECIBE (su entreno, su peldaño, su medida); si no hay nada resuelto para él
 * se cae a lo del grupo, sin escalera. PURA.
 */
export function tarjetaDeHueco(
  h: HuecoVista,
  recibe: RecibeElAtleta | null | undefined,
  comoAtleta: boolean,
): TarjetaDelHueco {
  const suyo = comoAtleta && recibe ? recibe : null;
  const duracionS = duracionDelHuecoPara(h, suyo);
  const metros = suyo ? (suyo.metros ?? null) : h.metros;
  const texto = suyo ? suyo.titulo : h.tituloVisible;
  return {
    disciplina: h.disciplina,
    zona: h.zona,
    // La distancia pedida le llega igual a todos (su `planned_distance_m`).
    medida: medidaDeTarjeta({ disciplina: h.disciplina, segundos: duracionS, metros, distanciaPlan: h.distanciaPedidaM, texto }),
    texto,
    peldano: comoAtleta ? (suyo?.texto ?? null) : h.textoEscalera,
    fijado: h.fijado,
    noLeLlega: suyo?.noLeLlega === true,
  };
}

type CargaDelHueco = Pick<HuecoVista, "disciplina" | "duracionS" | "metros" | "duracionPedidaS"> &
  Partial<Pick<HuecoVista, "distanciaPedidaM" | "tituloVisible">>;

/**
 * La carga de un hueco para la cuenta de la semana: la duración pedida, si no
 * la de su entreno de referencia. Los metros del NADO, por la regla de la
 * tarjeta (`metrosDelNado`: la distancia pedida, la del bloque o la que mide
 * el lector en su texto), para que un hueco de texto sume lo que enseña. PURA.
 */
export function cargaDeHueco(h: CargaDelHueco): CargaDeSesion {
  const volume =
    h.disciplina === "natacion"
      ? metrosDelNado({ metros: h.metros, distanciaPlan: h.distanciaPedidaM, texto: h.tituloVisible })
      : h.metros;
  return {
    code: h.disciplina || null,
    duration: duracionDelHueco(h) ?? 0,
    volume: volume ?? 0,
    fuerza: h.disciplina === "gimnasio",
  };
}

/** Lo que suman unos huecos, por disciplina (la misma cuenta que la semana del atleta). PURA. */
export function totalesDeHuecos(huecos: Iterable<CargaDelHueco>): TotalesDeAsignaciones {
  return totalesDeCargas(Array.from(huecos, cargaDeHueco));
}

/**
 * Lo que suma la semana de UN atleta («ver como Luis»): lo que RECIBE en cada
 * hueco (su entreno a su nivel), sin los huecos que no le llegan (subgrupo de
 * una carrera a la que no va), y con lo que le cambiaste a mano: quitado,
 * nada; cambiado, el suyo; movido, el mismo entreno (cuenta en la semana del
 * hueco). Por la MISMA cuenta que el grupo (`totalesDeHuecos`). PURA.
 */
export function totalesComoAtleta(
  huecos: Iterable<CargaDelHueco & Pick<HuecoVista, "id">>,
  recibe: Readonly<Record<string, RecibeElAtleta>>,
  cambios: ReadonlyMap<string, Pick<CambioVisible, "carga">>,
): TotalesDeAsignaciones {
  const cargas: CargaDelHueco[] = [];
  for (const h of huecos) {
    const c = cambios.get(h.id)?.carga;
    if (c?.tipo === "ninguna") continue;
    if (c?.tipo === "otra") {
      cargas.push({ disciplina: c.disciplina, duracionS: c.duracionS, metros: c.metros, distanciaPedidaM: null });
      continue;
    }
    const r = recibe[h.id];
    if (r?.noLeLlega) continue;
    cargas.push({
      disciplina: h.disciplina,
      // La pedida le llega igual (su `planned_duration_s`), sea cual sea su nivel.
      duracionS: duracionDelHuecoPara(h, r),
      metros: r ? (r.metros ?? null) : h.metros,
      // Como su tarjeta (`tarjetaDeHueco`): la distancia pedida le llega igual; el texto, el que recibe.
      distanciaPedidaM: h.distanciaPedidaM ?? null,
      tituloVisible: r ? r.titulo : h.tituloVisible,
    });
  }
  return totalesDeHuecos(cargas);
}

/**
 * Los huecos de una semana repartidos en sus siete días (índice 0 = lunes),
 * cada día en el orden en que se hacen (`orden`, y el id para desempatar). PURA.
 */
export function huecosPorDia<H extends Pick<HuecoVista, "id" | "microcycleId" | "dia" | "orden">>(
  huecos: readonly H[],
  microcycleId: string,
): H[][] {
  const dias: H[][] = Array.from({ length: 7 }, () => []);
  for (const h of huecos) {
    if (h.microcycleId !== microcycleId || h.dia < 1 || h.dia > 7) continue;
    dias[h.dia - 1]!.push(h);
  }
  for (const d of dias) d.sort((a, b) => a.orden - b.orden || a.id.localeCompare(b.id));
  return dias;
}
