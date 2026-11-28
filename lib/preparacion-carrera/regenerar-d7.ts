/**
 * LA REGENERACIÓN DE D-7 de «Preparar carrera» (decisión 3 del dueño): cada
 * mañana, los informes LISTOS hechos con el tiempo TÍPICO cuya D-7 ya llegó
 * (`informes_carrera_para_regenerar`), se rehacen con la PREVISIÓN real de la
 * sede (Open-Meteo, como el cron de la víspera del grupo) por el mismo
 * generador (`generar.ts`): cifras por reglas, prosa con IA si hay clave,
 * `informe_carrera_guardar(…, regeneracion = true)` (sube la versión y guarda
 * qué cambió). Después, el aviso: push al atleta de Nexo (si hay claves VAPID;
 * sin ellas no se avisa y el informe queda SIN marcar, para avisar otro día no:
 * ya no vuelve a la lista) o correo a la petición pública (sin proveedor de
 * correo no se manda nada, y tampoco se marca). Solo lo avisado se marca con
 * `informe_carrera_marcar_notificado`.
 *
 * El ENTORNO (`carreras_entorno`, OpenStreetMap) se vuelve a leer aquí y entra
 * en el informe rehecho con las aperturas del día antes y del día D; si no se
 * puede leer (la tabla aún no existe), el informe conserva el de su versión
 * anterior (`generar.ts`).
 *
 * Sin `lat`/`lon` en el catálogo no hay previsión: el informe se reescribe con
 * lo típico y el aviso `sin_coordenadas`, y ya no se reintenta.
 *
 * Puro con sus dependencias inyectadas (cliente, previsión, redactor, avisos);
 * lo llama `app/api/cron/preparar-carrera/route.ts`. No registra textos (G-01).
 */

import { leerEntornoDeLaCarrera, leerEntradaDelCatalogo, type ClienteDelCatalogo } from "./catalogo-queries";
import { generarInforme, type RpcDelGenerador } from "./generar";
import { RPC_PREPARAR, type ClimaDelInforme, type EntradasDelInforme, type RespuestasDelFormulario } from "./modelo";
import type { Redactor, UsoDeLaIa } from "./prosa";

export interface FilaParaRegenerar {
  id: string;
  version: number;
  athlete_id: string | null;
  peticion_id: string | null;
  catalogo_id: string | null;
  carrera_id: string | null;
  fecha_carrera: string | null;
  entradas: EntradasDelInforme;
}

/** La previsión de la sede para la carrera (null si no se pudo pedir). */
export type PrevisionDeLaSede = (q: { lat: number; lon: number; fecha: string; hora: string | null; duracionMin: number | null }) => Promise<ClimaDelInforme | null>;

export interface DependenciasDeLaD7 {
  cliente: RpcDelGenerador & ClienteDelCatalogo;
  secreto: string;
  ahora: Date;
  prevision: PrevisionDeLaSede;
  redactor: Redactor | null;
  coste: (uso: UsoDeLaIa) => number | null;
  /** Push al atleta; devuelve si llegó a alguna suscripción. Ausente = sin VAPID. */
  avisarAtleta?: (athleteId: string, informeId: string, carrera: string) => Promise<boolean>;
  /** Correo a la petición pública; ausente o `false` = sin proveedor de correo. */
  avisarPeticion?: (peticionId: string, informeId: string, carrera: string, cambioLaCarrera: boolean) => Promise<boolean>;
  limite?: number;
}

export interface ResumenDeLaD7 {
  ok: boolean;
  revisados: number;
  rehechos: number;
  sinCoordenadas: number;
  sinPrevision: number;
  avisados: number;
  sinAvisar: number;
  fallidos: number;
  costeUsd: number;
}

export async function pasadaDeLaD7(dep: DependenciasDeLaD7): Promise<ResumenDeLaD7> {
  const r: ResumenDeLaD7 = { ok: true, revisados: 0, rehechos: 0, sinCoordenadas: 0, sinPrevision: 0, avisados: 0, sinAvisar: 0, fallidos: 0, costeUsd: 0 };
  const { data, error } = await dep.cliente.rpc(RPC_PREPARAR.paraRegenerar, { p_secreto: dep.secreto, p_hasta: dep.ahora.toISOString(), p_limite: dep.limite ?? 50 });
  if (error) {
    // Sin la migración 24 la función no existe: no es una avería del cron.
    const sinActivar = error.code === "PGRST202" || error.code === "42883" || /does not exist|Could not find the function/i.test(error.message);
    if (!sinActivar) console.error("[cron.preparar-carrera] para_regenerar", error.code ?? "", error.message);
    return { ...r, ok: sinActivar };
  }
  const filas = (Array.isArray(data) ? data : []) as FilaParaRegenerar[];
  const hoy = dep.ahora.toISOString().slice(0, 10);
  for (const f of filas) {
    r.revisados++;
    try {
      const entrada = f.catalogo_id ? await leerEntradaDelCatalogo(dep.cliente, f.catalogo_id) : null;
      const carrera = entrada?.ok ? entrada.datos : null;
      const entorno = carrera ? await leerEntornoDeLaCarrera(dep.cliente, carrera.id) : null;
      const respuestas = (f.entradas?.respuestas ?? {}) as RespuestasDelFormulario;
      const adulto = typeof f.entradas?.atleta?.adulto === "boolean" ? (f.entradas.atleta.adulto as boolean) : null;
      let prevision: ClimaDelInforme | null = null;
      if (carrera && carrera.lat !== null && carrera.lon !== null && carrera.fecha) {
        prevision = await dep.prevision({
          lat: carrera.lat,
          lon: carrera.lon,
          fecha: carrera.fecha,
          hora: carrera.hora_salida,
          duracionMin: typeof f.entradas?.respuestas?.tiempo_objetivo_min === "number" ? f.entradas.respuestas.tiempo_objetivo_min : null,
        });
        if (!prevision) r.sinPrevision++;
      } else if (carrera) {
        r.sinCoordenadas++;
      }
      const g = await generarInforme(
        {
          informeId: f.id,
          version: f.version,
          carrera,
          respuestas,
          adulto,
          hoy,
          prevision,
          // Sin previsión (sin coordenadas o la API no contestó) se reescribe con lo típico y NO se reprograma.
          regeneracion: prevision !== null,
          sinMasRegeneraciones: prevision === null,
          anteriores: f.entradas,
          entorno: entorno?.ok ? entorno.datos : null,
        },
        { cliente: dep.cliente, secreto: dep.secreto, redactor: dep.redactor, coste: dep.coste },
      );
      if (!g.ok) {
        r.fallidos++;
        continue;
      }
      r.rehechos++;
      r.costeUsd += g.costeUsd ?? 0;
      if (!prevision || !carrera) continue;
      const cambio = g.cambios?.carrera_cambio === true;
      const avisado = f.athlete_id
        ? ((await dep.avisarAtleta?.(f.athlete_id, f.id, carrera.nombre)) ?? false)
        : f.peticion_id
          ? ((await dep.avisarPeticion?.(f.peticion_id, f.id, carrera.nombre, cambio)) ?? false)
          : false;
      if (avisado) {
        await dep.cliente.rpc(RPC_PREPARAR.marcarNotificado, { p_secreto: dep.secreto, p_informe_id: f.id, p_version: g.version });
        r.avisados++;
      } else {
        r.sinAvisar++;
      }
    } catch (e) {
      r.fallidos++;
      console.error("[cron.preparar-carrera] informe", f.id, e instanceof Error ? e.message : "error");
    }
  }
  r.costeUsd = Math.round(r.costeUsd * 1e6) / 1e6;
  return r;
}
