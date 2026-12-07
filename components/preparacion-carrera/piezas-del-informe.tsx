/** @jsxRuntime automatic */
/**
 * LAS PIEZAS DEL INFORME PERSONAL EN PAPEL (`informe-carrera.tsx`): la
 * portada con la foto (`PortadaDeCarrera`), el logotipo (`LogoNexo`), el
 * crédito de una foto (`CreditoDeFoto`), las cabeceras numeradas
 * (`Cabecera`), la previsión hora a hora (`TablaDeHoras`), los puestos por
 * tramo (`TablaDeAvituallamientos`), la línea de tiempo (`LineaDeTiempo`) y
 * lo de alrededor de la salida (`Alrededores`: dormir, comprar, salud, el día
 * antes y qué ver, de OpenStreetMap). La lista de material para tachar es
 * `material-para-tachar.tsx`; la mañana del día D, `manana-del-dia-d.tsx`.
 *
 * Nacieron en la guía (`guia-carrera.tsx`) y aquí son COPIA PROPIA del pintor
 * personal (decisión del dueño, 6-dic: dos pintores separados), para que el
 * informe no arrastre la guía: este fichero, `informe-carrera.tsx` e
 * `informe-carrera.css` se copian tal cual a la app del atleta. Mismas
 * clases que en la guía; su CSS, en `informe-carrera.css`. Lo puro que
 * comparten los dos pintores vive en `lib/` (las filas del día D, en
 * `lib/preparacion-carrera/linea-del-dia-d.ts`). «Alrededores» viene del
 * informe de Nexo que se retiró (`BloqueEntorno`, 6-dic): mismas tablas y
 * textos, con los del papel (`tomas-tabla`) y sus celdas etiquetadas
 * (`data-etiqueta`) para apilarse en estrecho. «Tu plan de ritmo» sobre su gráfica
 * (`RitmoEnCifras`, 6-dic): las cifras grandes, los pasos, las pautas y el plan B, de
 * `lib/preparacion-carrera/pintar-ritmo.ts`.
 */
import type { ReactNode } from "react";
import {
  Apple,
  CalendarDays,
  Clock,
  CupSoda,
  Droplet,
  FastForward,
  Flag,
  Footprints,
  MapPin,
  Mountain,
  Package,
  Repeat,
  Route,
  Scale,
  Snowflake,
  TriangleAlert,
  Users,
  Utensils,
  Zap,
  type LucideIcon,
} from "lucide-react";

import type {
  ClaseDeAvituallamiento,
  TramoDeAvituallamientos,
} from "@/lib/preparacion-carrera/estrategia-avituallamientos";
import type { DatoDePortada } from "@/lib/preparacion-carrera/dato-de-portada";
import type { FotoDeLaGuia } from "@/lib/preparacion-carrera/fotos-de-la-guia";
import {
  puntoCardinal,
  TEXTOS_DEL_TIEMPO,
} from "@/lib/preparacion-carrera/guia-textos";
import { fmtFecha } from "@/lib/preparacion-carrera/informe";
import type { FilaDeLaLinea } from "@/lib/preparacion-carrera/linea-del-dia-d";
import type { HoraDelClima } from "@/lib/preparacion-carrera/modelo";
import { enlaceDelSitio } from "@/lib/preparacion-carrera/enlace-al-mapa";
import {
  ATRIBUCION_OSM,
  cabeceraDeDistancia,
  delTipo,
  distanciaEnLaTabla,
  URL_ATRIBUCION_OSM,
  urlOsm,
  type EntornoDelInforme,
  type LugarDelEntorno,
} from "@/lib/preparacion-carrera/entorno-del-informe";
import { columnasDeLosDias } from "@/lib/preparacion-carrera/hotel/hotel-del-informe";
import type { ClaveDePauta, RitmoParaPintar } from "@/lib/preparacion-carrera/pintar-ritmo";
import { textoDeApertura } from "@/lib/preparacion-carrera/pintar-tomas";

