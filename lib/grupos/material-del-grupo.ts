/**
 * material-del-grupo.ts — EL MATERIAL QUE RIGE para un atleta de un grupo
 * (encargo del 15-nov-2026: «tiene que marcar, si no lo pone, lo que hay en el
 * grupo»). Puro: sin BD.
 *
 * El grupo guarda su «Material y entorno» con la MISMA forma que el atleta
 * (`athlete_groups.equipment_profile`, `EquipmentProfile` de
 * lib/athletes/injuries.ts). La herencia va POR APARTADO, no por casilla: el
 * editor del atleta guarda cada casilla como true/false, así que «no lo ha
 * puesto» solo se puede leer como «no ha marcado NADA en ese apartado» — la
 * misma regla que ya tenían «Ninguno = gimnasio completo» y «Ninguno = todos
 * los días», y la misma que la técnica (`carenciasParaElAtleta`).
 *
 *   · material      — rodillo, bici en carretera, potenciómetro, pulsómetro,
 *                     cinta, cuestas (`EQUIPMENT_FLAGS`)
 *   · gimnasio      — el material de gimnasio (`GYM_EQUIPMENT_FLAGS`)
 *   · piscina       — `pool_days`
 *   · diasGimnasio  — `gym_dias`
 *
 * Un apartado vacío del atleta recibe el del grupo; con algo suyo, manda lo
 * suyo entero. Lo llaman los puntos de LECTURA del material (las restricciones
 * del motor, la fuerza, las lesiones, el plan del grupo, la pantalla de
 * gimnasio) y la ficha del atleta, que lo enseña «Del grupo».
 */

import { EQUIPMENT_FLAGS, GYM_EQUIPMENT_FLAGS, type EquipmentProfile } from "@/lib/athletes/injuries";

export const APARTADOS_DE_MATERIAL = ["material", "gimnasio", "piscina", "diasGimnasio"] as const;
export type ApartadoDeMaterial = (typeof APARTADOS_DE_MATERIAL)[number];

const CLAVES_MATERIAL = EQUIPMENT_FLAGS.map((f) => f.key);
const CLAVES_GIMNASIO = GYM_EQUIPMENT_FLAGS.map((f) => f.key);

/** ¿Tiene algo puesto este apartado? (alguna casilla marcada o algún día). */
export function apartadoPuesto(p: EquipmentProfile | null | undefined, apartado: ApartadoDeMaterial): boolean {
  if (!p) return false;
  switch (apartado) {
    case "material":
      return CLAVES_MATERIAL.some((k) => p[k] === true);
    case "gimnasio":
      return CLAVES_GIMNASIO.some((k) => p[k] === true);
    case "piscina":
      return (p.pool_days?.length ?? 0) > 0;
    case "diasGimnasio":
      return (p.gym_dias?.length ?? 0) > 0;
  }
}

/** Copia en `destino` el apartado de `origen` (las casillas o los días). */
function copiarApartado(destino: EquipmentProfile, origen: EquipmentProfile, apartado: ApartadoDeMaterial): void {
  switch (apartado) {
    case "material":
      for (const k of CLAVES_MATERIAL) {
        if (typeof origen[k] === "boolean") destino[k] = origen[k];
        else delete destino[k];
      }
      return;
    case "gimnasio":
      for (const k of CLAVES_GIMNASIO) {
        if (typeof origen[k] === "boolean") destino[k] = origen[k];
        else delete destino[k];
      }
      return;
    case "piscina":
      if (origen.pool_days?.length) destino.pool_days = [...origen.pool_days];
      else delete destino.pool_days;
      return;
    case "diasGimnasio":
      if (origen.gym_dias?.length) destino.gym_dias = [...origen.gym_dias];
      else delete destino.gym_dias;
      return;
  }
}

export interface MaterialQueRige {
  /** El perfil con el que se planifica. */
  perfil: EquipmentProfile;
  /** Qué apartados vienen del grupo (el atleta no puso nada y el grupo sí). */
  delGrupo: Record<ApartadoDeMaterial, boolean>;
}

/** El material que rige: lo suyo por apartado y, donde no puso nada, lo del grupo. */
export function materialQueRige(
  atleta: EquipmentProfile | null | undefined,
  grupo: EquipmentProfile | null | undefined,
): MaterialQueRige {
  const perfil: EquipmentProfile = { ...(atleta ?? {}) };
  const delGrupo = { material: false, gimnasio: false, piscina: false, diasGimnasio: false };
  if (grupo) {
    for (const a of APARTADOS_DE_MATERIAL) {
      if (!apartadoPuesto(atleta, a) && apartadoPuesto(grupo, a)) {
        copiarApartado(perfil, grupo, a);
        delGrupo[a] = true;
      }
    }
  }
  return { perfil, delGrupo };
}
