/** @jsxRuntime automatic */
/**
 * LAS PIEZAS DEL INFORME PERSONAL EN PAPEL (`informe-carrera.tsx`): la
 * portada con la foto (`PortadaDeCarrera`), el logotipo (`LogoNexo`), el
 * crédito de una foto (`CreditoDeFoto`), las cabeceras numeradas
 * (`Cabecera`), la previsión hora a hora (`TablaDeHoras`), los puestos por
 * tramo (`TablaDeAvituallamientos`), la línea de tiempo (`LineaDeTiempo`) y
 * la lista de material (`ListaDeMaterial`).
 *
 * Nacieron en la guía (`guia-carrera.tsx`) y aquí son COPIA PROPIA del pintor
 * personal (decisión del dueño, 6-dic: dos pintores separados), para que el
 * informe no arrastre la guía: este fichero, `informe-carrera.tsx` e
 * `informe-carrera.css` se copian tal cual a la app del atleta. Mismas
 * clases que en la guía; su CSS, en `informe-carrera.css`. Lo puro que
 * comparten los dos pintores vive en `lib/` (las filas del día D, en
 * `lib/preparacion-carrera/linea-del-dia-d.ts`).
 */
import type { ReactNode } from "react";
import {
  Apple,
  CalendarDays,
  Clock,
  CupSoda,
  Droplet,
  MapPin,
  Mountain,
  Package,
  Repeat,
  Route,
  Users,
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
import {
  TEXTO_DE_MATERIAL,
  tituloDelGrupo,
  type MaterialDelInforme,
} from "@/lib/preparacion-carrera/material";
import type { HoraDelClima } from "@/lib/preparacion-carrera/modelo";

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

/** La cabecera numerada de una sección (degradado o foto). */
export function Cabecera({
  n,
  titulo,
  entradilla,
  foto,
  icono: Icono,
  compacta = false,
}: {
  n: number;
  titulo: string;
  entradilla?: string;
  foto?: FotoDeLaGuia | null;
  icono: LucideIcon;
  /** Sin la banda de color (las secciones seguidas del informe). */
  compacta?: boolean;
}) {
  return (
    <header
      className={`cabecera${foto ? " con-foto" : ""}${compacta ? " compacta" : ""}`}
      style={foto ? { backgroundImage: `url(${foto.src})` } : undefined}
    >
      <div className="cabecera-velo" />
      <div className="cabecera-texto">
        <span className="antetitulo">
          <Icono size={14} strokeWidth={2.25} /> {String(n).padStart(2, "0")}
        </span>
        <h2>{titulo}</h2>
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
    <figure className="horas">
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
        <div key={t.tramo} className="tabla-av">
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

/** Las horas del día D y de los días previos, una por fila, con su origen debajo. */
export function LineaDeTiempo({ filas }: { filas: readonly FilaDeLaLinea[] }) {
  return (
    <ol className="linea-tiempo">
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

/** La lista de material por grupos, con casillas; debajo de «tus hidratos», lo que lleva de sus tomas. */
export function ListaDeMaterial({
  material: m,
  llevas = [],
}: {
  material: MaterialDelInforme;
  llevas?: readonly string[];
}) {
  return (
    <div className="material">
      {m.grupos.map((gr) => (
        <div key={gr.grupo} className="grupo">
          <h3>{tituloDelGrupo(gr.grupo, m.bolsas)}</h3>
          <ul>
            {gr.items.map((it) => (
              <li key={it}>
                <span className="casilla" />{" "}
                {it === "hidratos_propios" && llevas.length > 0 ? (
                  <span>
                    {TEXTO_DE_MATERIAL[it]}
                    {/* Lo que lleva de sus tomas («7 × Maurten · Gel 100 (1 de reserva)»), debajo. */}
                    <span className="material-llevas">
                      {llevas.join(" · ")}
                    </span>
                  </span>
                ) : (
                  TEXTO_DE_MATERIAL[it]
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
