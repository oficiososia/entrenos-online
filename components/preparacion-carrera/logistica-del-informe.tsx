/** @jsxRuntime automatic */
/**
 * LO QUE AÑADE LA LOGÍSTICA AMPLIADA (29-nov; MAPA-RECORRIDO.md §8 y la forma en
 * `lib/preparacion-carrera/logistica.ts`): las oleadas de la salida, los puntos de
 * encuentro y los HECHOS con su fuente de tres momentos — llegar a la salida, bolsas y
 * cajones, tras la meta —. Cada hecho, con nuestras palabras y su enlace; lo que la
 * organización no publica no sale (sin dato, sin fila).
 *
 * Estilos en línea y la letra de la página, sin clases de nadie (como
 * `mapa-de-la-carrera.tsx`): lo pintan el A4 del entrenador (`informe-carrera.tsx`) y
 * Nexo (`informe-impreso-bloques.tsx`, y su copia en la revisión).
 *
 * ESPEJO idéntico en entrenos-atleta (el original es este).
 */
import type { HechoDeLogistica, Logistica } from "@/lib/preparacion-carrera/logistica";

const TINTA = "#121a26";
const GRIS = "#5b6270";
const TITULO_DEL_BLOQUE = { llegada: "Llegar a la salida", antes_de_salir: "Bolsas y cajones", tras_la_meta: "Tras la meta" } as const;

const dominio = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "fuente";
  }
};
/** «2:49:59» → «2:49:59»; la oleada sin tope de abajo o de arriba, «menos de» / «más de». */
const marcaDe = (o: { marca_desde: string | null; marca_hasta: string | null }) =>
  o.marca_desde && o.marca_hasta ? `${o.marca_desde} – ${o.marca_hasta}` : o.marca_hasta ? `hasta ${o.marca_hasta}` : o.marca_desde ? `desde ${o.marca_desde}` : "—";

/** ¿Hay algo de la logística ampliada que pintar? */
export const hayLogisticaAmpliada = (l: Logistica | null | undefined): boolean =>
  !!l && ((l.cajones?.oleadas?.length ?? 0) > 0 || (l.encuentro?.puntos.length ?? 0) > 0 || !!l.llegada || !!l.antes_de_salir || !!l.tras_la_meta);

function Hechos({ titulo, hechos }: { titulo: string; hechos: readonly HechoDeLogistica[] }) {
  return (
    <div style={{ display: "grid", gap: 3, breakInside: "avoid" }}>
      <strong style={{ fontSize: 11.5, color: TINTA }}>{titulo}</strong>
      <ul style={{ margin: 0, paddingLeft: 16, display: "grid", gap: 2, fontSize: 11, lineHeight: 1.4, color: TINTA }}>
        {hechos.map((h, i) => (
          <li key={i}>
            {h.texto}{" "}
            <a href={h.url} style={{ color: GRIS, fontSize: 9.5, whiteSpace: "nowrap" }}>
              ({dominio(h.url)})
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function LogisticaDelInforme({ logistica: l, className }: { logistica: Logistica | null | undefined; className?: string }) {
  if (!l || !hayLogisticaAmpliada(l)) return null;
  const oleadas = l.cajones?.oleadas ?? [];
  const celda = { padding: "2px 6px", borderBottom: "1px solid #e2ded5", textAlign: "left" as const, whiteSpace: "nowrap" as const };
  return (
    <div className={className} style={{ display: "grid", gap: 10, minWidth: 0 }}>
      {l.llegada ? <Hechos titulo={TITULO_DEL_BLOQUE.llegada} hechos={l.llegada.hechos} /> : null}
      {l.antes_de_salir ? <Hechos titulo={TITULO_DEL_BLOQUE.antes_de_salir} hechos={l.antes_de_salir.hechos} /> : null}
      {oleadas.length > 0 ? (
        <div style={{ display: "grid", gap: 3, breakInside: "avoid" }}>
          <strong style={{ fontSize: 11.5, color: TINTA }}>
            Oleadas{l.cajones?.abre ? ` · los cajones abren a las ${l.cajones.abre}` : ""}
          </strong>
          <table style={{ borderCollapse: "collapse", fontSize: 10.5, color: TINTA, fontVariantNumeric: "tabular-nums" }}>
            <thead>
              <tr style={{ color: GRIS }}>
                <th style={celda}>Oleada</th>
                <th style={celda}>Sale</th>
                <th style={celda}>Marca acreditada</th>
              </tr>
            </thead>
            <tbody>
              {oleadas.map((o) => (
                <tr key={o.n}>
                  <td style={celda}>{o.n}</td>
                  <td style={celda}>{o.hora}</td>
                  <td style={celda}>{marcaDe(o)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {l.cajones?.url ? (
            <a href={l.cajones.url} style={{ color: GRIS, fontSize: 9.5 }}>
              Fuente: {dominio(l.cajones.url)}
            </a>
          ) : null}
        </div>
      ) : null}
      {l.tras_la_meta ? <Hechos titulo={TITULO_DEL_BLOQUE.tras_la_meta} hechos={l.tras_la_meta.hechos} /> : null}
      {l.encuentro && l.encuentro.puntos.length > 0 ? (
        <div style={{ display: "grid", gap: 3, breakInside: "avoid" }}>
          <strong style={{ fontSize: 11.5, color: TINTA }}>Puntos de encuentro</strong>
          <ul style={{ margin: 0, paddingLeft: 16, display: "grid", gap: 2, fontSize: 11, lineHeight: 1.4, color: TINTA }}>
            {l.encuentro.puntos.map((p) => (
              <li key={p.nombre}>
                <strong>{p.nombre}</strong> · {p.lugar}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
