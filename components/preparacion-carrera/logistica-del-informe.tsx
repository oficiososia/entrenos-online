/** @jsxRuntime automatic */
/**
 * LA LOGÍSTICA DEL INFORME, EN UN SOLO SITIO (juicio de calidad 29-nov, backlog #2:
 * el A4 solo pintaba la «ampliada» y, sin oleadas ni hechos, nada; Nexo pintaba
 * además su tabla básica: dos renderizadores con distinto contenido). La pintan
 * el A4 del entrenador (`informe-carrera.tsx`, `case "logistica"`) y Nexo
 * (`informe-impreso-bloques.tsx`, `BloqueLogistica`, y su copia en la revisión),
 * con el MISMO contenido y en este orden:
 *   1. la tabla Qué · Dónde · Cuándo de la ficha (`carrera.logistica`): salida,
 *      meta, dorsal, feria, consigna, cajones y transporte;
 *   2. lo ampliado (MAPA-RECORRIDO.md §8, `lib/preparacion-carrera/logistica.ts`):
 *      llegar a la salida, bolsas y cajones, las oleadas, tras la meta y los
 *      puntos de encuentro, cada hecho con nuestras palabras y su enlace;
 *   3. «Cómo llegar a la salida»: las estaciones y los aparcamientos del entorno
 *      (OpenStreetMap, leído al generar), con su atribución;
 *   4. «Desde tu hotel» (si la persona lo dio: `entorno.hotel`,
 *      lib/preparacion-carrera/hotel/hotel-del-informe.ts): la salida, la
 *      consigna y la meta por calles, andando y trotando a su ritmo de
 *      calentamiento, y los supermercados (y una farmacia) más cercanos con lo
 *      que abren la víspera y el día D. Calculado al generar, nada al pintar;
 *   5. de dónde sale (los dominios de la organización y OSM).
 * Lo que la organización no publica no sale (sin dato, sin fila).
 *
 * Cada sitio público lleva su enlace a Google Maps (`EnlaceAlMapa`; qué se
 * enlaza y cómo, en `lib/preparacion-carrera/enlace-al-mapa.ts`): «Cómo llegar»
 * a la salida, la meta, la consigna, los cajones, los puntos de encuentro y los
 * destinos «desde tu hotel»; «Mapa» del dorsal, la feria, las estaciones, los
 * aparcamientos y las tiendas. El hotel de la persona, NUNCA en una URL.
 *
 * Estilos en línea y la letra de la página (como `mapa-de-la-carrera.tsx`); quien
 * tenga su tabla (Nexo, con su CSS de módulo) la pasa en `claseDeTabla`.
 *
 * ESPEJO idéntico en entrenos-atleta (el original es este).
 */
import type { CSSProperties, ReactNode } from "react";

import { enlacesDeLaLogistica, enlaceDelSitio, type EnlaceAlMapa as Enlace } from "@/lib/preparacion-carrera/enlace-al-mapa";
import { ATRIBUCION_OSM, cabeceraDeDistancia, delTipo, distanciaEnLaTabla, URL_ATRIBUCION_OSM, urlOsm, type EntornoDelInforme, type LugarDelEntorno } from "@/lib/preparacion-carrera/entorno-del-informe";
import { columnasDeLosDias, filasDeLasTiendas, filasDeLosTrayectos, fraseDelTrote, hayHotelQuePintar, type HotelDelInforme } from "@/lib/preparacion-carrera/hotel/hotel-del-informe";
import { horarioDelDia, type HechoDeLogistica, type Logistica } from "@/lib/preparacion-carrera/logistica";
import type { FotoDeLaCarrera } from "@/lib/preparacion-carrera/modelo";

import { EnlaceAlMapa } from "./enlace-al-mapa";

const TINTA = "#121a26";
const GRIS = "#5b6270";
const TITULO_DEL_BLOQUE = { llegada: "Llegar a la salida", antes_de_salir: "Bolsas y cajones", tras_la_meta: "Tras la meta" } as const;
const NOMBRE_DEL_TIPO: Partial<Record<LugarDelEntorno["tipo"], string>> = { estacion: "Estación", aparcamiento: "Aparcamiento" };

const dominio = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "fuente";
  }
};
/** La marca de una oleada: «3:56:00 – 4:09:59»; sin tope de abajo o de arriba, «hasta …» / «desde …». También la tabla de oleadas de la guía. */
export const marcaDeLaOleada = (o: { marca_desde: string | null; marca_hasta: string | null }) =>
  o.marca_desde && o.marca_hasta ? `${o.marca_desde} – ${o.marca_hasta}` : o.marca_hasta ? `hasta ${o.marca_hasta}` : o.marca_desde ? `desde ${o.marca_desde}` : "—";

