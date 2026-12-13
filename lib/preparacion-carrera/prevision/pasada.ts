/**
 * LA PASADA DE LA PREVISIÓN DE D-2 (el cron `app/api/cron/prevision-carrera`,
 * a diario). Para cada expediente ENTREGADO cuya carrera cae en 0–2 días
 * (`informes_carrera_para_prevision`, migración 47; `tocaMirar`; también con «Sin D-7»):
 *   1. lo ENTREGADO, con las enmiendas del entrenador (`informe_d7_contexto`,
 *      la RPC con secreto de la D-7). Sin él no se compara nada: fuera;
 *   2. SU VENTANA (de su oleada a su llegada más lenta + margen; sin plan, la
 *      de la carrera: `ventanaParaPedir`) y la previsión hora a hora de la
 *      sede (Open-Meteo, `previsionDeLaSede`: la misma de la D-7);
 *   3. el motor POR REGLAS (sin IA: no gasta nada) con esa previsión, y en
 *      cada sección de la IA la prosa APROBADA si sus marcadores siguen
 *      valiendo (`conLaProsaAprobada`, P-1); si no, la de las reglas y se
 *      revisa;
 *   4. frente a lo entregado (`frenteALoEntregadoDe`, el de la D-7): qué
 *      cambia, si es material, las enmiendas en conflicto; y el resumen para
 *      el entrenador (`resumenDeLaPrevision`);
 *   5. si merece guardarse (`debeGuardarse`), la FOTO
 *      (`informe_prevision_guardar`). No toca lo entregado ni abre versión:
 *      la persona no ve nada hasta que el entrenador la envía (`servidor.ts`).
 * Antes, las pendientes de carreras pasadas se caducan.
 *
 * EN SECO (`seco`): no escribe nada (ni caduca): devuelve las fotos que
 * guardaría. No registra textos (G-01): solo ids, claves y números.
 *
 * Con sus dependencias inyectadas (cliente, previsión, lector de lo
 * entregado); la llama la ruta del cron y `scripts/prevision-en-seco.ts`.
 */
import { registrarError } from "@/lib/errores-registro";
import { esChatSinActivar as esSinActivar } from "@/lib/grupo-chat/contrato";

import { leerEntradaDelCatalogo } from "../catalogo-queries";
import type { EntradasDelInforme } from "../modelo";
import { conLaProsaAprobada, MODOS_D7, type ModoD7 } from "../motor/ciclo";
import { MOTOR_VERSION, prepararPorReglas, type EntradasDelMotor } from "../motor/preparar";
import { leerEntornoDeLaCarrera } from "../motor/queries";
import { marcadoresDe } from "../motor/redaccion";
import { leerProductosDelInforme, type ClienteDelServidor } from "../motor/servidor";
import { frenteALoEntregadoDe, type LoEntregado, type PrevisionDeLaSede } from "../regenerar-d7";
import { parametrosCon, REGLAS_VERSION } from "../reglas";

import { RPC_PREVISION, ultimaDe, type ContenidoDeLaPrevision, type UltimaPrevision } from "./modelo";
import { debeGuardarse, DIAS_DE_LA_PREVISION, resumenDeLaPrevision, tocaMirar } from "./resumen";
import { suVentana, ventanaParaPedir } from "./tiempo";

export interface FilaParaLaPrevision {
  id: string;
  /** La versión ENTREGADA (la de la fila). */
  version: number;
  tipo: "personal" | "guia";
  athlete_id: string | null;
  peticion_id: string | null;
  catalogo_id: string | null;
  fecha_carrera: string | null;
  d7_modo: ModoD7 | null;
  version_borrador: number | null;
  entradas: EntradasDelInforme | null;
  ultima: UltimaPrevision | null;
}

/** Una fila de `informes_carrera_para_prevision` → `FilaParaLaPrevision`; `null` si no se entiende. */
export function filaDe(v: unknown): FilaParaLaPrevision | null {
  const o = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  if (!o || typeof o.id !== "string" || typeof o.version !== "number") return null;
  const cadena = (x: unknown) => (typeof x === "string" ? x : null);
  return {
    id: o.id,
    version: o.version,
    tipo: o.tipo === "guia" ? "guia" : "personal",
    athlete_id: cadena(o.athlete_id),
    peticion_id: cadena(o.peticion_id),
    catalogo_id: cadena(o.catalogo_id),
    fecha_carrera: cadena(o.fecha_carrera),
    d7_modo: (MODOS_D7 as readonly string[]).includes(o.d7_modo as string) ? (o.d7_modo as ModoD7) : null,
    version_borrador: typeof o.version_borrador === "number" ? o.version_borrador : null,
    entradas: o.entradas && typeof o.entradas === "object" ? (o.entradas as EntradasDelInforme) : null,
    ultima: ultimaDe(o.ultima),
  };
}