import { EnlaceAlMapa } from "./enlace-al-mapa";

const km = (x: number) =>
  x.toLocaleString("es-ES", { maximumFractionDigits: 1 });

/** El logotipo de Nexo: la N (dos trazos y la diagonal latón) + «exo» (docs/marca/HANDOFF.md). */
export function LogoNexo({
  tono = "claro",
  alto = 18,
}: {
  tono?: "claro" | "oscuro";
  alto?: number;
}) {
  const tinta = tono === "claro" ? "#121A26" : "#F7F5F0";
  const laton = tono === "claro" ? "#B08A4A" : "#C9A468";
  const id = `corte-${tono}`;
  return (
    <span className="logo" style={{ fontSize: alto, color: tinta }}>
      <svg viewBox="12 9.5 40 45" aria-hidden="true">
        <defs>
          <mask id={id}>
            <rect x="0" y="0" width="64" height="64" fill="#fff" />
            <path
              d="M17 14L47 50"
              stroke="#000"
              strokeWidth="15"
              strokeLinecap="round"
            />
          </mask>
        </defs>
        <path
          d="M17 50V14M47 50V14"
          stroke={tinta}
          strokeWidth="9"
          strokeLinecap="round"
          mask={`url(#${id})`}
        />
        <path
          d="M17 14L47 50"
          stroke={laton}
          strokeWidth="9"
          strokeLinecap="round"
        />
      </svg>
      exo
    </span>
  );
}

/** El crédito de una foto de Commons (lo pide su licencia). */
export function CreditoDeFoto({ foto }: { foto: FotoDeLaGuia }) {
  return (
    <>
      Foto: <a href={foto.origen_url}>{foto.autor}</a>,{" "}
      {foto.licencia_url ? (
        <a href={foto.licencia_url}>{foto.licencia}</a>
      ) : (
        foto.licencia
      )}
      , Wikimedia Commons
    </>
  );
}

/**
 * Baja la foto aunque la hoja no se vea (7-dic: PDF desde Chrome en iOS sin la foto de la
 * portada ni la de «La carrera»). En pantalla el plan se ve en su versión web y la de papel va
 * escondida, así que su fondo no se pide; Chromium lo baja al imprimir, pero WebKit en iOS
 * imprime sin esperar. Un `<img>` escondido sí se pide (sin `loading="lazy"`) y deja la foto
 * en la caché para cuando se imprime.
 */