const DIA_CORTO = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
/** «2027-02-20» → «Sáb 20». */
function diaCorto(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return `${DIA_CORTO[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d}`;
}

/** Lo que la logística necesita de la foto de la carrera. */
export type CarreraDeLaLogistica = Pick<FotoDeLaCarrera, "logistica" | "hora_salida"> & { fuentes?: FotoDeLaCarrera["fuentes"]; ciudad?: FotoDeLaCarrera["ciudad"] };

/** Una fila de la tabla Qué · Dónde · Cuándo (texto plano: la prueban sin pintar). */
export interface FilaDeLaLogistica {
  que: string;
  donde: string;
  cuando: string;
  url: string | null;
  /** El sitio en Google Maps («Cómo llegar» o «Mapa»); `null` si no se sabe dónde es. */
  mapa: Enlace | null;
}

/** La tabla Qué · Dónde · Cuándo de la ficha. Sin dato, sin fila. */
export function filasDeLaLogistica(carrera: CarreraDeLaLogistica): FilaDeLaLogistica[] {
  const l: Logistica | null = carrera.logistica ?? null;
  const filas: FilaDeLaLogistica[] = [];
  if (!l) return filas;
  const mapa = enlacesDeLaLogistica(l, carrera.ciudad);
  if (l.salida?.lugar) filas.push({ que: "Salida", donde: l.salida.lugar, cuando: carrera.hora_salida ?? "—", url: carrera.fuentes?.["salida_hora"] ?? null, mapa: mapa.salida });
  if (l.meta?.lugar) filas.push({ que: "Meta", donde: l.meta.lugar, cuando: "—", url: null, mapa: mapa.meta });
  if (l.dorsal) {
    filas.push({
      que: "Dorsal",
      donde: [l.dorsal.lugar, l.dorsal.direccion].filter(Boolean).join(" · ") || "—",
      cuando: l.dorsal.dias.length > 0 ? l.dorsal.dias.map((d) => `${diaCorto(d.fecha)} ${horarioDelDia(d)}`).join(" · ") : "sin horario publicado",
      url: l.dorsal.url,
      mapa: mapa.dorsal,
    });
  }
  if (l.feria) filas.push({ que: "Feria", donde: [l.feria.nombre, l.feria.lugar].filter(Boolean).join(" · ") || "—", cuando: "—", url: l.feria.url, mapa: mapa.feria });
  if (l.consigna) {
    const servicio = l.consigna.abre && l.consigna.hasta ? `abre ${l.consigna.abre}–${l.consigna.hasta}` : l.consigna.abre ? `abre ${l.consigna.abre}` : null;
    const cuando = [servicio, l.consigna.cierre ? `cierra ${l.consigna.cierre}` : null].filter(Boolean).join(" · ") || "sin hora publicada";
    filas.push({ que: "Consigna", donde: l.consigna.lugar ?? "—", cuando, url: l.consigna.url, mapa: mapa.consigna });
  }
  if (l.cajones) {
    const cuando = [l.cajones.abre ? `abren ${l.cajones.abre}` : null, l.cajones.cierre ? `cierran ${l.cajones.cierre}` : null].filter(Boolean).join(" · ") || "sin hora publicada";
    filas.push({ que: "Cajones", donde: l.cajones.lugar ?? "—", cuando, url: l.cajones.url, mapa: mapa.cajones });
  }
  if (l.transporte?.nota) filas.push({ que: "Transporte", donde: l.transporte.nota, cuando: "—", url: l.transporte.url, mapa: null });
  return filas;
}

/** Las estaciones y los aparcamientos del entorno: «Cómo llegar a la salida». */
export const lugaresParaLlegar = (entorno: EntornoDelInforme | null | undefined): LugarDelEntorno[] => [...delTipo(entorno, "estacion"), ...delTipo(entorno, "aparcamiento")];

/** ¿Hay algo de la logística ampliada que pintar? */
export const hayLogisticaAmpliada = (l: Logistica | null | undefined): boolean =>
  !!l && ((l.cajones?.oleadas?.length ?? 0) > 0 || (l.encuentro?.puntos.length ?? 0) > 0 || !!l.llegada || !!l.antes_de_salir || !!l.tras_la_meta);

/** «Mi hotel», si lo hay y tiene forma. */
export const hotelDeLaLogistica = (entorno: EntornoDelInforme | null | undefined): HotelDelInforme | null => (hayHotelQuePintar(entorno?.hotel) ? entorno!.hotel! : null);

/** ¿Pinta algo la logística? (La sección no sale vacía.) */
export const hayLogisticaQuePintar = (carrera: CarreraDeLaLogistica, entorno: EntornoDelInforme | null | undefined): boolean =>
  filasDeLaLogistica(carrera).length > 0 || hayLogisticaAmpliada(carrera.logistica) || lugaresParaLlegar(entorno).length > 0 || hotelDeLaLogistica(entorno) !== null;

