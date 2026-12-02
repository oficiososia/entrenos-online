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
  return { slug: r.slug, encendido: r.encendido === true, nombre: nombre || null };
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
