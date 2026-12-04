/**
 * EL FORMULARIO PÚBLICO DE UN ENTRENADOR, visto desde su app: su dirección
 * corta en Nexo («borja», `/preparar/<entrenador>/<carrera>`) y si está
 * encendido (la migración 49: `formularios_publicos`, que solo cambia el dueño;
 * encendido = su interruptor, rol de entrenador y el encargo vigente) y el
 * nombre con el que lo firma (la 50; lo devuelve la 51). Con eso se arma el
 * enlace del cierre de la guía y el nombre que la presenta. Sin dirección o apagado, NINGÚN
 * enlace: nunca uno roto ni inventado.
 *
 * Lo llaman `guia-de-la-version.ts` (la guía en la app, con la sesión del
 * entrenador) y `scripts/guia-carrera/generar.ts` (`--formulario`, con la
 * clave de servicio). Sin `server-only`: el script también lo importa.
 */
import { enlaceDelFormulario } from "./guia-textos";
import { FORMA_DEL_ENTRENADOR, RPC_PREPARAR, rutaDelFormularioPublico } from "./modelo";

export interface FormularioDelEntrenador {
  /** La dirección («borja»). */
  slug: string;
  /** Si la página de Nexo lo enseña ahora (si no, da 404). */
  encendido: boolean;
  /** El nombre con el que firma su formulario (`formularios_publicos.nombre`, la 50; lo da la 51). null si no tiene o la base aún no lo da: la guía cae al perfil. */
  nombre: string | null;
  /**
   * (52) «Generar y entregar al recibir»: su interruptor, cuántas se han
   * generado solas hoy y el tope del día. Sin la 52 en la base, no viene: la
   * pantalla no enseña el interruptor.
   */
  alRecibir?: EntregaAlRecibir;
}

/** (52) El interruptor «Generar y entregar al recibir» de un entrenador, con la cuenta de hoy y su tope. */
export interface EntregaAlRecibir {
  /** (55) El EFECTIVO: el suyo o, si nunca lo ha tocado, el general del dueño. */
  activo: boolean;
  hoy: number;
  tope: number;
  /** (55) Encendido por el interruptor general (él no lo ha tocado). Sin la 55, no viene. */
  general?: boolean;
  /** (55) Minutos entre la petición y la entrega. Sin la 55, no viene (al momento). */
  retrasoMin?: number;
}

/** (52) Lo de la base → `EntregaAlRecibir`; null si no tiene la forma. Puro. */
export function entregaAlRecibirDe(
  v: unknown,
  claves: { activo: string; hoy: string; tope: string; general?: string; retraso?: string } = { activo: "entregar_al_recibir", hoy: "automaticas_hoy", tope: "tope_automaticas", general: "entrega_general", retraso: "retraso_min" },
): EntregaAlRecibir | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  const n = (x: unknown) => (typeof x === "number" && Number.isInteger(x) && x >= 0 ? x : null);
  const hoy = n(r[claves.hoy]);
  const tope = n(r[claves.tope]);
  if (typeof r[claves.activo] !== "boolean" || hoy === null || tope === null) return null;
  const retraso = claves.retraso ? n(r[claves.retraso]) : null;
  const general = claves.general ? r[claves.general] : undefined;
  return {
    activo: r[claves.activo] as boolean,
    hoy,
    tope,
    ...(typeof general === "boolean" ? { general } : {}),
    ...(retraso !== null ? { retrasoMin: retraso } : {}),
  };
}

export interface ClienteConRpc {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
}

/** Lo que devuelve la base, con tolerancia: lo que no tiene forma, null. Puro. */
export function formularioDeFila(v: unknown): FormularioDelEntrenador | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  if (typeof r.slug !== "string" || !FORMA_DEL_ENTRENADOR.test(r.slug)) return null;
  const nombre = typeof r.nombre === "string" ? r.nombre.trim() : "";
  const alRecibir = entregaAlRecibirDe(r);
  return { slug: r.slug, encendido: r.encendido === true, nombre: nombre || null, ...(alRecibir ? { alRecibir } : {}) };
}

/**
 * El formulario de ese entrenador (con sesión, solo el suyo: la base se niega
 * con otro). null si no tiene, si no hay entrenador o si la llamada falla
 * (p. ej. la base aún sin la 49): entonces la guía va sin enlace.
 */
export async function leerFormularioDelEntrenador(cliente: ClienteConRpc, coachId: string | null | undefined): Promise<FormularioDelEntrenador | null> {
  if (!coachId) return null;
  const { data, error } = await cliente.rpc(RPC_PREPARAR.formularioDelEntrenador, { p_coach: coachId });
  if (error) {
    console.error("[preparacion.formulario_del_entrenador]", error.code ?? "");
    return null;
  }
  return formularioDeFila(data);
}

/**
 * El enlace del formulario para una carrera (`https://<nexo>/preparar/borja/maraton-valencia`),
 * solo si está ENCENDIDO y la base de Nexo es un `https://` de verdad; si no, null. Puro.
 */
export function enlaceDelFormularioPublico(
  base: string | null | undefined,
  formulario: FormularioDelEntrenador | null,
  clave: string | null | undefined,
): string | null {
  if (!formulario?.encendido || !base) return null;
  const ruta = rutaDelFormularioPublico(formulario.slug, clave);
  return ruta ? enlaceDelFormulario(`${base.trim().replace(/\/+$/, "")}${ruta}`) : null;
}

/** (52) La RPC con la que el entrenador lee o cambia SU interruptor (`formulario_publico_entregar_al_recibir`). */
export const RPC_ENTREGA_AL_RECIBIR = "formulario_publico_entregar_al_recibir";

/**
 * (52) Enciende o apaga SU «Generar y entregar al recibir» (con su sesión: la
 * base solo deja el suyo). null si no tiene formulario o la base no la tiene.
 */
export async function cambiarEntregaAlRecibir(cliente: ClienteConRpc, activar: boolean): Promise<EntregaAlRecibir | null> {
  const { data, error } = await cliente.rpc(RPC_ENTREGA_AL_RECIBIR, { p_activar: activar });
  if (error) {
    console.error("[preparacion.entrega_al_recibir]", error.code ?? "");
    return null;
  }
  return entregaAlRecibirDe(data, { activo: "entregar_al_recibir", hoy: "hoy", tope: "tope", general: "general", retraso: "retraso_min" });
}
