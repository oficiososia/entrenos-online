/**
 * lib/temporada/semana-del-grupo.ts — LA SEMANA ABIERTA de la Temporada de
 * un grupo, sin BD y sin React: sus siete días con las sesiones del grupo como
 * tarjetas de dos líneas (las mismas que las del atleta, `semana.ts`) y, con
 * «Ver como…», lo que recibe ESE atleta a su nivel, marcando lo que choca con
 * el grupo; la sesión opcional (decisión 15) lleva «Opcional» delante y su
 * tarjeta va con borde discontinuo. Y la lista «Por revisar»: todos los choques grupo/atleta del plan,
 * por fecha. Nada se resuelve solo (decisiones 7 y 8): esto solo los enseña.
 *
 * Lo llama `components/temporada/semana-del-grupo.tsx`; lo prueba `semana-del-grupo.test.ts`.
 */

import type { CambioVisible, HuecoVista, RecibeElAtleta } from "@/lib/grupos/plan-del-grupo-queries";
import { huecosPorDia, tarjetaDeHueco } from "@/lib/grupos/semana-del-grupo";
import { NOMBRE_DE_DISCIPLINA, sumarDias } from "./semana";

export interface TarjetaDelGrupo {
  id: string;
  disciplina: string | null;
  /** Primera línea: la disciplina. */
  titulo: string;
  /** Segunda línea: «3000 m · Z2». */
  detalle: string;
  /** El texto del entreno (para el título al pasar por encima y lectores). */
  texto: string;
  /** Tercera línea: «Choca con el grupo», «Cambiado a mano», «No le llega», el peldaño… */
  etiqueta: string;
  /** Hay un choque por decidir en ese atleta. */
  choca: boolean;
  /** Con «Ver como»: a ese atleta no le llega (subgrupo de carrera). */
  noLeLlega: boolean;
  /** Sesión opcional del grupo (`group_plan_slots.opcional`): borde discontinuo. */
  opcional: boolean;
}

export interface DiaDelGrupo {
  fecha: string;
  dia: number;
  rotulo: string;
  esHoy: boolean;
  sesiones: TarjetaDelGrupo[];
}

const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

const FRASE_DEL_CAMBIO: Record<CambioVisible["tipo"], string> = {
  quitado: "Quitada a mano",
  cambiado: "Cambiada a mano",
  movido: "Movida a mano",
};

/** Los siete días de la semana `microcycleId` del grupo, vistos como el grupo o como un atleta. PURA. */
export function diasDeLaSemanaDelGrupo(args: {
  lunes: string;
  microcycleId: string;
  huecos: readonly HuecoVista[];
  /** Lo que recibe el atleta de «Ver como» (slotId → …), o null = el grupo. */
  recibe: Readonly<Record<string, RecibeElAtleta>> | null;
  /** Sus cambios a mano (slotId → cambio), con «Ver como». */
  cambiosDe?: ReadonlyMap<string, Pick<CambioVisible, "tipo" | "conflicto">>;
  hoy: string;
}): DiaDelGrupo[] {
  const porDia = huecosPorDia(args.huecos.filter((h) => !h.borrado), args.microcycleId);
  const comoAtleta = args.recibe != null;
  return porDia.map((huecos, i) => {
    const fecha = sumarDias(args.lunes, i);
    return {
      fecha,
      dia: i + 1,
      rotulo: `${DIAS[i]} ${Number(fecha.slice(8, 10))}`,
      esHoy: fecha === args.hoy,
      sesiones: huecos.map((h) => {
        const t = tarjetaDeHueco(h, args.recibe ? args.recibe[h.id] : null, comoAtleta);
        const cambio = comoAtleta ? args.cambiosDe?.get(h.id) : undefined;
        const base = cambio?.conflicto
          ? "Choca con el grupo"
          : cambio
            ? FRASE_DEL_CAMBIO[cambio.tipo]
            : t.noLeLlega
              ? "No le llega"
              : (t.peldano ?? "");
        const opcional = h.opcional === true;
        const etiqueta = [opcional ? "Opcional" : "", base].filter(Boolean).join(" · ");
        return {
          id: h.id,
          disciplina: t.disciplina || null,
          titulo: NOMBRE_DE_DISCIPLINA[t.disciplina] ?? (t.texto || "Sesión"),
          detalle: [t.medida, t.zona].filter(Boolean).join(" · "),
          texto: t.texto,
          etiqueta,
          choca: cambio?.conflicto === true,
          noLeLlega: t.noLeLlega,
          opcional,
        };
      }),
    };
  });
}

export interface PorRevisar {
  athleteId: string;
  slotId: string;
  nombre: string;
  fecha: string;
  frase: string;
}

/** «Por revisar»: los choques por decidir del plan del grupo, por fecha y nombre. PURA. */
export function porRevisar(cambios: readonly CambioVisible[]): PorRevisar[] {
  return cambios
    .filter((c) => c.conflicto)
    .map((c) => ({ athleteId: c.athleteId, slotId: c.slotId, nombre: c.nombre, fecha: c.fecha, frase: c.frase }))
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.nombre.localeCompare(b.nombre, "es"));
}