/** Los dominios de donde sale (la organización), sin repetir. */
export function fuentesDeLaLogistica(l: Logistica | null | undefined): string[] {
  if (!l) return [];
  const urls = [l.dorsal?.url, l.feria?.url, l.consigna?.url, l.cajones?.url, l.transporte?.url, l.encuentro?.url];
  return [...new Set(urls.filter((x): x is string => !!x).map(dominio))];
}

const TITULO: CSSProperties = { fontSize: 11.5, color: TINTA };
const LISTA: CSSProperties = { margin: 0, paddingLeft: 16, display: "grid", gap: 2, fontSize: 11, lineHeight: 1.4, color: TINTA };
const BLOQUE: CSSProperties = { display: "grid", gap: 3, breakInside: "avoid" };
const CELDA: CSSProperties = { padding: "3px 6px", borderBottom: "1px solid #e2ded5", textAlign: "left", verticalAlign: "top" };
const FUENTE: CSSProperties = { color: GRIS, fontSize: 9.5 };

const Enlazado = ({ url, children }: { url: string | null | undefined; children: ReactNode }) => (url ? <a href={url}>{children}</a> : <>{children}</>);

function Hechos({ titulo, hechos }: { titulo: string; hechos: readonly HechoDeLogistica[] }) {
  return (
    <div style={BLOQUE}>
      <strong style={TITULO}>{titulo}</strong>
      <ul style={LISTA}>
        {hechos.map((h, i) => (
          <li key={i}>
            {h.texto}{" "}
            <a href={h.url} style={{ ...FUENTE, whiteSpace: "nowrap" }}>
              ({dominio(h.url)})
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Una tabla: con la clase de quien la pinta (Nexo) o, sin ella, con estilos en
 * línea (el A4). No se parte si cabe en una hoja; si se parte, repite la cabecera.
 */
function Tabla({ clase, titulo, columnas, filas }: { clase?: string; titulo?: string; columnas: readonly string[]; filas: ReadonlyArray<readonly ReactNode[]> }) {
  const celda = clase ? undefined : CELDA;
  return (
    <table
      className={clase}
      style={clase ? { breakInside: "avoid" } : { borderCollapse: "collapse", width: "100%", fontSize: 11, lineHeight: 1.4, color: TINTA, breakInside: "avoid" }}
    >
      {titulo ? <caption style={clase ? undefined : { ...TITULO, textAlign: "left", fontWeight: 800, paddingBottom: 3 }}>{titulo}</caption> : null}
      <thead style={{ display: "table-header-group" }}>
        <tr style={clase ? undefined : { color: GRIS }}>
          {columnas.map((c) => (
            <th key={c} scope="col" style={celda}>
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {filas.map((f, i) => (
          <tr key={i} style={{ breakInside: "avoid" }}>
            {f.map((x, j) =>
              j === 0 ? (
                <th key={j} scope="row" style={clase ? undefined : { ...CELDA, fontWeight: 700 }}>
                  {x}
                </th>
              ) : (
                <td key={j} style={celda}>
                  {x}
                </td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** «Desde tu hotel»: los trayectos (con la frase del trote) y las tiendas. */
function DesdeTuHotel({ hotel, fecha, clase }: { hotel: HotelDelInforme; fecha: string | null | undefined; clase?: string }) {
  const trayectos = filasDeLosTrayectos(hotel);
  const conTrote = trayectos.some((f) => f.trotando !== null);
  const frase = fraseDelTrote(hotel);
  const tiendas = filasDeLasTiendas(hotel, fecha);
  const dias = columnasDeLosDias(fecha);
  return (
    <div style={{ display: "grid", gap: 6, minWidth: 0 }} data-bloque="hotel">
      {trayectos.length > 0 ? (
        <div style={BLOQUE}>
          <Tabla
            clase={clase}
            titulo="Desde tu hotel"
            columnas={["Hasta", "Distancia", "Andando", ...(conTrote ? ["Trotando"] : [])]}
            filas={trayectos.map((f) => [
              <>
                {f.que}
                <EnlaceAlMapa enlace={f.mapa} nombre={f.que} />
              </>,
              f.distancia,
              f.andando,
              ...(conTrote ? [f.trotando ?? "—"] : []),
            ])}
          />
          {frase ? <p style={{ margin: 0, fontSize: 11, lineHeight: 1.4, color: TINTA }}>{frase}</p> : null}
        </div>
      ) : null}
      {tiendas.length > 0 ? (
        <Tabla
          clase={clase}
          titulo={trayectos.length > 0 ? "Para comprar cerca del hotel" : "Cerca de tu hotel"}
          columnas={["Tienda", "Andando", ...dias.map((d) => d.titulo)]}
          filas={tiendas.map((f) => [
            <>
              <Enlazado url={f.url}>{f.que === "Farmacia" && !/farm/i.test(f.nombre) ? `${f.nombre} (farmacia)` : f.nombre}</Enlazado>
              <EnlaceAlMapa enlace={f.mapa} nombre={f.nombre} />
            </>,
            f.andando,
            ...f.dias,
          ])}
        />
      ) : null}
    </div>
  );
}

export function LogisticaDelInforme({
  carrera,
  entorno,
  className,
  claseDeTabla,
}: {
  carrera: CarreraDeLaLogistica;
  entorno: EntornoDelInforme | null | undefined;
  className?: string;
  /** La clase de las tablas de quien la pinta (Nexo); sin ella, estilos en línea. */
  claseDeTabla?: string;
}) {
  if (!hayLogisticaQuePintar(carrera, entorno)) return null;
  const l = carrera.logistica ?? null;
  const filas = filasDeLaLogistica(carrera);
  const oleadas = l?.cajones?.oleadas ?? [];
  const llegar = lugaresParaLlegar(entorno);
  const hotel = hotelDeLaLogistica(entorno);
  const conOsm = llegar.length > 0 || hotel !== null;
  const fuentes = fuentesDeLaLogistica(l);
  const mapa = enlacesDeLaLogistica(l, carrera.ciudad);
  return (
    <div className={className} style={{ display: "grid", gap: 12, minWidth: 0 }} data-bloque="logistica">
      {filas.length > 0 ? (
        <Tabla
          clase={claseDeTabla}
          columnas={["Qué", "Dónde", "Cuándo"]}
          filas={filas.map((f) => [
            <Enlazado key="q" url={f.url}>
              {f.que}
            </Enlazado>,
            <>
              {f.donde}
              <EnlaceAlMapa enlace={f.mapa} nombre={f.que} />
            </>,
            f.cuando,
          ])}
        />
      ) : null}
      {l?.llegada ? <Hechos titulo={TITULO_DEL_BLOQUE.llegada} hechos={l.llegada.hechos} /> : null}
      {l?.antes_de_salir ? <Hechos titulo={TITULO_DEL_BLOQUE.antes_de_salir} hechos={l.antes_de_salir.hechos} /> : null}
      {oleadas.length > 0 ? (
        <div style={BLOQUE}>
          <Tabla
            clase={claseDeTabla}
            titulo={`Oleadas${l?.cajones?.abre ? ` · los cajones abren a las ${l.cajones.abre}` : ""}`}
            columnas={["Oleada", "Sale", "Marca acreditada"]}
            filas={oleadas.map((o) => [String(o.n), o.hora, marcaDeLaOleada(o)])}
          />
          {l?.cajones?.url ? (
            <a href={l.cajones.url} style={FUENTE}>
              Fuente: {dominio(l.cajones.url)}
            </a>
          ) : null}
        </div>
      ) : null}
      {l?.tras_la_meta ? <Hechos titulo={TITULO_DEL_BLOQUE.tras_la_meta} hechos={l.tras_la_meta.hechos} /> : null}
      {l?.encuentro && l.encuentro.puntos.length > 0 ? (
        <div style={BLOQUE}>
          <strong style={TITULO}>Puntos de encuentro</strong>
          <ul style={LISTA}>
            {l.encuentro.puntos.map((p) => (
              <li key={p.nombre}>
                <strong>{p.nombre}</strong> · {p.lugar}
                <EnlaceAlMapa enlace={mapa.encuentro[p.nombre]} nombre={`Punto de encuentro ${p.nombre}`} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {llegar.length > 0 ? (
        <Tabla
          clase={claseDeTabla}
          titulo="Cómo llegar a la salida"
          columnas={["Qué", "Nombre", cabeceraDeDistancia(entorno?.referencia)]}
          filas={llegar.map((x) => [
            NOMBRE_DEL_TIPO[x.tipo] ?? x.tipo,
            <>
              <Enlazado url={x.datos.web ?? urlOsm(x)}>{x.nombre}</Enlazado>
              <EnlaceAlMapa enlace={enlaceDelSitio(x)} nombre={x.nombre} />
            </>,
            distanciaEnLaTabla(x, entorno?.referencia),
          ])}
        />
      ) : null}
      {hotel ? <DesdeTuHotel hotel={hotel} fecha={entorno?.fecha} clase={claseDeTabla} /> : null}
      {fuentes.length > 0 || conOsm ? (
        <p style={{ ...FUENTE, margin: 0 }}>
          {fuentes.length > 0 ? `Fuente: ${fuentes.join(" · ")}` : null}
          {fuentes.length > 0 && conOsm ? " · " : null}
          {conOsm ? (
            <a href={URL_ATRIBUCION_OSM} style={FUENTE}>
              {ATRIBUCION_OSM}
            </a>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
