/**
 * Los GRUPOS en la bandeja `/mensajes` del entrenador: una fila por grupo
 * suyo con su último mensaje y cuántos le quedan por leer (spec
 * `docs/specs/grupo-chat/DISENO.md` §2.2: van arriba en la misma lista, no en
 * una pantalla nueva). Con la sesión del entrenador; fail-soft: sin la
 * migración aplicada, `no_activado` (la bandeja sigue con los atletas).
 *
 * Solo de la app del entrenador. La llama `app/(app)/mensajes/page.tsx`.
 */

import { leerNoLeidosDelChat, leerPaginaDelChat, type ClienteDelChat, type LecturaDelChat } from "@/lib/grupo-chat/lecturas";

export interface GrupoDeLaBandeja {
  groupId: string;
  nombre: string;
  noLeidos: number;
  ultimo: { texto: string; autor: string | null; creadoEn: string } | null;
}

export interface ClienteDeLaBandeja extends Pick<ClienteDelChat, "rpc"> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from(table: string): any;
}

export async function leerGruposDeLaBandeja(supabase: ClienteDeLaBandeja, coachId: string): Promise<LecturaDelChat<GrupoDeLaBandeja[]>> {
  const { data, error } = await supabase.from("athlete_groups").select("id, name").eq("coach_id", coachId).order("name");
  if (error) return { estado: "error", mensaje: "No se han podido leer los grupos." };
  const grupos = (data ?? []) as { id: string; name: string }[];
  if (grupos.length === 0) return { estado: "ok", datos: [] };
  const noLeidos = await leerNoLeidosDelChat(supabase);
  if (noLeidos.estado === "no_activado") return noLeidos;
  const ultimos = await Promise.all(grupos.map((g) => leerPaginaDelChat(supabase, g.id, null, 1)));
  return {
    estado: "ok",
    datos: grupos.map((g, i) => {
      const u = ultimos[i];
      const m = u?.estado === "ok" ? u.datos[0] : undefined;
      return {
        groupId: g.id,
        nombre: g.name,
        noLeidos: noLeidos.estado === "ok" ? (noLeidos.datos.get(g.id) ?? 0) : 0,
        ultimo: m
          ? {
              texto: m.borradoEn ? "Mensaje borrado" : m.cuerpo || (m.adjuntoPath ? "Foto" : ""),
              autor: m.tipo === "sistema" ? null : m.esMio ? "Tú" : m.autorNombre,
              creadoEn: m.creadoEn,
            }
          : null,
      };
    }),
  };
}
