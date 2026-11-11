/**
 * LAS PASADAS DEL CRON en el chat del grupo (spec `docs/specs/grupo-chat/DISENO.md` §5):
 *
 *   · `pasadaDeLaVispera` — el cron `app/api/cron/grupo-vispera` (18:00 UTC,
 *     19:00/20:00 en Madrid): recuerda las citas de MAÑANA y, si son al aire
 *     libre, avisa del tiempo adverso a esa hora;
 *   · `pasadaDelDia` — dentro del cron de las 06:00 (`app/api/cron/grupo`):
 *     el tiempo adverso de las citas que quedan HOY (solo si no se avisó ya la
 *     víspera: misma `clave_unica`) y los logros recién otorgados.
 *
 * SIN sesión ni clave de servicio: cliente anon y las RPC con el secreto
 * `grupo_cron` (`GRUPO_CRON_DB_SECRET`), como la pasada de insignias. La
 * previsión, el reloj y el aviso push entran por parámetro (los tests no van a
 * la red). Un fallo de previsión no tumba la pasada: el recordatorio sale sin
 * tiempo. Sin claves VAPID se publica en el chat y no se avisa.
 *
 * Solo de la app del entrenador.
 */

import {
  enMadrid,
  instanteDeMadrid,
  ocurrenciasDelDia,
  sumarDiasIso,
  type Ocurrencia,
} from "@/lib/grupo-chat/agenda";
import {
  avisoDeTiempo,
  logrosAlChat,
  recordatoriosDeLaVispera,
  type AvisoDelSistema,
} from "@/lib/grupo-chat/avisos-sistema";
import { leerCitas, RPC_CHAT } from "@/lib/grupo-chat/contrato";
import { tiempoAdverso, type HoraDePrevision } from "@/lib/meteo/tiempo-adverso";
import type { CondicionMeteo } from "@/lib/meteo/tipos";

export interface CronChatRpc {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message?: string | null; code?: string | null } | null }>;
}

export type Prevision = (
  lat: number,
  lon: number,
  horas: number,
) => Promise<{ ok: true; condiciones: CondicionMeteo[] } | { ok: false; error: string }>;

export interface DependenciasDelChat {
  supabase: CronChatRpc;
  secreto: string;
  ahora?: Date;
  /** `obtenerPrevisionHoraria` de `lib/meteo/open-meteo.ts` (desde la hora en curso, UTC). */
  prevision?: Prevision;
  /** Manda el push de un aviso recién publicado (`avisarDelChatDesdeElCron`); sin él, no se avisa. */
  avisar?: (mensajeId: string) => Promise<unknown>;
}

export type ResultadoDelChat =
  | { ok: true; citas: number; propuestos: number; publicados: number; avisados: number; sinTiempo: number }
  | { ok: false; mensaje: string };

/** Las horas de la previsión (desde la hora en curso) que caen dentro de una ocurrencia. PURA. */
export function horasDeLaCita(
  condiciones: readonly CondicionMeteo[],
  desde: Date,
  o: Pick<Ocurrencia, "fecha" | "hora"> & { duracionMin: number },
): HoraDePrevision[] {
  const base = Date.UTC(desde.getUTCFullYear(), desde.getUTCMonth(), desde.getUTCDate(), desde.getUTCHours());
  const inicio = instanteDeMadrid(o.fecha, o.hora).getTime();
  const fin = inicio + o.duracionMin * 60_000;
  const fuera: HoraDePrevision[] = [];
  condiciones.forEach((c, i) => {
    const t = base + i * 3_600_000;
    // La lluvia de la hora H es la que cae de H-1 a H: entra la hora que cierra la cita.
    if (t >= inicio && t <= fin + 3_600_000 - 1) fuera.push({ instante: new Date(t).toISOString(), condicion: c });
  });
  return fuera;
}

