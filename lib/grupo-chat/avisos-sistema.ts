/**
 * LOS AVISOS DEL SISTEMA que el cron publica en el chat del grupo, PUROS:
 * qué se dice, a qué grupo y con qué `clave_unica` (la que impide que una
 * pasada repetida duplique). Sin BD, sin red y sin reloj propio.
 *
 *   · recordatorio de la VÍSPERA (decisión D2): una línea por cita de mañana
 *     con «recordar la víspera», con su hora y lugar de ese día;
 *   · tiempo ADVERSO para una cita al aire libre (`lib/meteo/tiempo-adverso.ts`);
 *   · LOGROS: algunas insignias recién ganadas, con el nombre que pone la base
 *     ({nombre}) y SOLO si su dueño comparte insignias y no es menor (lo
 *     comprueba `grupo_chat_sistema`); y las metas/récords del mes del grupo,
 *     sin nombres, una vez por grupo ({grupo}).
 *
 * Los cambios y cancelaciones de citas NO salen de aquí: los publica la base
 * en la misma transacción que el cambio (`grupo_citas_*`).
 *
 * Solo de la app del entrenador. Lo usa `cron-chat.ts`.
 */

import { cuandoCorto, horaCorta, type Ocurrencia } from "@/lib/grupo-chat/agenda";
import type { ClaveSistema } from "@/lib/grupo-chat/contrato";
import { CLAVES_DE_LOGRO } from "@/lib/grupo-social/logros";
import { esClaveInsignia, tituloDeInsignia } from "@/lib/grupo-social/insignias";

/** Lo que se manda a `grupo_chat_sistema` (snake_case, como la base). */
export interface AvisoDelSistema {
  group_id?: string;
  clave: Extract<ClaveSistema, "recordatorio" | "tiempo_adverso" | "logro_insignia" | "logro_meta">;
  cuerpo: string;
  datos?: Record<string, unknown>;
  cita_id?: string;
  clave_unica: string;
  athlete_id?: string;
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DEPORTE: Record<string, string> = { total: "el total", natacion: "natación", ciclismo: "bici", carrera: "carrera", fuerza: "fuerza" };

function enLugar(lugar: string): string {
  return lugar.trim() ? ` en ${lugar.trim()}` : "";
}

/** «Mañana: Piscina 7:00 en CN Alcobendas. Traed palas.» */
export function recordatorioDeLaVispera(o: Ocurrencia, hoy: string): AvisoDelSistema {
  const nota = [o.nota, o.cita.nota].map((n) => n.trim()).find((n) => n !== "") ?? "";
  const cuando = cuandoCorto(o.fecha, hoy);
  const cuerpo = `${cuando.charAt(0).toUpperCase()}${cuando.slice(1)}: ${o.cita.titulo} ${horaCorta(o.hora)}${enLugar(o.lugar)}${
    o.estado === "movida" ? " (cambiada solo ese día)" : ""
  }.${nota ? ` ${nota}` : ""}`;
  return {
    group_id: o.cita.groupId,
    clave: "recordatorio",
    cuerpo: cuerpo.slice(0, 500),
    datos: { fecha: o.fecha, hora: o.hora },
    cita_id: o.cita.id,
    clave_unica: `recordatorio:${o.cita.id}:${o.fecha}`,
  };
}

/** Los recordatorios de las ocurrencias de mañana (sin las canceladas ni las que no se recuerdan). */
export function recordatoriosDeLaVispera(ocurrencias: readonly Ocurrencia[], hoy: string): AvisoDelSistema[] {
  return ocurrencias.filter((o) => o.estado !== "cancelada" && o.cita.recordar === "vispera").map((o) => recordatorioDeLaVispera(o, hoy));
}

/** «Tiempo para Tirada larga (mañana 8:30): lluvia 60 % · rachas de 38 km/h.» */
export function avisoDeTiempo(o: Ocurrencia, texto: string, hoy: string): AvisoDelSistema {
  return {
    group_id: o.cita.groupId,
    clave: "tiempo_adverso",
    cuerpo: `Tiempo para ${o.cita.titulo} (${cuandoCorto(o.fecha, hoy)} ${horaCorta(o.hora)}): ${texto}.`.slice(0, 500),
    datos: { fecha: o.fecha, hora: o.hora },
    cita_id: o.cita.id,
    clave_unica: `tiempo:${o.cita.id}:${o.fecha}`,
  };
}

/** Las insignias que se celebran en el chat (no las de cada semana, ni «vuelta», que delataría una lesión). */
export const INSIGNIAS_AL_CHAT: ReadonlySet<string> = new Set<string>([
  "racha_8",
  "racha_12",
  "racha_16",
  "racha_26",
  "racha_52",
  "primera_distancia",
  "mes_record",
  "desnivel",
  ...CLAVES_DE_LOGRO,
]);

function nombreDelMes(periodo: string): string | null {
  const m = /^(\d{4})-(\d{2})$/.exec(periodo);
  return m ? MESES[Number(m[2]) - 1] ?? null : null;
}

/** Las insignias recién otorgadas → avisos de logro del chat. */
export function logrosAlChat(otorgadas: readonly { athlete_id: string; clave: string; periodo: string }[]): AvisoDelSistema[] {
  const fuera: AvisoDelSistema[] = [];
  for (const o of otorgadas) {
    if (!esClaveInsignia(o.clave)) continue;
    const metaMes = /^meta_mes_(\w+)$/.exec(o.clave);
    const recordGrupo = /^record_grupo_(\w+)$/.exec(o.clave);
    if (metaMes || recordGrupo) {
      const deporte = DEPORTE[(metaMes ?? recordGrupo)![1]!] ?? "el total";
      const mes = nombreDelMes(o.periodo);
      fuera.push({
        clave: "logro_meta",
        athlete_id: o.athlete_id,
        cuerpo: metaMes
          ? `El grupo ha conseguido su meta de ${deporte}${mes ? ` de ${mes}` : ""}.`
          : `Récord del grupo en ${deporte}${mes ? ` en ${mes}` : ""}.`,
        clave_unica: `logro_meta:{grupo}:${o.clave}:${o.periodo}`,
      });
      continue;
    }
    if (!INSIGNIAS_AL_CHAT.has(o.clave)) continue;
    fuera.push({
      clave: "logro_insignia",
      athlete_id: o.athlete_id,
      cuerpo: `{nombre} ha ganado «${tituloDeInsignia(o.clave, o.periodo)}».`,
      clave_unica: `logro:${o.athlete_id}:${o.clave}:${o.periodo}`,
    });
  }
  // Una meta del grupo la ganan varios de sus atletas: van todas y la base deja
  // una por grupo (la clave_unica lleva {grupo}; `on conflict do nothing`).
  return fuera;
}