export interface DependenciasDeLaPrevision {
  cliente: ClienteDelServidor;
  secreto: string;
  ahora: Date;
  prevision: PrevisionDeLaSede;
  /** Lo entregado con las enmiendas (`lectorDeLoEntregado` de la D-7). `null` = no se compara: fuera. */
  leerLoEntregado: (informeId: string) => Promise<LoEntregado | null>;
  /** En seco: no escribe; devuelve las fotos. */
  seco?: boolean;
  limite?: number;
}

export interface FotoEnSeco {
  informe: string;
  base_version: number;
  contenido: ContenidoDeLaPrevision;
  /** ¿La guardaría? (`debeGuardarse`). */
  guardaria: boolean;
}

export interface ResumenDeLaPasada {
  ok: boolean;
  revisados: number;
  /** Fotos guardadas (o que se guardarían, en seco). */
  guardadas: number;
  /** Por tipo de las guardadas. */
  soloTiempo: number;
  cambiaConsejo: number;
  revisar: number;
  /** Ya enviada o descartada y sin consejo nuevo: no se le pide otra vez. */
  sinNovedad: number;
  /** No tocaba hoy (fuera de plazo, ya mirada hoy). */
  noToca: number;
  sinCoordenadas: number;
  sinPrevision: number;
  sinLoEntregado: number;
  caducadas: number;
  fallidos: number;
  seco?: FotoEnSeco[];
}

type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message: string } | null }>;

const LOG = "[cron.prevision-carrera]";

export async function pasadaDeLaPrevision(dep: DependenciasDeLaPrevision): Promise<ResumenDeLaPasada> {
  const r: ResumenDeLaPasada = {
    ok: true,
    revisados: 0,
    guardadas: 0,
    soloTiempo: 0,
    cambiaConsejo: 0,
    revisar: 0,
    sinNovedad: 0,
    noToca: 0,
    sinCoordenadas: 0,
    sinPrevision: 0,
    sinLoEntregado: 0,
    caducadas: 0,
    fallidos: 0,
    ...(dep.seco ? { seco: [] } : {}),
  };
  const rpc: Rpc = async (fn, args) => dep.cliente.rpc(fn, args);
  const hoy = dep.ahora.toISOString().slice(0, 10);
  const hasta = new Date(Date.parse(`${hoy}T00:00:00Z`) + DIAS_DE_LA_PREVISION * 86_400_000).toISOString().slice(0, 10);

  if (!dep.seco) {
    const c = await rpc(RPC_PREVISION.caducar, { p_secreto: dep.secreto, p_hoy: hoy });
    if (c.error) {
      // Sin la 47 la función no existe: no es una avería del cron.
      if (esSinActivar(c.error)) return { ...r, ok: true };
      console.error(LOG, "caducar", c.error.code ?? "", c.error.message);
    } else if (typeof c.data === "number") {
      r.caducadas = c.data;
    }
  }

  const { data, error } = await rpc(RPC_PREVISION.paraPrevision, { p_secreto: dep.secreto, p_desde: hoy, p_hasta: hasta, p_limite: dep.limite ?? 50 });
  if (error) {
    if (!esSinActivar(error)) console.error(LOG, "para_prevision", error.code ?? "", error.message);
    return { ...r, ok: esSinActivar(error) };
  }
  for (const bruta of Array.isArray(data) ? data : []) {
    const f = filaDe(bruta);
    if (!f) continue;
    r.revisados++;
    try {
      await unaPrevision(f, dep, rpc, hoy, r);
    } catch (e) {
      r.fallidos++;
      console.error(LOG, "informe", f.id, e instanceof Error ? e.message : "error");
    }
  }
  return r;
}