async function avisosDeTiempo(
  ocurrencias: readonly Ocurrencia[],
  deps: DependenciasDelChat,
  ahora: Date,
  hoy: string,
): Promise<{ avisos: AvisoDelSistema[]; sinTiempo: number }> {
  const avisos: AvisoDelSistema[] = [];
  let sinTiempo = 0;
  if (!deps.prevision) return { avisos, sinTiempo };
  const cache = new Map<string, Promise<Awaited<ReturnType<Prevision>>>>();
  for (const o of ocurrencias) {
    const { cita } = o;
    if (o.estado === "cancelada" || !cita.alAireLibre || cita.lugarLat == null || cita.lugarLon == null) continue;
    const clave = `${cita.lugarLat},${cita.lugarLon}`;
    if (!cache.has(clave)) cache.set(clave, deps.prevision(cita.lugarLat, cita.lugarLon, 54).catch((e) => ({ ok: false as const, error: String(e) })));
    const r = await cache.get(clave)!;
    if (!r.ok) {
      sinTiempo++;
      continue;
    }
    const horas = horasDeLaCita(r.condiciones, ahora, { fecha: o.fecha, hora: o.hora, duracionMin: cita.duracionMin });
    const adverso = tiempoAdverso(horas, {
      esCarrera: cita.deporte === "carrera",
      lat: cita.lugarLat,
      lon: cita.lugarLon,
    });
    if (adverso) avisos.push(avisoDeTiempo(o, adverso.texto, hoy));
  }
  return { avisos, sinTiempo };
}

/** Publica los avisos y manda el push de los NUEVOS (los de clave repetida no vuelven). */
async function publicar(deps: DependenciasDelChat, avisos: readonly AvisoDelSistema[]): Promise<{ publicados: number; avisados: number } | null> {
  if (avisos.length === 0) return { publicados: 0, avisados: 0 };
  const r = await deps.supabase.rpc(RPC_CHAT.sistema, { p_secreto: deps.secreto, p_mensajes: avisos });
  if (r.error) {
    console.error("[cron.chat] grupo_chat_sistema", r.error.code, r.error.message);
    return null;
  }
  const nuevos = (Array.isArray(r.data) ? r.data : []) as { id?: unknown; sistema_clave?: unknown }[];
  let avisados = 0;
  if (deps.avisar) {
    for (const n of nuevos) {
      if (typeof n.id !== "string" || (n.sistema_clave !== "recordatorio" && n.sistema_clave !== "tiempo_adverso")) continue;
      try {
        await deps.avisar(n.id);
        avisados++;
      } catch (e) {
        console.error("[cron.chat] aviso", e);
      }
    }
  }
  return { publicados: nuevos.length, avisados };
}

async function leerCitasDelCron(deps: DependenciasDelChat) {
  const r = await deps.supabase.rpc(RPC_CHAT.cronCitas, { p_secreto: deps.secreto });
  if (r.error) {
    console.error("[cron.chat] grupo_chat_cron_citas", r.error.code, r.error.message);
    return null;
  }
  return leerCitas(r.data);
}

/** 18:00 UTC: recordatorios de mañana + tiempo adverso de mañana. */
export async function pasadaDeLaVispera(deps: DependenciasDelChat): Promise<ResultadoDelChat> {
  const ahora = deps.ahora ?? new Date();
  const hoy = enMadrid(ahora).fecha;
  const citas = await leerCitasDelCron(deps);
  if (citas === null) return { ok: false, mensaje: "No se pudieron leer las citas." };
  const manana = ocurrenciasDelDia(citas, sumarDiasIso(hoy, 1));
  const tiempo = await avisosDeTiempo(manana, deps, ahora, hoy);
  const avisos = [...recordatoriosDeLaVispera(manana, hoy), ...tiempo.avisos];
  const p = await publicar(deps, avisos);
  if (!p) return { ok: false, mensaje: "No se pudieron publicar los avisos." };
  return { ok: true, citas: citas.length, propuestos: avisos.length, ...p, sinTiempo: tiempo.sinTiempo };
}

/** 06:00 UTC: tiempo adverso de lo que queda hoy + logros recién otorgados. */
export async function pasadaDelDia(
  deps: DependenciasDelChat,
  otorgadas: readonly { athlete_id: string; clave: string; periodo: string }[] = [],
): Promise<ResultadoDelChat> {
  const ahora = deps.ahora ?? new Date();
  const { fecha: hoy, hora } = enMadrid(ahora);
  const citas = await leerCitasDelCron(deps);
  if (citas === null) return { ok: false, mensaje: "No se pudieron leer las citas." };
  const quedan = ocurrenciasDelDia(citas, hoy).filter((o) => o.hora >= hora);
  const tiempo = await avisosDeTiempo(quedan, deps, ahora, hoy);
  const avisos = [...tiempo.avisos, ...logrosAlChat(otorgadas)];
  const p = await publicar(deps, avisos);
  if (!p) return { ok: false, mensaje: "No se pudieron publicar los avisos." };
  return { ok: true, citas: citas.length, propuestos: avisos.length, ...p, sinTiempo: tiempo.sinTiempo };
}
