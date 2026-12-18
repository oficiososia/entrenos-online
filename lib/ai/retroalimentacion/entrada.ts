/**
 * entrada.ts — LA ENTRADA de una propuesta, lo que hace falta para VOLVER A
 * PREGUNTAR (el banco), y la puerta de la salud (§6 del diseño). PURO.
 *
 * Se guarda la entrada ESTRUCTURADA de la llamada (pedido, disciplina, zona,
 * nivel, semana…), nunca el prompt renderizado (que lleva el nombre del
 * atleta). La salud solo entra bajo `entrada.salud`, solo lo que ya dejó
 * pasar `saludParaLaIA` (lib/consentimientos/ia-salud.ts) y solo con permiso:
 * entonces `con_salud = true`. La base lo impide sin la marca (CHECK
 * `decisiones_salud_coherente`) y el cron RGPD la quita si el atleta retira
 * `ia_salud`. El banco NUNCA la exporta (`entradaSinSalud`).
 *
 * Lo llaman las actions de cada punto (a través de `registro-queries.ts`) y
 * `caso-del-banco.ts`.
 */

import { CAMPOS_DE_SALUD, saludParaLaIA, type CampoDeSalud, type PermisoSaludIA } from "@/lib/consentimientos/ia-salud";

export type Entrada = Record<string, unknown>;

const SALUD = new Set<string>(CAMPOS_DE_SALUD);

/**
 * La entrada lista para guardar. `base` NO puede llevar salud en su primer
 * nivel (se quita: va por `salud`). `salud`, si viene, pasa por la puerta: sin
 * permiso no entra nada y `con_salud` queda en `false`.
 */
export function armarEntrada(
  base: Entrada,
  salud?: { permiso: PermisoSaludIA; datos: Partial<Record<CampoDeSalud, unknown>> } | null,
): { entrada: Entrada; con_salud: boolean } {
  const limpia: Entrada = {};
  for (const [k, v] of Object.entries(base)) {
    if (k === "salud" || SALUD.has(k) || v === undefined) continue;
    limpia[k] = v;
  }
  if (!salud || !salud.permiso.permitido) return { entrada: limpia, con_salud: false };
  const pasa = saludParaLaIA(salud.permiso, salud.datos as never) as Record<string, unknown>;
  const conValor = Object.fromEntries(Object.entries(pasa).filter(([, v]) => v != null));
  if (Object.keys(conValor).length === 0) return { entrada: limpia, con_salud: false };
  return { entrada: { ...limpia, salud: conValor }, con_salud: true };
}

/** La entrada sin salud, para el banco (haya consentimiento o no). */
export function entradaSinSalud(entrada: Entrada | null | undefined): Entrada | null {
  if (!entrada) return null;
  const { salud: _salud, ...resto } = entrada;
  return resto;
}