async function unaPrevision(f: FilaParaLaPrevision, dep: DependenciasDeLaPrevision, rpc: Rpc, hoy: string, r: ResumenDeLaPasada): Promise<void> {
  const toca = tocaMirar(f, hoy);
  if (!toca.toca) {
    r.noToca++;
    return;
  }
  if (!f.catalogo_id) {
    r.sinCoordenadas++;
    return;
  }

  // 1. La carrera de hoy y lo entregado.
  const leida = await leerEntradaDelCatalogo(dep.cliente, f.catalogo_id);
  if (!leida.ok) {
    r.fallidos++;
    return;
  }
  const carrera = leida.datos;
  if (!carrera || carrera.lat === null || carrera.lon === null) {
    r.sinCoordenadas++;
    return;
  }
  const lo = await dep.leerLoEntregado(f.id).catch(() => null);
  if (!lo) {
    r.sinLoEntregado++;
    return;
  }
  const e: EntradasDelInforme = lo.estructura.entradas ?? f.entradas ?? { respuestas: {} };
  const respuestas = e.respuestas ?? {};
  const generico = f.tipo === "guia" || e.alcance === "generico";

  // 2. Su ventana y la previsión de esas horas.
  const ventana = generico ? null : suVentana(lo.estructura.cifras?.plan);
  const fecha = carrera.fecha ?? f.fecha_carrera;
  const objetivo = typeof respuestas.tiempo_objetivo_min === "number" ? respuestas.tiempo_objetivo_min : null;
  const pedir = ventanaParaPedir(ventana, carrera, objetivo);
  // Que la previsión FALLE (Open-Meteo caído) no es que no la haya: se registra y cuenta como fallo (02 M4).
  const previsionFallida: { error: unknown } = { error: null };
  const prevision = fecha
    ? await dep.prevision({ lat: carrera.lat, lon: carrera.lon, fecha, ...pedir }).catch((err: unknown) => {
        previsionFallida.error = err ?? new Error("previsión: fallo sin detalle");
        return null;
      })
    : null;
  if (previsionFallida.error) {
    registrarError("preparar_carrera.d2_prevision", previsionFallida.error, { contexto: { informe: f.id } });
    r.fallidos++;
    return;
  }
  if (!prevision) {
    r.sinPrevision++;
    return;
  }

  // 3. El motor por reglas (sin IA) y la prosa aprobada encima.
  const entorno = await leerEntornoDeLaCarrera(dep.cliente, carrera.id);
  const productos = generico ? null : await leerProductosDelInforme(dep.cliente, respuestas, carrera);
  if (productos && !productos.ok) throw new Error("productos: no se pudieron leer");
  const entradas: EntradasDelMotor = {
    carrera,
    alcance: generico ? "generico" : "personal",
    respuestas: generico ? {} : respuestas,
    adulto: generico ? null : typeof e.atleta?.adulto === "boolean" ? e.atleta.adulto : null,
    parametros: e.parametros ?? null,
    prevision,
    entorno: entorno.ok ? entorno.datos : null,
    entornoAnterior: e.entorno ?? null,
    hoy,
    productos: productos?.ok ? productos.datos : [],
  };
  const porReglas = prepararPorReglas(entradas);
  const conLaAprobada = { ...porReglas, secciones: conLaProsaAprobada(porReglas.secciones, lo.estructura.secciones, marcadoresDe(lo.estructura), marcadoresDe(porReglas)) };

  // 4. Frente a lo entregado.
  const c = frenteALoEntregadoDe(conLaAprobada, lo, () => lo.estructura);
  const resumen = resumenDeLaPrevision({
    dias: toca.dias,
    ventana,
    antes: { clima: lo.estructura.cifras?.clima ?? lo.estructura.entradas.clima, cifras: lo.estructura.cifras },
    ahora: { clima: c.nueva.cifras.clima ?? prevision, cifras: c.nueva.cifras },
    cambios: c.cambios,
    motivos: c.motivos,
    ritmoMinimoS: parametrosCon(e.parametros).R10.d2_ritmo_minimo_s.valor,
    ritmoMinimoSKm: parametrosCon(e.parametros).R10.d2_ritmo_tramo_minimo_s_km.valor,
  });
  const contenido: ContenidoDeLaPrevision = {
    fecha_carrera: fecha!,
    dias_antes: toca.dias,
    clima: prevision,
    estructura: {
      entradas: c.nueva.entradas,
      entradas_ia: c.nueva.entradas_ia,
      cifras: c.nueva.cifras,
      secciones: c.nueva.secciones.map((s) => ({ ...s, visible: s.visible !== false })),
      reglas_version: REGLAS_VERSION,
      motor_version: c.nueva.entradas.motor_version ?? MOTOR_VERSION,
    },
    cambios: c.cambios,
    conflictos: c.arrastre?.conflictos.map((x) => x.id) ?? [],
    resumen,
    tipo: resumen.tipo,
    consultado_at: prevision.consultado_at,
  };

  // 5. La foto, si merece guardarse.
  const guardar = debeGuardarse(f.ultima, resumen.tipo);
  if (dep.seco) r.seco!.push({ informe: f.id, base_version: f.version, contenido, guardaria: guardar });
  if (!guardar) {
    r.sinNovedad++;
    return;
  }
  if (!dep.seco) {
    const g = await rpc(RPC_PREVISION.guardar, { p_secreto: dep.secreto, p_informe_id: f.id, p_base_version: f.version, p_contenido: contenido });
    if (g.error) throw new Error(`guardar: ${g.error.code ?? ""} ${g.error.message}`);
  }
  r.guardadas++;
  if (resumen.tipo === "solo_tiempo") r.soloTiempo++;
  else if (resumen.tipo === "cambia_consejo") r.cambiaConsejo++;
  else r.revisar++;
  console.info(
    JSON.stringify({
      event: "preparar_carrera.prevision_d2",
      informe: f.id,
      base: f.version,
      dias: toca.dias,
      tipo: resumen.tipo,
      motivos: resumen.motivos,
      consejos: resumen.consejos.map((x) => x.aviso ?? x.clave),
      horas: resumen.ahora?.horas ?? 0,
      seco: dep.seco === true,
    }),
  );
}