function PrecargaDeFoto({ src }: { src: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- solo para que la foto esté bajada; no se ve
  return <img src={src} alt="" aria-hidden="true" hidden />;
}

/** La cabecera numerada de una sección (degradado o foto). */
export function Cabecera({
  n,
  titulo,
  entradilla,
  foto,
  icono: Icono,
  compacta = false,
  id,
}: {
  n: number;
  titulo: string;
  entradilla?: string;
  foto?: FotoDeLaGuia | null;
  icono: LucideIcon;
  /** Sin la banda de color (las secciones seguidas del informe). */
  compacta?: boolean;
  /** El id del título (`sec-<clave>-titulo`): el gancho estable del índice de la app del atleta. */
  id?: string;
}) {
  return (
    <header
      className={`cabecera${foto ? " con-foto" : ""}${compacta ? " compacta" : ""}`}
      style={foto ? { backgroundImage: `url(${foto.src})` } : undefined}
    >
      {foto ? <PrecargaDeFoto src={foto.src} /> : null}
      <div className="cabecera-velo" />
      <div className="cabecera-texto">
        <span className="antetitulo">
          <Icono size={14} strokeWidth={2.25} /> {String(n).padStart(2, "0")}
        </span>
        <h2 id={id}>{titulo}</h2>
        {entradilla && <p className="entradilla">{entradilla}</p>}
      </div>
    </header>
  );
}

const ICONOS_DE_PORTADA: Record<DatoDePortada["icono"], LucideIcon> = {
  distancia: Route,
  reloj: Clock,
  avituallamiento: CupSoda,
  corredores: Users,
  vueltas: Repeat,
  desnivel: Mountain,
  geles: Zap,
};

const ICONO_DE_CLASE: Record<
  ClaseDeAvituallamiento,
  { icono: LucideIcon; texto: string }
> = {
  agua: { icono: Droplet, texto: "Agua" },
  isotonica: { icono: CupSoda, texto: "Isotónica" },
  gel: { icono: Zap, texto: "Geles" },
  solido: { icono: Apple, texto: "Sólido" },
  otro: { icono: Package, texto: "Otros" },
};

/** Lo que pinta la portada del informe. */
export interface PropsDeLaPortada {
  foto: FotoDeLaGuia | null;
  /** La píldora de latón de arriba («Informe personal»). */
  sello: string;
  /** Arriba a la derecha (la disciplina). */
  etiqueta: string;
  fecha_texto: string;
  ciudad: string | null;
  titulo: string;
  /** Bajo el nombre de la carrera. */
  titular: ReactNode;
  datos: readonly DatoDePortada[];
  dias_que_faltan: number | null;
  /** AAAA-MM-DD: a qué fecha cuentan los días. */
  a_fecha: string;
  entrenador: string | null;
  /** «Preparado por». */
  presenta?: string;
}

export function PortadaDeCarrera(p: PropsDeLaPortada) {
  const foto = p.foto;
  return (
    <div
      className="portada"
      style={foto ? { backgroundImage: `url(${foto.src})` } : undefined}
    >
      {foto ? <PrecargaDeFoto src={foto.src} /> : null}
      <div className="portada-velo" />
      <div className="portada-arriba">
        <span className="sello-guia">{p.sello}</span>
        <span className="portada-disciplina">{p.etiqueta}</span>
      </div>
      <div className="portada-centro">
        <p className="portada-fecha">
          <CalendarDays size={16} strokeWidth={2.25} /> {p.fecha_texto}
          {p.ciudad ? (
            <>
              {" "}
              · <MapPin size={16} strokeWidth={2.25} /> {p.ciudad}
            </>
          ) : null}
        </p>
        <h1>{p.titulo}</h1>
        <p className="portada-titular">{p.titular}</p>
        <div className="datos">
          {p.datos.map((d) => {
            const I = ICONOS_DE_PORTADA[d.icono];
            return (
              <div key={d.icono} className="dato">
                <I size={18} strokeWidth={2} />
                <strong>{d.valor}</strong>
                <span>{d.etiqueta}</span>
              </div>
            );
          })}
        </div>
      </div>
      <div className="portada-abajo">
        {p.dias_que_faltan !== null && p.dias_que_faltan >= 0 && (
          <div className="cuenta">
            <strong>{p.dias_que_faltan}</strong>
            <span>
              {p.dias_que_faltan === 1 ? "día" : "días"} para la salida
              <br />
              <small>a {fmtFecha(p.a_fecha, true, false)}</small>
            </span>
          </div>
        )}
        <div className="presenta">
          {p.entrenador ? (
            <>
              <span className="presenta-de">
                {p.presenta ?? "Presentada por"}
              </span>
              <strong>{p.entrenador}</strong>
            </>
          ) : null}
          <LogoNexo tono="oscuro" alto={22} />
        </div>
      </div>
    </div>
  );
}

/** La previsión hora a hora: temperatura y sensación, humedad, viento (rachas y de dónde viene) y lluvia. */
export function TablaDeHoras({ horas }: { horas: readonly HoraDelClima[] }) {
  // Sin lluvia en ninguna hora, sin columna: lo dice el pie.
  const conLluvia = horas.some(
    (h) => (h.lluvia_mm ?? 0) > 0 || (h.lluvia_prob ?? 0) >= 10,
  );
  const lluvia = (h: HoraDelClima) => {
    const mm = h.lluvia_mm ?? 0;
    const prob = h.lluvia_prob;
    if (mm <= 0 && (prob === null || prob < 10)) return "—";
    return [prob !== null ? `${prob} %` : null, mm > 0 ? `${km(mm)} mm` : null]
      .filter(Boolean)
      .join(" · ");
  };
  return (
    <figure className="horas" data-bloque="horas">
      <figcaption>{TEXTOS_DEL_TIEMPO.hora_a_hora}</figcaption>
      <table aria-label="Previsión hora a hora">
        <thead>
          <tr>
            <th scope="col">Hora</th>
            <th scope="col">Aire</th>
            <th scope="col">Sensación</th>
            <th scope="col">Humedad</th>
            <th scope="col">Viento km/h</th>
            {conLluvia && <th scope="col">Lluvia</th>}
          </tr>
        </thead>
        <tbody>
          {horas.map((h) => (
            <tr key={h.hora}>
              <td>
                <strong>{h.hora}</strong>
              </td>
              <td>{km(h.temp_c)} °C</td>
              <td>{h.sensacion_c !== null ? `${km(h.sensacion_c)} °C` : "—"}</td>
              <td>{h.humedad_pct} %</td>
              <td>
                <span
                  className="flecha"
                  style={{ rotate: `${(h.viento_dir + 180) % 360}deg` }}
                  aria-hidden="true"
                >
                  ↑
                </span>{" "}
                {h.viento_kmh}
                {h.racha_kmh !== null && h.racha_kmh > h.viento_kmh
                  ? ` (${h.racha_kmh})`
                  : ""}{" "}
                del {puntoCardinal(h.viento_dir)}
              </td>
              {conLluvia && <td>{lluvia(h)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="nota">
        {TEXTOS_DEL_TIEMPO.pie_de_las_horas}{" "}
        {conLluvia
          ? TEXTOS_DEL_TIEMPO.lluvia_de_la_hora
          : TEXTOS_DEL_TIEMPO.sin_lluvia}
      </p>
    </figure>
  );
}

/** Los puestos por tramo, con lo que dan. */
export function TablaDeAvituallamientos({
  tramos,
  triatlon,
}: {
  tramos: readonly TramoDeAvituallamientos[];
  triatlon: boolean;
}) {
  return (
    <>
      {tramos.map((t) => (
        <div key={t.tramo} className="tabla-av" data-bloque="avituallamientos" data-tramo={t.tramo}>
          {triatlon && (
            <h3>{t.tramo === "bici" ? "En la bici" : "Corriendo"}</h3>
          )}
          <div className="av-cab">
            <span>km</span>
            <span>qué dan</span>
            <span>desde el anterior</span>
          </div>
          {t.puestos.map((p) => (
            <div
              key={p.km}
              className={`av-fila${p.clases.includes("gel") ? " con-gel" : ""}`}
            >
              <strong className="av-km">{km(p.km)}</strong>
              <span className="av-iconos">
                {p.clases.map((c) => {
                  const I = ICONO_DE_CLASE[c].icono;
                  return (
                    <span key={c} className={`chip chip-${c}`}>
                      <I size={13} strokeWidth={2.25} />{" "}
                      {ICONO_DE_CLASE[c].texto}
                    </span>
                  );
                })}
              </span>
              <span className="av-hueco">+{km(p.hueco_km)} km</span>
            </div>
          ))}
          {t.sin_km.map((x, i) => (
            <div key={i} className="av-fila">
              <strong className="av-km pequeno">{x.texto}</strong>
              <span className="av-iconos">{x.da.join(", ")}</span>
              <span />
            </div>
          ))}
        </div>
      ))}
    </>
  );
}

/** Una fila de la línea de tiempo con su texto ya pintado (el del calendario lleva la recogida del dorsal y enlaces). */
export type FilaPintadaDeLaLinea = Omit<FilaDeLaLinea, "texto"> & { texto: ReactNode };

/** Las horas del día D y de los días previos, una por fila, con su origen debajo. */
export function LineaDeTiempo({
  filas,
  bloque,
}: {
  filas: readonly FilaPintadaDeLaLinea[];
  /** Su `data-bloque` («dia-d», «calendario»). */
  bloque?: string;
}) {
  return (
    <ol className="linea-tiempo" data-bloque={bloque}>
      {filas.map((f, i) => (
        <li
          key={i}
          className={`lt-${f.tipo}${f.salida || f.texto === "Salida" ? " lt-salida" : ""}`}
        >
          <span className="lt-hora">{f.hora}</span>
          <span className="lt-texto">{f.texto}</span>
          <span className="lt-de">
            {f.de ??
              (f.tipo === "oficial"
                ? "organización"
                : f.tipo === "regla"
                  ? "guía general"
                  : "")}
          </span>
        </li>
      ))}
    </ol>
  );
}

/* ── Alrededores (A, B, I, J y K de DISENO-chatbot-y-entorno §3) ─────────── */

const NOMBRE_DEL_TIPO: Record<string, string> = { fuente: "Fuente", parque: "Parque" };

/** Un texto que, si hay URL, enlaza a ella. */
function Enlazado({ url, children }: { url: string | null | undefined; children: ReactNode }) {
  return url ? <a href={url}>{children}</a> : <>{children}</>;
}

/** El nombre del sitio (a su web o a OSM) y su enlace al mapa. */
function NombreDelLugar({ l, texto }: { l: LugarDelEntorno; texto?: string }) {
  return (
    <>
      <Enlazado url={l.datos.web ?? urlOsm(l)}>{texto ?? l.nombre}</Enlazado>
      <EnlaceAlMapa enlace={enlaceDelSitio(l)} nombre={l.nombre} />
    </>
  );
}

/**
 * «Alrededores»: dormir (hoteles con sus estrellas), comprar (los súper con lo que abren la
 * víspera y el día de la carrera), salud (el 112, farmacias y urgencias), el día antes (parques y
 * fuentes para soltar piernas) y qué ver después; con la atribución de OSM. Lo que no hay no se
 * pinta. `dondeEntrenar`: un enlace de la app del atleta («Dónde entrenar»), bajo «El día antes»;
 * en el PDF, nada.
 */
export function Alrededores({
  entorno,
  fecha,
  dondeEntrenar = null,
}: {
  entorno: EntornoDelInforme | null | undefined;
  fecha: string | null;
  dondeEntrenar?: ReactNode;
}) {
  if (!entorno || entorno.lugares.length === 0) return null;
  const ref = entorno.referencia;
  const distancia = cabeceraDeDistancia(ref);
  const hoteles = delTipo(entorno, "hotel");
  const supers = delTipo(entorno, "supermercado");
  const salud = [...delTipo(entorno, "farmacia"), ...delTipo(entorno, "urgencias")];
  const diaAntes = [...delTipo(entorno, "parque"), ...delTipo(entorno, "fuente")];
  const verDespues = delTipo(entorno, "atraccion");
  const dias = columnasDeLosDias(fecha);
  const diaD = dias[1] ?? null;
  return (
    <div className="alrededores" data-bloque="alrededores">
      {hoteles.length > 0 ? (
        <table className="tomas-tabla tabla-lugares" data-tabla="dormir">
          <caption>Dormir</caption>
          <thead>
            <tr>
              <th scope="col">Hotel</th>
              <th scope="col" className="tomas-num">★</th>
              <th scope="col" className="tomas-num">{distancia}</th>
            </tr>
          </thead>
          <tbody>
            {hoteles.map((h) => (
              <tr key={`${h.osm ?? h.nombre}`}>
                <td className="lugar-nombre">
                  <NombreDelLugar l={h} />
                </td>
                <td className="tomas-num" data-etiqueta="★">{h.datos.estrellas ?? "—"}</td>
                <td className="tomas-num" data-etiqueta={distancia}>{distanciaEnLaTabla(h, ref)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      {supers.length > 0 ? (
        <table className="tomas-tabla tabla-lugares" data-tabla="comprar">
          <caption>Comprar</caption>
          <thead>
            <tr>
              <th scope="col">Súper</th>
              <th scope="col" className="tomas-num">{distancia}</th>
              {dias.map((d) => (
                <th key={d.fecha} scope="col">{d.titulo}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {supers.map((x) => (
              <tr key={`${x.osm ?? x.nombre}`}>
                <td className="lugar-nombre">
                  <NombreDelLugar l={x} />
                </td>
                <td className="tomas-num" data-etiqueta={distancia}>{distanciaEnLaTabla(x, ref)}</td>
                {dias.map((d) => (
                  <td key={d.fecha} data-etiqueta={d.titulo}>{textoDeApertura(x.datos.horario, d.fecha)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      <table className="tomas-tabla tabla-lugares" data-tabla="salud">
        <caption>Salud</caption>
        <thead>
          <tr>
            <th scope="col">Dónde</th>
            <th scope="col" className="tomas-num">{distancia}</th>
            {diaD ? <th scope="col">{diaD.titulo}</th> : null}
          </tr>
        </thead>
        <tbody>
          <tr className="en-puesto">
            <td className="lugar-nombre">Emergencias</td>
            <td className="tomas-num">112</td>
            {diaD ? <td data-etiqueta={diaD.titulo}>siempre</td> : null}
          </tr>
          {salud.map((x) => (
            <tr key={`${x.tipo}-${x.osm ?? x.nombre}`}>
              <td className="lugar-nombre">
                <NombreDelLugar l={x} texto={x.tipo === "urgencias" ? `Urgencias · ${x.nombre}` : x.nombre} />
              </td>
              <td className="tomas-num" data-etiqueta={distancia}>{distanciaEnLaTabla(x, ref)}</td>
              {diaD ? (
                x.tipo === "farmacia" ? (
                  <td data-etiqueta={diaD.titulo}>{textoDeApertura(x.datos.horario, diaD.fecha)}</td>
                ) : (
                  <td className="vacia">—</td>
                )
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>

      {diaAntes.length > 0 ? (
        <table className="tomas-tabla tabla-lugares" data-tabla="dia-antes">
          <caption>El día antes: soltar piernas y agua</caption>
          <thead>
            <tr>
              <th scope="col">Qué</th>
              <th scope="col">Nombre</th>
              <th scope="col" className="tomas-num">{distancia}</th>
            </tr>
          </thead>
          <tbody>
            {diaAntes.map((l) => (
              <tr key={`${l.tipo}-${l.osm ?? l.nombre}-${l.distancia_m}`}>
                <td className="lugar-tipo">{NOMBRE_DEL_TIPO[l.tipo] ?? l.tipo}</td>
                <td className="lugar-nombre">
                  <NombreDelLugar l={l} />
                </td>
                <td className="tomas-num" data-etiqueta={distancia}>{distanciaEnLaTabla(l, ref)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : dondeEntrenar ? (
        <h4 className="lugares-titulo">El día antes</h4>
      ) : null}
      {dondeEntrenar ? (
        <div className="donde-entrenar" data-bloque="donde-entrenar">
          {dondeEntrenar}
        </div>
      ) : null}

      {verDespues.length > 0 ? (
        <table className="tomas-tabla tabla-lugares" data-tabla="que-ver">
          <caption>Qué ver · para después de la carrera</caption>
          <thead>
            <tr>
              <th scope="col">Nombre</th>
              <th scope="col" className="tomas-num">{distancia}</th>
            </tr>
          </thead>
          <tbody>
            {verDespues.map((l) => (
              <tr key={`${l.tipo}-${l.osm ?? l.nombre}-${l.distancia_m}`}>
                <td className="lugar-nombre">
                  <NombreDelLugar l={l} />
                </td>
                <td className="tomas-num" data-etiqueta={distancia}>{distanciaEnLaTabla(l, ref)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      <p className="atrib">
        <a href={URL_ATRIBUCION_OSM}>{ATRIBUCION_OSM}</a> · distancias en línea recta
      </p>
    </div>
  );
}

const ICONO_DE_PAUTA: Record<ClaveDePauta, LucideIcon> = {
  reparto: Scale,
  rapido: FastForward,
  frio: Snowflake,
  estomago: Utensils,
  calentamiento: Footprints,
};

/**
 * «Tu plan de ritmo» en cifras (6-dic): arriba, la meta, el ritmo medio y la llegada en
 * grande; debajo, los pasos (el aviso del km de control, en su fila), las pautas con su
 * icono y, si aplica, el plan B. Todo de `ritmoParaPintar` (pintar-ritmo.ts).
 */
export function RitmoEnCifras({ ritmo }: { ritmo: RitmoParaPintar }) {
  const { cifras, pasos, conHora, pautas, contingencias } = ritmo;
  const columnas = conHora ? 3 : 2;
  return (
    <>
      {cifras.length > 0 ? (
        <dl className="ritmo-marcador" data-bloque="ritmo-cifras" style={{ gridTemplateColumns: `repeat(${cifras.length}, minmax(0, 1fr))` }}>
          {cifras.map((c) => (
            <div key={c.clave} className="ritmo-cifra" data-cifra-ritmo={c.clave}>
              <dt>{c.dato}</dt>
              <dd>
                <strong>
                  {c.valor}
                  {c.unidad ? <small> {c.unidad}</small> : null}
                </strong>
                {c.pie ? <span>{c.pie}</span> : null}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {pasos.length > 0 || pautas.length > 0 ? (
        <section className="bloque-plan ritmo-hoja" aria-label="Tus pasos y tus pautas" data-bloque="pasos">
          {pasos.length > 0 ? (
            <table className="tomas-tabla pasos-tabla">
              <thead>
                <tr>
                  <th scope="col">Paso</th>
                  <th scope="col" className="tomas-num">
                    Tiempo de carrera
                  </th>
                  {conHora ? (
                    <th scope="col" className="tomas-num">
                      Hora
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {pasos.flatMap((p) => {
                  const fila = (
                    <tr key={p.km} className={[p.tipo === "km" ? "" : "en-puesto", p.control ? "con-control" : ""].filter(Boolean).join(" ") || undefined} data-paso={p.tipo}>
                      <td>{p.etiqueta}</td>
                      <td className="tomas-num">{p.tiempo}</td>
                      {conHora ? <td className="tomas-num">{p.hora ?? "—"}</td> : null}
                    </tr>
                  );
                  return p.control
                    ? [
                        fila,
                        <tr key={`${p.km}-control`} className="pasos-control">
                          <td colSpan={columnas}>
                            <Flag size={12} strokeWidth={2.5} /> {p.control}
                          </td>
                        </tr>,
                      ]
                    : [fila];
                })}
              </tbody>
            </table>
          ) : null}
          {pautas.length > 0 ? (
            <ul className="ritmo-pautas" data-bloque="pautas-del-ritmo">
              {pautas.map((p) => {
                const I = ICONO_DE_PAUTA[p.clave];
                return (
                  <li key={p.clave} data-pauta={p.clave}>
                    <I size={16} strokeWidth={2.25} />
                    <span>
                      <strong>{p.titulo}</strong> {p.texto}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : null}
          {contingencias.length > 0 ? (
            <div className="ritmo-plan-b" data-bloque="plan-b">
              <p className="ritmo-plan-b-titulo">
                <TriangleAlert size={15} strokeWidth={2.25} /> Plan B
              </p>
              {contingencias.length === 1 ? (
                <p>{contingencias[0]}</p>
              ) : (
                <ul>
                  {contingencias.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}
        </section>
      ) : null}
    </>
  );
}
