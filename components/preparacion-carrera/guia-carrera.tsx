/** @jsxRuntime automatic */
/* eslint-disable @next/next/no-img-element -- HTML estático que imprime Chromium (los mapas van en data:), no una página de Next. */
/**
 * LA GUÍA DE CARRERA en HTML, para imprimir en PDF (docs/specs/preparar-carrera/
 * GUIA-CARRERA.md §3). No es una pantalla de la app: la pinta
 * `scripts/guia-carrera/generar.ts` con `renderToStaticMarkup` y la imprime
 * Chromium, una `<section class="hoja">` por página, en dos tamaños: «movil»
 * (120 × 240 mm, se lee en el teléfono a lo ancho) y «a4».
 *
 * Todo lo que pinta sale de `GuiaDeCarrera` (lib/preparacion-carrera/guia-carrera.ts):
 * aquí no se calcula nada. Estilos en `guia-carrera.css` (al lado). Iconos de
 * Lucide (lucide-react, ya en el proyecto). Sin `tabular-nums`.
 *
 * Lo oculto no se pinta: `guiaDeLaCarrera` lo lee de `secciones` con
 * `visible: false` (`ocultas`, la misma regla que `estaVisible`) y aquí cada
 * hoja ocultable mira `se(…)`; el material oculto deja su hoja con la
 * normativa. La nota del entrenador va ARRIBA, en la primera hoja tras la
 * portada (como en el informe de Nexo y en el A4 del entrenador).
 */
import type { CSSProperties, ReactNode } from "react";
import {
  Apple,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpToLine,
  Backpack,
  Bike,
  CalendarDays,
  CircleCheck,
  Clock,
  CupSoda,
  Droplet,
  Flag,
  Footprints,
  Gauge,
  HeartPulse,
  Hospital,
  Hotel,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Mountain,
  Package,
  Pill,
  Repeat,
  Route,
  Share2,
  ShieldAlert,
  ShoppingCart,
  Sun,
  Sunrise,
  Sunset,
  Thermometer,
  Ticket,
  TrainFront,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  Users,
  Utensils,
  Waves,
  Wind,
  Zap,
  type LucideIcon,
} from "lucide-react";

import { colorDelPuesto } from "@/lib/preparacion-carrera/colores-de-avituallamiento";
import {
  ATRIBUCION_OSM,
  cabeceraDeDistancia,
  distanciaEnLaTabla,
} from "@/lib/preparacion-carrera/entorno-del-informe";
import {
  fmtHoraDelDiaD,
  fmtMinutosAntes,
  TEXTO_DEL_DIA_D,
  textoDeLaOleada,
} from "@/lib/preparacion-carrera/dia-d";
import type { ClaseDeAvituallamiento } from "@/lib/preparacion-carrera/estrategia-avituallamientos";
import type {
  DatoDePortada,
  FotoDeLaGuia,
  GuiaDeCarrera,
  HojaDeLaGuia,
  HojaOcultable,
  PerfilDeLaGuia,
  TramoDeLaFicha,
} from "@/lib/preparacion-carrera/guia-carrera";
import {
  fmtDuracionTipica,
  HOJAS_DE_LA_GUIA,
  horariosQueSeVen,
  normasEnOtraHoja,
  vueltasEnTexto,
} from "@/lib/preparacion-carrera/guia-carrera";
import {
  CIERRE_DE_LA_GUIA,
  CONSULTA_ANTES,
  DESCARGO_CORTO,
  enlaceParaElGrupo,
  GANCHO_DE_COMER,
  nombreDeLaDisciplina,
  PASALA_A_TU_GRUPO,
  PAUTAS_DE_COMER_Y_BEBER,
  PRODUCTOS_DE_LA_ORGANIZACION,
  PRUEBA_CORTA,
  puntoCardinal,
  referenciaDelViento,
  ritmoLlanoDeLaGuia,
  TEXTOS_DEL_TIEMPO,
  TITULO_DEL_RITMO_DE_LA_GUIA,
  SENALES_DE_ALARMA,
  VIENTO_EN_EL_RITMO_DE_LA_GUIA,
} from "@/lib/preparacion-carrera/guia-textos";
import { fmtFecha } from "@/lib/preparacion-carrera/informe";
import { tituloDe } from "@/lib/preparacion-carrera/motor/secciones";
import { horarioDelDia } from "@/lib/preparacion-carrera/logistica";
import { enlaceDelSitio, enlaceParaLlegar, enlacesDeLaLogistica } from "@/lib/preparacion-carrera/enlace-al-mapa";
import { fmtDiferencia } from "@/lib/preparacion-carrera/luz";
import {
  ATRIBUCION_DEL_MAPA,
  tituloDelPlano,
  type PlanoParaPintar,
} from "@/lib/preparacion-carrera/mapa/plano";
import {
  TEXTO_DE_MATERIAL,
  TEXTO_DEL_NEOPRENO,
  tituloDelGrupo,
  umbralesDelNeopreno,
} from "@/lib/preparacion-carrera/material";
import { fmtEntre } from "@/lib/preparacion-carrera/rango";
import type { HoraDelClima } from "@/lib/preparacion-carrera/modelo";
import { EXPLICACION_DEL_CALOR, nivelDeCalor, PALABRA_DEL_CALOR, ROTULO_DEL_CALOR } from "@/lib/preparacion-carrera/palabras-del-corredor";

import { CodigoQrDelEnlace } from "./codigo-qr";
import { EnlaceAlMapa } from "./enlace-al-mapa";
import { GraficaDelRitmo, puestosParaLaGrafica } from "./grafica-del-ritmo";
import { marcaDeLaOleada } from "./logistica-del-informe";
import { MapaDeLaCarrera } from "./mapa-de-la-carrera";

export type FormatoDeLaGuia = "movil" | "a4";

export interface PropsDeLaGuia {
  guia: GuiaDeCarrera;
  formato: FormatoDeLaGuia;
  /**
   * El mapa de «Alrededores», PNG en `data:` (lo pinta `scripts/guia-carrera/mapa.ts`).
   * Los del recorrido son SVG y vienen en la guía (`guia.recorrido.mapas`, MAPA-RECORRIDO.md).
   */
  mapas: {
    /** En A4, todos los puntos; en móvil, la salida, la meta y los hoteles (`puntosDelMapaDe`). */
    alrededores: string | null;
    /** Solo en móvil: el de «Compra y salud» (la salida y súper, farmacia, urgencias, transporte). */
    compra?: string | null;
  };
  /** «Prueba interna: no repartir» (previsión del plan gratuito de Open-Meteo). */
  marcaDePrueba: string | null;
  /** La atribución de la previsión, si la hay. */
  atribucionDelTiempo: string | null;
}

const ATRIBUCION_TRAZADO_OSM =
  "Trazado del perfil © OpenStreetMap contributors (ODbL)";
const INDEPENDIENTE =
  "Guía independiente: no es de la organización ni está avalada por ella. Manda siempre el reglamento oficial.";

/* ── Piezas ──────────────────────────────────────────────────────────────── */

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

function Pie({
  n,
  total,
  guia,
  extra,
}: {
  n: number;
  total: number;
  guia: GuiaDeCarrera;
  extra: ReactNode[];
}) {
  return (
    <footer className="pie">
      <div className="pie-linea">
        <span>
          Guía de carrera · {guia.carrera.nombre}
          {guia.contacto.entrenador
            ? ` · ${guia.contacto.entrenador} con Nexo`
            : " · Nexo"}
        </span>
        <span className="pie-n">
          {n}/{total}
        </span>
      </div>
      {extra.length > 0 && (
        <div className="pie-atrib">
          {extra.map((x, i) => (
            <span key={i}>{x}</span>
          ))}
        </div>
      )}
    </footer>
  );
}

/** El crédito de una foto de Commons (lo pide su licencia). También lo pinta el informe personal (`informe-carrera.tsx`). */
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

/** La cabecera numerada de una sección (degradado o foto). También la del informe personal (`informe-carrera.tsx`). */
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
  /** Sin la banda de color (las secciones seguidas del informe personal; su CSS, en `informe-carrera.css`). */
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

const km = (x: number) =>
  x.toLocaleString("es-ES", { maximumFractionDigits: 1 });

/* ── Las hojas ───────────────────────────────────────────────────────────── */

type Hoja = {
  clave: string;
  atrib: ReactNode[];
  cuerpo: ReactNode;
  clase?: string;
};

/** Lo que pinta una portada: la de la guía y la del informe personal (`informe-carrera.tsx`) son la MISMA pieza. */
export interface PropsDeLaPortada {
  foto: FotoDeLaGuia | null;
  /** La píldora de latón de arriba («Guía de carrera», «Informe personal»). */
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
  /** «Presentada por» (la guía), «Preparado por» (el informe). */
  presenta?: string;
  /** El QR pequeño del formulario público (solo la guía, con el formulario encendido: F1). */
  qr?: { enlace: string; texto: string } | null;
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
        {p.qr ? (
          <div className="portada-qr">
            <CodigoQrDelEnlace enlace={p.qr.enlace} titulo={`${p.qr.texto}: ${p.qr.enlace}`} />
            <span>{p.qr.texto}</span>
          </div>
        ) : null}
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

function Portada({ guia }: { guia: GuiaDeCarrera }) {
  const g = guia;
  return (
    <PortadaDeCarrera
      foto={g.fotos.portada}
      sello="Guía de carrera"
      etiqueta={nombreDeLaDisciplina(g.carrera.disciplina)}
      fecha_texto={g.carrera.fecha_texto}
      ciudad={g.carrera.ciudad}
      titulo={g.carrera.nombre}
      titular={g.textos.portada.titular}
      datos={g.portada}
      dias_que_faltan={g.dias_que_faltan}
      a_fecha={g.generada}
      entrenador={g.contacto.entrenador}
      qr={g.contacto.llamada.enlace ? { enlace: g.contacto.llamada.enlace, texto: PASALA_A_TU_GRUPO.qr_portada } : null}
    />
  );
}

/** La nota del entrenador (enmienda `nota.cabecera`), arriba: la primera hoja tras la portada. */
function NotaDelEntrenador({ guia }: { guia: GuiaDeCarrera }) {
  if (!guia.nota) return null;
  return (
    <blockquote className="nota-del-entrenador">
      <span>
        {guia.contacto.entrenador
          ? `Nota de ${guia.contacto.entrenador}`
          : "Nota de tu entrenador"}
      </span>
      {guia.nota}
    </blockquote>
  );
}

const TRAMO_EN_LA_FICHA: Record<
  TramoDeLaFicha["tramo"],
  { icono: LucideIcon; nombre: string }
> = {
  natacion: { icono: Waves, nombre: "Natación" },
  bici: { icono: Bike, nombre: "Bici" },
  carrera: { icono: Footprints, nombre: "Carrera a pie" },
};

const kmEnTexto = (km: number) =>
  `${km.toLocaleString("es-ES", { maximumFractionDigits: 3 })} km`;

/** Los tramos de la carrera con su distancia y SU terreno (cifras de la organización o del catálogo, `guia-terreno.ts`). */
function TramosDeLaCarrera({ tramos }: { tramos: readonly TramoDeLaFicha[] }) {
  return (
    <ul className={`tramos-de-la-carrera n-${tramos.length}`}>
      {tramos.map((t) => {
        const { icono: Icono, nombre } = TRAMO_EN_LA_FICHA[t.tramo];
        const mas = [t.vueltas, t.detalle].filter(Boolean).join(" · ");
        return (
          <li key={t.tramo}>
            <span className="tramo-que">
              <Icono size={13} strokeWidth={2.25} /> {nombre}
            </span>
            {t.distancia_km !== null && (
              <strong>{kmEnTexto(t.distancia_km)}</strong>
            )}
            {t.terreno && <span className="tramo-terreno">{t.terreno}</span>}
            {mas && <span className="tramo-mas">{mas}</span>}
          </li>
        );
      })}
    </ul>
  );
}

function HojaCarrera({ guia }: { guia: GuiaDeCarrera }) {
  const g = guia;
  const l = g.logistica;
  const filas: Array<{ icono: LucideIcon; que: string; valor: ReactNode }> = [];
  // Solo datos del catálogo (QA 29-nov: la hoja quedaba medio vacía); lo que no hay no se rellena.
  // La fecha ya está en la portada y en la entradilla: aquí solo si la organización aún no la ha confirmado.
  if (
    g.carrera.fecha &&
    g.carrera.fecha_estado &&
    g.carrera.fecha_estado !== "confirmada por la organización"
  )
    filas.push({
      icono: CalendarDays,
      que: "Fecha",
      valor: `${g.carrera.fecha_texto} · ${g.carrera.fecha_estado}`,
    });
  const mapa = enlacesDeLaLogistica(l, g.carrera.ciudad);
  if (l?.salida?.lugar)
    filas.push({ icono: Flag, que: "Salida", valor: <>{l.salida.lugar}<EnlaceAlMapa enlace={mapa.salida} nombre="Salida" /></> });
  if (l?.meta?.lugar)
    filas.push({ icono: Flag, que: "Meta", valor: <>{l.meta.lugar}<EnlaceAlMapa enlace={mapa.meta} nombre="Meta" /></> });
  if (g.carrera.hora_salida)
    filas.push({
      icono: Clock,
      que: "Hora",
      valor: g.carrera.nota_salida ?? g.carrera.hora_salida,
    });
  if (g.carrera.tipo_circuito)
    filas.push({
      icono: Route,
      que: "Circuito",
      valor: g.carrera.tipo_circuito,
    });
  filas.push({
    icono: TriangleAlert,
    que: "Tiempo límite",
    valor: g.carrera.corte ?? "La organización aún no lo ha publicado",
  });
  if (g.carrera.guia_atleta_url)
    filas.push({
      icono: ArrowRight,
      que: "Guía del atleta",
      valor: (
        <a href={g.carrera.guia_atleta_url}>
          {g.carrera.guia_atleta_url.replace(/^https?:\/\/(www\.)?/, "")}
        </a>
      ),
    });
  if (g.carrera.participantes)
    filas.push({
      icono: Users,
      que: "Participantes",
      valor: `Unos ${g.carrera.participantes.toLocaleString("es-ES")}`,
    });
  if (g.carrera.sello)
    filas.push({
      icono: ShieldAlert,
      que: "Sello",
      valor: g.carrera.sello.replace(/\s*\([^)]*\)\s*/g, " ").trim(),
    });
  const tramos = g.carrera.tramos.filter(
    (t) => t.distancia_km !== null || t.terreno || t.vueltas || t.detalle,
  );
  return (
    <>
      <Cabecera
        n={g.numeros.carrera}
        titulo={tituloDe("prueba", "generico")}
        icono={Route}
        foto={g.fotos.secciones[0] ?? null}
      />
      <div className="cuerpo">
        <NotaDelEntrenador guia={g} />
        <p className="destacado">{g.textos.carrera.entradilla}</p>
        {tramos.length > 0 && <TramosDeLaCarrera tramos={tramos} />}
        <div className={filas.length > 0 ? "dos-columnas" : "prosa-sola"}>
          <div className="prosa">
            {g.textos.carrera.parrafos.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
          {filas.length > 0 && (
            <dl className="ficha">
              {filas.map((f) => (
                <div key={f.que}>
                  <dt>
                    <f.icono size={14} strokeWidth={2.25} /> {f.que}
                  </dt>
                  <dd>{f.valor}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        <p className="fuente">
          Datos:{" "}
          <a href={g.carrera.web_oficial ?? g.carrera.normativa_url ?? "#"}>
            {(g.carrera.web_oficial ?? g.carrera.normativa_url ?? "").replace(
              /^https?:\/\//,
              "",
            )}
          </a>
          {g.carrera.normativa_url && (
            <>
              {" "}
              · <a href={g.carrera.normativa_url}>reglamento</a>
            </>
          )}
        </p>
      </div>
    </>
  );
}

/** El arco del Sol: amanecer, puesta, y encima la salida y la llegada típica. */
function ArcoDelSol({ guia }: { guia: GuiaDeCarrera }) {
  const luz = guia.luz;
  if (!luz?.amanecer || !luz.puesta) return null;
  const aMin = (h: string) =>
    Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
  const a = aMin(luz.amanecer);
  const p = aMin(luz.puesta);
  const W = 320;
  const H = 150;
  const x = (min: number) => 20 + ((min - (a - 60)) / (p - a + 120)) * (W - 40);
  const yArco = (min: number) => {
    const t = Math.min(1, Math.max(0, (min - a) / (p - a)));
    return H - 26 - Math.sin(Math.PI * t) * (H - 74);
  };
  const ruta = Array.from({ length: 41 }, (_, i) => a + ((p - a) * i) / 40)
    .map(
      (m, i) =>
        `${i === 0 ? "M" : "L"}${x(m).toFixed(1)},${yArco(m).toFixed(1)}`,
    )
    .join(" ");
  const salida = guia.carrera.hora_salida
    ? aMin(guia.carrera.hora_salida)
    : null;
  const llegada = luz.llegada_desde ? aMin(luz.llegada_desde) : null;
  const marca = (
    min: number,
    texto: string,
    color: string,
    arriba: boolean,
  ) => (
    <g>
      <line
        x1={x(min)}
        x2={x(min)}
        y1={H - 26}
        y2={arriba ? 18 : 40}
        stroke={color}
        strokeWidth="2"
        strokeDasharray="3 3"
      />
      <circle
        cx={x(min)}
        cy={yArco(min)}
        r="6"
        fill={color}
        stroke="#fff"
        strokeWidth="2"
      />
      <text
        x={x(min)}
        y={arriba ? 12 : 34}
        textAnchor="middle"
        className="arco-marca"
        fill={color}
      >
        {texto}
      </text>
    </g>
  );
  return (
    <svg
      className="arco"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label="El Sol el día de la carrera"
    >
      <defs>
        <linearGradient id="dia" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#efd5ab" />
          <stop offset="1" stopColor="#f7f5f0" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path
        d={`${ruta} L${x(p)},${H - 26} L${x(a)},${H - 26} Z`}
        fill="url(#dia)"
      />
      <path
        d={ruta}
        fill="none"
        stroke="#b08a4a"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <line
        x1="12"
        x2={W - 12}
        y1={H - 26}
        y2={H - 26}
        stroke="#121a26"
        strokeOpacity=".25"
      />
      <text x={x(a)} y={H - 8} textAnchor="middle" className="arco-hora">
        {luz.amanecer}
      </text>
      <text x={x(p)} y={H - 8} textAnchor="middle" className="arco-hora">
        {luz.puesta}
      </text>
      {salida !== null &&
        marca(salida, `Salida ${guia.carrera.hora_salida}`, "#121a26", true)}
      {llegada !== null &&
        llegada < p + 60 &&
        marca(llegada, `Meta ~${luz.llegada_desde}`, "#7d5f2c", false)}
    </svg>
  );
}

function HojaTiempo({ guia }: { guia: GuiaDeCarrera }) {
  const g = guia;
  const c = g.tiempo.clima;
  const prevision = g.tiempo.origen === "prevision";
  const celdas: Array<{ icono: LucideIcon; valor: string; texto: string }> = [];
  if (c?.aire_min_c != null && c.aire_max_c != null)
    celdas.push({
      icono: Thermometer,
      valor: `${km(c.aire_min_c)}–${km(c.aire_max_c)} °C`,
      texto: "aire",
    });
  if (c?.viento_kmh != null)
    celdas.push({
      icono: Wind,
      valor: `${km(c.viento_kmh)} km/h`,
      texto: "viento",
    });
  if (c?.humedad_pct != null)
    celdas.push({
      icono: Droplet,
      valor: `${km(c.humedad_pct)} %`,
      texto: "humedad",
    });
  // El WBGT, como «calor para correr» con su escala, sin una cifra en °C que parezca la temperatura (juez 4-dic, I3).
  const calor = nivelDeCalor(c?.wbgt_c);
  if (calor)
    celdas.push({
      icono: Sun,
      valor: PALABRA_DEL_CALOR[calor],
      texto: ROTULO_DEL_CALOR,
    });
  if (c?.agua_c != null)
    celdas.push({ icono: Droplet, valor: `${km(c.agua_c)} °C`, texto: "agua" });
  const luz = g.luz;
  const horas = g.tiempo.horas;
  return (
    <>
      <Cabecera n={g.numeros.tiempo} titulo={tituloDe("tiempo", "generico")} icono={Sun} />
      <div className="cuerpo">
        <div
          className={`tiempo ${prevision ? "es-prevision" : "es-tipico"}${c ? "" : " sin-dato"}${horas.length > 0 ? " con-horas" : ""}`}
        >
          <span className="tiempo-etiqueta">
            {prevision
              ? "Previsión"
              : c
                ? "Clima típico del mes"
                : "Sin clima típico"}
          </span>
          {c && (
            <p className="tiempo-cuando">
              {prevision
                ? `Para las horas de carrera, a ${g.tiempo.dias_hasta} días${c?.consultado_at ? ` (consultada el ${fmtFecha(c.consultado_at.slice(0, 10), false, false)})` : ""}`
                : c
                  ? "No es una previsión: es lo habitual en la sede ese mes"
                  : null}
            </p>
          )}
          {celdas.length > 0 && (
            <div className="tiempo-celdas">
              {celdas.map((x) => (
                <div key={x.texto}>
                  <x.icono size={18} strokeWidth={2} />
                  <strong>{x.valor}</strong>
                  <span>{x.texto}</span>
                </div>
              ))}
            </div>
          )}
          {calor && <p className="tiempo-nota">{EXPLICACION_DEL_CALOR}</p>}
          {g.tiempo.sin_prevision && (
            <p className="tiempo-nota">
              <Clock size={13} strokeWidth={2.25} />{" "}
              {g.tiempo.sin_prevision === "lejos"
                ? TEXTOS_DEL_TIEMPO.desde_n_dias(g.tiempo.horizonte_dias)
                : TEXTOS_DEL_TIEMPO.sin_consultar}
            </p>
          )}
          {prevision && (
            <p className="tiempo-nota">
              <Clock size={13} strokeWidth={2.25} />{" "}
              {TEXTOS_DEL_TIEMPO.se_actualiza}
            </p>
          )}
        </div>
        <p>{g.textos.tiempo}</p>
        {horas.length > 0 && <TablaDeHoras horas={horas} />}
        {g.recorrido.ritmo?.viento === "prevision" && !g.ocultas.includes("recorrido") && (
          <p className="nota" data-viento="en-el-ritmo">
            <Wind size={13} strokeWidth={2.25} /> {VIENTO_EN_EL_RITMO_DE_LA_GUIA}
          </p>
        )}
        {/* Con las horas, la luz en una línea (la salida y la llegada típica ya van en el día D). */}
        {luz && horas.length > 0 && (
          <div className="luz-datos luz-linea">
            {luz.amanecer && (
              <span>
                <Sunrise size={16} strokeWidth={2} /> Amanece{" "}
                <strong>{luz.amanecer}</strong>
              </span>
            )}
            {luz.puesta && (
              <span>
                <Sunset size={16} strokeWidth={2} /> Se pone{" "}
                <strong>{luz.puesta}</strong>
              </span>
            )}
          </div>
        )}
        {luz && horas.length === 0 && (
          <div className="luz">
            <ArcoDelSol guia={g} />
            <div className="luz-datos">
              {luz.amanecer && (
                <span>
                  <Sunrise size={16} strokeWidth={2} /> Amanece{" "}
                  <strong>{luz.amanecer}</strong>
                </span>
              )}
              {luz.puesta && (
                <span>
                  <Sunset size={16} strokeWidth={2} /> Se pone{" "}
                  <strong>{luz.puesta}</strong>
                </span>
              )}
              {luz.diferencia_peninsula_min !== null && (
                <span>
                  Hora local: {fmtDiferencia(luz.diferencia_peninsula_min)}{" "}
                  respecto a la península
                </span>
              )}
            </div>
            {g.duracion_tipica_min && luz.llegada_desde && (
              <p className="nota">
                «Meta ~{luz.llegada_desde}»: la llegada de un tiempo típico de{" "}
                {fmtDuracionTipica(g.duracion_tipica_min)}, no la tuya.{" "}
                {luz.salida_antes_del_amanecer
                  ? "Se sale antes de que amanezca."
                  : ""}
              </p>
            )}
          </div>
        )}
      </div>
    </>
  );
}

/** La previsión hora a hora: temperatura y sensación, humedad, viento (rachas y de dónde viene) y lluvia. La guía y el A4 personal. */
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

/* ── El recorrido: perfil, avituallamientos y regla de km ────────────────── */

/** El eje Y de un perfil nunca abarca menos de esto: un recorrido llano no parece una sierra. */
export const RANGO_MINIMO_DEL_PERFIL_M = 50;
/** Hasta aquí bajo cero es ruido del modelo del terreno en la costa: se enseña 0 m. */
export const RUIDO_BAJO_CERO_M = 5;
/** Una altitud de −5 a 0 m es 0 m (ruido de la costa); más abajo, la que sea. */
const sinRuidoBajoCero = (v: number) =>
  v < 0 && v >= -RUIDO_BAJO_CERO_M ? 0 : v;

/** Las marcas de km: un paso «redondo» que deja ~9 etiquetas, sin ninguna pegada a la de meta. */
function marcasDeKm(
  total: number,
  x: (k: number) => number,
  anchoDeMeta: number,
): number[] {
  const paso = [1, 2, 5, 10, 20, 25, 50].find((p) => total / p <= 9) ?? 100;
  const out: number[] = [];
  for (let k = 0; k < total; k += paso)
    if (x(total) - x(k) >= anchoDeMeta) out.push(k);
  return out;
}

/** El eje de altitud: lo que abarca la línea con un margen (`RANGO_MINIMO_DEL_PERFIL_M` como poco) y sus líneas en múltiplos redondos. */
export function ejeDeAltitud(
  min: number,
  max: number,
): { lo: number; hi: number; marcas: number[] } {
  const medio = (min + max) / 2;
  const rango = Math.max(RANGO_MINIMO_DEL_PERFIL_M, (max - min) * 1.15);
  let lo = medio - rango / 2;
  let hi = medio + rango / 2;
  // Una línea que no baja de −`RUIDO_BAJO_CERO_M` (está en la costa) tiene el suelo del eje en 0.
  if (min >= -RUIDO_BAJO_CERO_M && lo < 0) {
    hi -= lo;
    lo = 0;
  }
  const paso =
    [5, 10, 20, 25, 50, 100, 200, 250, 500].find((p) => rango / p <= 5) ?? 1000;
  const marcas: number[] = [];
  for (let v = Math.ceil(lo / paso) * paso; v <= hi; v += paso)
    marcas.push(v === 0 ? 0 : v); // sin «-0»
  return { lo, hi, marcas };
}

/** Los puestos de un tramo sobre su distancia (sin perfil): la regla de siempre, sin «42,2» encima del «40». */
function ReglaDeKm({
  tramo,
  total,
}: {
  tramo: GuiaDeCarrera["avituallamientos"][number];
  total: number;
}) {
  const W = 340;
  const x = (k: number) => 14 + (k / total) * (W - 28);
  return (
    <svg
      className="regla"
      viewBox={`0 0 ${W} 92`}
      role="img"
      aria-label="Los avituallamientos sobre el recorrido"
    >
      <line
        x1={x(0)}
        x2={x(total)}
        y1="46"
        y2="46"
        stroke="#121a26"
        strokeWidth="5"
        strokeLinecap="round"
      />
      {marcasDeKm(total, x, 30).map((k) => (
        <g key={k}>
          <line
            x1={x(k)}
            x2={x(k)}
            y1="52"
            y2="58"
            stroke="#121a26"
            strokeOpacity=".4"
          />
          <text x={x(k)} y="72" textAnchor="middle" className="regla-km">
            {k}
          </text>
        </g>
      ))}
      <text x={x(total)} y="72" textAnchor="end" className="regla-km fuerte">
        {km(total)}
      </text>
      {tramo.puestos.map((p) => {
        const gel = p.clases.includes("gel");
        return (
          <g key={p.km}>
            <circle
              cx={x(p.km)}
              cy="46"
              r={gel ? 7 : 5.5}
              fill={colorDelPuesto(p.clases)}
              stroke="#fff"
              strokeWidth="2"
            />
            {gel && (
              <text
                x={x(p.km)}
                y="30"
                textAnchor="middle"
                className="regla-gel"
              >
                gel
              </text>
            )}
          </g>
        );
      })}
      <g transform={`translate(${x(total) - 4},18)`}>
        <Flag size={16} strokeWidth={2.25} color="#121a26" />
      </g>
    </svg>
  );
}

const NOMBRE_DEL_TRAMO: Record<PerfilDeLaGuia["tramo"], string> = {
  bici: "Bici",
  carrera: "Carrera a pie",
};
const fmtMetros = (v: number | null, signo = "") =>
  v == null ? "—" : `${signo}${Math.round(v).toLocaleString("es-ES")} m`;
const fmtAltitud = (v: number | null) =>
  fmtMetros(v == null ? null : sinRuidoBajoCero(Math.round(v)));

/** Lo que pide la licencia de EU-DEM (Copernicus) al usar sus datos. */
export const ATRIBUCION_DEM =
  "Elevación: EU-DEM, producido con datos de Copernicus financiados por la Unión Europea (vía OpenTopoData)";

/**
 * De quién es cada cosa, en una línea y exacto en cada caso: «Desnivel: la
 * organización (fuente) · Perfil y altitudes: track oficial + elevación
 * EU-DEM (Copernicus)». El desnivel y las altitudes pueden ser de fuentes
 * distintas (las altitudes salen siempre de la línea pintada).
 */
function CreditoDelPerfil({
  p,
  sinNota = false,
}: {
  p: PerfilDeLaGuia;
  /** Con el mapa encima, lo de la línea (vueltas, trazado reconstruido) ya lo dice su pie: no se repite. */
  sinNota?: boolean;
}) {
  const c = p.credito;
  const dem = c.dem ? " + elevación EU-DEM (Copernicus)" : "";
  const linea =
    c.linea === "osm"
      ? `trazado © OpenStreetMap${dem}`
      : c.linea === "organizacion"
        ? `track oficial${dem}`
        : null;
  const partes: ReactNode[] = [];
  if (c.desnivel === "organizacion")
    partes.push(
      <>
        Desnivel: la organización
        {c.url ? (
          <>
            {" "}
            (<a href={c.url}>fuente</a>)
          </>
        ) : null}
      </>,
    );
  else if (c.desnivel === "calculado")
    partes.push(<>Desnivel: calculado del perfil</>);
  if (linea) partes.push(<>Perfil y altitudes: {linea}</>);
  else if (c.altitudes === "organizacion")
    partes.push(
      <>
        Altitudes: la organización
        {c.desnivel !== "organizacion" && c.url ? (
          <>
            {" "}
            (<a href={c.url}>fuente</a>)
          </>
        ) : null}{" "}
        · Sin perfil publicado
      </>,
    );
  else partes.push(<>Sin perfil publicado</>);
  return (
    <p className="nota">
      <Mountain size={13} strokeWidth={2.25} />{" "}
      {partes.map((x, i) => (
        <span key={i}>
          {i > 0 ? " · " : ""}
          {x}
        </span>
      ))}
      {c.nota && !sinNota
        ? `. ${c.nota[0]!.toUpperCase()}${c.nota.slice(1)}`
        : ""}
      .
    </p>
  );
}

/**
 * El perfil de un tramo: área de altitud sobre el eje de km, los puestos de
 * avituallamiento SOBRE la línea (mismo eje), las cifras y su crédito. Sin
 * línea (solo cifras), las cifras y la regla de km. Exportado: el informe
 * personal puede pintar el mismo.
 */
export function PerfilDelRecorrido({
  perfil: p,
  avituallamientos,
  distancia_km,
  ancho = 340,
  alto = 150,
  titulo = false,
  mapa = null,
}: {
  perfil: PerfilDeLaGuia;
  avituallamientos: GuiaDeCarrera["avituallamientos"][number] | null;
  /** La distancia OFICIAL del tramo: el eje; el perfil se lleva a ella. */
  distancia_km: number | null;
  ancho?: number;
  alto?: number;
  titulo?: boolean;
  /** El mapa del tramo (MAPA-RECORRIDO.md): entre el título y el perfil, «al lado» de su perfil. */
  mapa?: ReactNode;
}) {
  const total =
    avituallamientos?.distancia_km ?? distancia_km ?? p.distancia_km;
  const lasCifras: Array<{
    icono: LucideIcon;
    valor: number | null;
    signo?: string;
    texto: string;
    altitud?: boolean;
  }> = [
    {
      icono: TrendingUp,
      valor: p.subida_m,
      signo: "+",
      texto: "desnivel positivo",
    },
    {
      icono: TrendingDown,
      valor: p.bajada_m,
      signo: "−",
      texto: "desnivel negativo",
    },
    {
      icono: ArrowUpToLine,
      valor: p.max_m,
      texto: "altitud máxima",
      altitud: true,
    },
    {
      icono: ArrowDownToLine,
      valor: p.min_m,
      texto: "altitud mínima",
      altitud: true,
    },
  ];
  // Solo las que hay: una organización que publica la altitud y no el desnivel no lleva «—».
  const cifras = (
    <div className="perfil-cifras">
      {lasCifras
        .filter((c) => c.valor != null)
        .map(({ icono: I, valor, signo, texto, altitud }) => (
          <div key={texto} className="tarjeta">
            <I size={16} strokeWidth={2.25} />
            <strong>
              {altitud ? fmtAltitud(valor) : fmtMetros(valor, signo)}
            </strong>
            <span>{texto}</span>
          </div>
        ))}
    </div>
  );
  const cabecera = titulo ? (
    <h3 className="perfil-titulo">
      {p.tramo === "bici" ? (
        <Bike size={16} strokeWidth={2.25} />
      ) : (
        <Footprints size={16} strokeWidth={2.25} />
      )}{" "}
      {NOMBRE_DEL_TRAMO[p.tramo]}
      {total ? <span> · {km(total)} km</span> : null}
    </h3>
  ) : null;

  if (p.puntos.length < 2 || !total || !p.distancia_km) {
    return (
      <figure className="perfil">
        {cabecera}
        {mapa}
        {cifras}
        {avituallamientos && total && avituallamientos.puestos.length > 0 ? (
          <ReglaDeKm tramo={avituallamientos} total={total} />
        ) : null}
        <CreditoDelPerfil p={p} />
      </figure>
    );
  }

  // El perfil, llevado a la distancia oficial (el track mide ±10 % distinto: el script ya lo comprobó).
  const escala = total / p.distancia_km;
  const puntos = p.puntos.map((q) => ({
    km: q.km * escala,
    ele: sinRuidoBajoCero(q.ele),
  }));
  let min = Infinity;
  let max = -Infinity;
  for (const q of puntos) {
    if (q.ele < min) min = q.ele;
    if (q.ele > max) max = q.ele;
  }
  const eje = ejeDeAltitud(min, max);
  const izq = 34;
  const der = 10;
  const arriba = 26;
  const abajo = 22;
  const x = (k: number) => izq + (k / total) * (ancho - izq - der);
  const y = (e: number) =>
    arriba + (1 - (e - eje.lo) / (eje.hi - eje.lo)) * (alto - arriba - abajo);
  const base = alto - abajo;
  const linea = puntos
    .map(
      (q, i) =>
        `${i === 0 ? "M" : "L"}${x(q.km).toFixed(1)},${y(q.ele).toFixed(1)}`,
    )
    .join(" ");
  /** La altitud de la línea en un km (para poner el puesto encima). */
  const eleEn = (k: number) => {
    const j = puntos.findIndex((q) => q.km >= k);
    if (j <= 0) return puntos[Math.max(0, j)]!.ele;
    const a = puntos[j - 1]!;
    const b = puntos[j]!;
    return b.km === a.km
      ? b.ele
      : a.ele + ((b.ele - a.ele) * (k - a.km)) / (b.km - a.km);
  };
  const id = `perfil-${p.tramo}`;
  return (
    <figure className="perfil">
      {cabecera}
      {mapa}
      <svg
        viewBox={`0 0 ${ancho} ${alto}`}
        role="img"
        aria-label={`Perfil de desnivel${titulo ? ` de la ${NOMBRE_DEL_TRAMO[p.tramo].toLowerCase()}` : ""}`}
      >
        <defs>
          <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#b08a4a" stopOpacity=".55" />
            <stop offset="1" stopColor="#b08a4a" stopOpacity=".06" />
          </linearGradient>
        </defs>
        {eje.marcas.map((v) => (
          <g key={v}>
            <line
              x1={izq}
              x2={ancho - der}
              y1={y(v)}
              y2={y(v)}
              stroke="#e2ded5"
              strokeWidth="1"
            />
            <text
              x={izq - 5}
              y={y(v) + 3.5}
              textAnchor="end"
              className="perfil-eje"
            >
              {v.toLocaleString("es-ES")}
            </text>
          </g>
        ))}
        <path
          d={`${linea} L${x(total).toFixed(1)},${base} L${x(0).toFixed(1)},${base} Z`}
          fill={`url(#${id})`}
        />
        <path
          d={linea}
          fill="none"
          stroke="#7d5f2c"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <line
          x1={x(0)}
          x2={x(total)}
          y1={base}
          y2={base}
          stroke="#121a26"
          strokeOpacity=".5"
          strokeWidth="1"
        />
        {marcasDeKm(total, x, 30).map((k) => (
          <g key={k}>
            <line
              x1={x(k)}
              x2={x(k)}
              y1={base}
              y2={base + 4}
              stroke="#121a26"
              strokeOpacity=".4"
            />
            <text
              x={x(k)}
              y={base + 15}
              textAnchor="middle"
              className="regla-km"
            >
              {k}
            </text>
          </g>
        ))}
        <text
          x={x(total)}
          y={base + 15}
          textAnchor="end"
          className="regla-km fuerte"
        >
          {km(total)}
        </text>
        <text
          x={izq - 5}
          y={arriba - 12}
          textAnchor="end"
          className="perfil-eje"
        >
          m
        </text>
        {(avituallamientos?.puestos ?? [])
          .filter((q) => q.km >= 0 && q.km <= total)
          .map((q) => {
            const gel = q.clases.includes("gel");
            const cy = y(eleEn(q.km));
            return (
              <g key={q.km}>
                <line
                  x1={x(q.km)}
                  x2={x(q.km)}
                  y1={cy}
                  y2={base}
                  stroke={colorDelPuesto(q.clases)}
                  strokeOpacity=".35"
                  strokeWidth="1"
                />
                <circle
                  cx={x(q.km)}
                  cy={cy}
                  r={gel ? 5.5 : 4.5}
                  fill={colorDelPuesto(q.clases)}
                  stroke="#fff"
                  strokeWidth="1.75"
                />
              </g>
            );
          })}
      </svg>
      {cifras}
      <CreditoDelPerfil p={p} sinNota={mapa != null} />
    </figure>
  );
}

function Leyenda() {
  return (
    <div className="leyenda">
      <span>
        <i className="punto agua" /> agua o isotónica
      </span>
      <span>
        <i className="punto solido" /> con sólido
      </span>
      <span>
        <i className="punto gel" /> con geles
      </span>
    </div>
  );
}

/**
 * Un mapa del recorrido (SVG, `mapa-de-la-carrera.tsx`). La hoja es una página EXACTA: el
 * dibujo no pasa de un alto (px de la hoja) sea cual sea su forma; el de la salida y la
 * meta (sin línea), más pequeño. Ese tope estrecha SOLO el dibujo: su leyenda, la nota de
 * la línea y el crédito van al ancho de la hoja. Con un mapa cuadrado (Sevilla, 1-dic) o
 * más alto que ancho, el pie al ancho del dibujo partía en el doble de líneas y la hoja
 * desbordaba (13 px en el móvil, 12 en el A4, con el crédito del perfil encima del pie).
 */
function MapaDelTramo({
  plano,
  formato,
  leyendaDePuestos = false,
  ritmo = null,
}: {
  plano: PlanoParaPintar;
  formato: FormatoDeLaGuia;
  /** Con un solo mapa y un solo perfil, la leyenda de los puestos va con la del mapa (una fila menos en la hoja). */
  leyendaDePuestos?: boolean;
  /** El plan de ritmo: la línea de la carrera a pie, por tramos (encargo del dueño, 4-dic). */
  ritmo?: GuiaDeCarrera["recorrido"]["ritmo"];
}) {
  // Los nombres de la salida y la meta van en la leyenda (rediseño 2-dic: en el mapa, solo
  // SALIDA y META, compactas): en el móvil parten en dos o tres líneas, que el dibujo cede.
  const conNombres = formato !== "a4" && plano.extremos.some((e) => e.nombre);
  // Con los tramos del ritmo, su leyenda (la de la gráfica) es una o dos filas más al pie: el dibujo las cede.
  const conLeyendaDelRitmo =
    !!ritmo?.aplica && plano.clave === "carrera" && (plano.vueltas ?? 1) === 1 &&
    (new Set(ritmo.tramos.map((t) => t.tipo)).size > 1 || ritmo.tramos.some((t) => t.viento && t.viento !== "flojo"));
  const altoMaximo =
    (plano.clave === "salida_meta" ? 290 : formato === "a4" ? 305 : 300) - (conNombres ? 36 : 0) - (conLeyendaDelRitmo ? (formato === "a4" ? 24 : 38) : 0);
  return (
    <div
      className="mapa-tramo"
      style={
        {
          "--ancho-del-dibujo": `${Math.round((altoMaximo * plano.base.ancho) / plano.base.alto)}px`,
        } as CSSProperties
      }
    >
      <MapaDeLaCarrera
        plano={plano}
        titulo={tituloDelPlano(plano)}
        leyendaDePuestos={leyendaDePuestos}
        ritmo={ritmo ? { plan: ritmo, generica: true } : null}
      />
    </div>
  );
}

/**
 * ¿Va «El recorrido» en una hoja por tramo? Con mapa y dos perfiles (triatlón) no cabe
 * en una página: bici en la suya y carrera a pie en la siguiente, con el mismo número
 * (como el material y sus normas).
 */
export const recorridoPorTramos = (
  g: Pick<GuiaDeCarrera, "recorrido">,
): boolean => g.recorrido.mapas.length > 0 && g.recorrido.perfiles.length > 1;

function HojaRecorrido({
  guia,
  formato,
  tramo = null,
}: {
  guia: GuiaDeCarrera;
  formato: FormatoDeLaGuia;
  tramo?: PerfilDeLaGuia["tramo"] | null;
}) {
  const g = guia;
  const r = {
    ...guia.recorrido,
    perfiles: tramo
      ? guia.recorrido.perfiles.filter((p) => p.tramo === tramo)
      : guia.recorrido.perfiles,
  };
  const dos = r.perfiles.length > 1;
  const conMapa = r.mapas.length > 0;
  // Un mapa con su perfil y nada más: la leyenda de los puestos, con la del mapa.
  const leyendaEnElMapa =
    r.perfiles.length === 1 &&
    r.mapas.length === 1 &&
    r.mapas[0]!.clave === r.perfiles[0]!.tramo &&
    r.mapas[0]!.leyenda.puestos.length > 0;
  const continuacion = !!tramo && tramo !== guia.recorrido.perfiles[0]?.tramo;
  const mapaDe = (t: PerfilDeLaGuia["tramo"]) =>
    r.mapas.find((m) => m.clave === t) ?? null;
  const sueltos = r.mapas.filter(
    (m) =>
      !r.perfiles.some((p) => p.tramo === m.clave) &&
      (!tramo || m.clave === "salida_meta") &&
      !continuacion,
  );
  // El A4 es más ancho que alto en su cuerpo: el SVG, más apaisado; dos perfiles (o el mapa encima), más bajos.
  const ancho = formato === "a4" ? 520 : 340;
  const alto =
    dos || conMapa
      ? formato === "a4"
        ? 132
        : 118
      : formato === "a4"
        ? 220
        : 180;
  const avDe = (t: PerfilDeLaGuia["tramo"]) =>
    g.avituallamientos.find((x) => x.tramo === t) ?? null;
  const distanciaDe = (t: PerfilDeLaGuia["tramo"]) =>
    r.tramos.find((x) => x.tramo === t)?.distancia_km ??
    (t === "carrera" && !g.carrera.triatlon ? g.carrera.distancia_km : null);
  const conPuestos = g.avituallamientos.some(
    (t) => (!tramo || t.tramo === tramo) && t.puestos.length > 0,
  );
  const regla =
    g.avituallamientos.find((x) => x.tramo === "carrera") ??
    g.avituallamientos[0] ??
    null;
  const totalDeLaRegla = regla?.distancia_km ?? g.carrera.distancia_km;
  // El circuito en prosa solo si describe algo (no si solo dice las vueltas, «single lap»: eso va en las tarjetas, en castellano).
  const conTexto = r.tramos.filter(
    (t) => t.circuito && !vueltasEnTexto(t.circuito),
  );
  const tramosConDatos = g.carrera.tramos.filter(
    (t) => t.tramo !== "natacion" && (t.terreno || t.vueltas),
  );
  const conCifras = tramosConDatos.some((t) => t.desnivel_m !== null);
  return (
    <>
      <Cabecera
        n={g.numeros.recorrido}
        titulo={tituloDe("recorrido", "generico")}
        icono={Route}
        entradilla={continuacion ? undefined : g.textos.recorrido}
      />
      <div className="cuerpo">
        {!conMapa && !r.salida && !r.meta && (
          <p className="aviso-suave">
            <MapPin size={14} strokeWidth={2.25} />{" "}
            {g.carrera.hora_salida
              ? `Salida a las ${g.carrera.hora_salida}. `
              : ""}
            La salida y la meta aún no están situadas: el plano oficial, en su
            web.
          </p>
        )}
        {!conMapa && (r.salida || r.meta) && (
          <div className="rejilla">
            <div className="tarjeta">
              <MapPin size={18} strokeWidth={2} />
              <strong>
                Salida
                {g.carrera.hora_salida ? ` · ${g.carrera.hora_salida}` : ""}
              </strong>
              <span>{r.salida?.lugar ?? "Aún sin situar"}<EnlaceAlMapa enlace={enlaceParaLlegar(r.salida)} nombre="Salida" /></span>
            </div>
            <div className="tarjeta">
              <Flag size={18} strokeWidth={2} />
              <strong>Meta</strong>
              <span>{r.meta?.lugar ?? "Aún sin situar"}<EnlaceAlMapa enlace={enlaceParaLlegar(r.meta)} nombre="Meta" /></span>
            </div>
          </div>
        )}
        {sueltos.map((m) => (
          <MapaDelTramo key={m.clave} plano={m} formato={formato} ritmo={r.ritmo} />
        ))}
        {r.perfiles.map((p) => {
          const m = mapaDe(p.tramo);
          return (
            <PerfilDelRecorrido
              key={p.tramo}
              perfil={p}
              avituallamientos={avDe(p.tramo)}
              distancia_km={distanciaDe(p.tramo)}
              ancho={ancho}
              alto={alto}
              titulo={g.carrera.triatlon}
              mapa={
                m ? (
                  <MapaDelTramo
                    plano={m}
                    formato={formato}
                    leyendaDePuestos={leyendaEnElMapa}
                    ritmo={r.ritmo}
                  />
                ) : null
              }
            />
          );
        })}
        {r.perfiles.length === 0 && (
          <>
            {regla && totalDeLaRegla && regla.puestos.length > 0 ? (
              <ReglaDeKm tramo={regla} total={totalDeLaRegla} />
            ) : null}
            {tramosConDatos.length > 0 && (
              <TramosDeLaCarrera tramos={tramosConDatos} />
            )}
            <p className="aviso-suave">
              <Mountain size={14} strokeWidth={2.25} />{" "}
              {conCifras
                ? "Sin perfil dibujado: la organización da el desnivel, no el track. El plano oficial, en su web."
                : "Sin perfil de desnivel: la organización no publica el track ni las cifras. El plano oficial, en su web."}
            </p>
            {conTexto.map((t) => (
              <p key={t.tramo} className="prosa">
                <strong>
                  {g.carrera.triatlon ? `${NOMBRE_DEL_TRAMO[t.tramo]}: ` : ""}
                </strong>
                {t.circuito}
              </p>
            ))}
          </>
        )}
        {conPuestos && !leyendaEnElMapa && <Leyenda />}
      </div>
    </>
  );
}

/**
 * La continuación de «El recorrido» (mismo número): el plan de ritmo del corredor de
 * referencia (`guia.recorrido.ritmo`, `plan-de-ritmo.ts`) en la gráfica de siempre
 * (`grafica-del-ritmo.tsx`) en su modo `generica`: la FORMA del esfuerzo parejo en %
 * sobre el ritmo medio, el viento por tramos a la hora de paso (con previsión) y el
 * perfil con los puestos. Sin tiempos ni horas de nadie: la guía es igual para todos.
 * Llano y sin viento que marque, la misma gráfica (un escalón) y lo dice en una línea.
 */
function HojaRitmo({ guia }: { guia: GuiaDeCarrera }) {
  const g = guia;
  const plan = g.recorrido.ritmo;
  if (!plan) return null;
  const ref = g.recorrido.referencia;
  const nota =
    plan.viento === "prevision" && ref?.salida
      ? referenciaDelViento(ref.salida, fmtDuracionTipica(ref.duracion_min))
      : null;
  return (
    <>
      <Cabecera n={g.numeros.recorrido} titulo={TITULO_DEL_RITMO_DE_LA_GUIA} icono={Gauge} />
      <div className="cuerpo">
        {plan.llano ? (
          <p className="ritmo-clave" data-ritmo="llano">
            {ritmoLlanoDeLaGuia(plan.viento)}
          </p>
        ) : (
          <p className="ritmo-clave">
            <strong>+4 %</strong>: ese tramo, un 4 % más lento que tu ritmo
            medio; <strong>−2 %</strong>: un 2 % más rápido. Con el mismo
            esfuerzo.
          </p>
        )}
        <GraficaDelRitmo
          className="ritmo-grafica"
          plan={plan}
          generica
          puestos={puestosParaLaGrafica(g.avituallamientos)}
          notaDelViento={nota}
        />
      </div>
    </>
  );
}

function HojaFrase({
  guia,
  frase,
  foto,
}: {
  guia: GuiaDeCarrera;
  frase: string;
  foto: FotoDeLaGuia | null;
}) {
  return (
    <div
      className="frase"
      style={foto ? { backgroundImage: `url(${foto.src})` } : undefined}
    >
      <div className="frase-velo" />
      <blockquote>
        <span className="comillas">“</span>
        {frase}
      </blockquote>
      <p className="frase-firma">{guia.carrera.nombre}</p>
    </div>
  );
}

function HojaAvituallamientos({
  guia,
  conComer,
}: {
  guia: GuiaDeCarrera;
  conComer: boolean;
}) {
  const g = guia;
  return (
    <>
      <Cabecera
        n={g.numeros.avituallamientos}
        titulo={tituloDe("avituallamientos", "generico")}
        icono={CupSoda}
        entradilla={g.textos.avituallamientos}
      />
      <div className="cuerpo">
        {g.avituallamientos.length === 0 && (
          <p className="aviso-suave">
            La organización aún no ha publicado los puntos de avituallamiento.
          </p>
        )}
        <TablaDeAvituallamientos
          tramos={g.avituallamientos}
          triatlon={g.carrera.triatlon}
        />
        <p className="fuente">
          Según publica la organización
          {g.carrera.fuentes["avituallamientos"] ? (
            <>
              {" "}
              (<a href={g.carrera.fuentes["avituallamientos"]}>fuente</a>)
            </>
          ) : null}
          . Pueden cambiar: manda la organización.
        </p>
        {conComer && <BloqueComer guia={g} />}
      </div>
    </>
  );
}

/** Los puestos por tramo, con lo que dan. La guía y el informe personal (`informe-carrera.tsx`). */
export function TablaDeAvituallamientos({
  tramos,
  triatlon,
}: {
  tramos: GuiaDeCarrera["avituallamientos"];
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

function BloqueComer({
  guia,
  conTitulo = true,
}: {
  guia: GuiaDeCarrera;
  conTitulo?: boolean;
}) {
  const g = guia;
  const cb = g.comer_y_beber;
  const supers = g.alrededores?.supermercados ?? [];
  // Por oleadas (`desayuno` null), la ventana «según tu oleada»: los minutos de la fila del día D.
  const fila =
    !cb.desayuno && g.dia_d?.segun_oleada
      ? g.dia_d.filas.find((f) => f.clave === "desayuno" && f.min_antes != null)
      : undefined;
  // Lo que dan con las palabras de la organización («gel cítrico con cafeína»), sin marca.
  const productos = g.productos_de_la_organizacion.length
    ? `${PRODUCTOS_DE_LA_ORGANIZACION.titulo}: ${g.productos_de_la_organizacion.map((p) => `«${p.texto}»`).join(" y ")}.`
    : "";
  const desayunoSegunOleada = fila
    ? `${fmtEntre(fmtMinutosAntes(fila.min_antes_hasta ?? fila.min_antes!).replace(/ h$/, ""), fmtMinutosAntes(fila.min_antes!))} antes de tu oleada`
    : null;
  return (
    <section className="comer">
      {conTitulo && (
        <h3>
          <Utensils size={18} strokeWidth={2.25} /> Comer y beber
        </h3>
      )}
      {conTitulo && <p>{g.textos.comer_y_beber}</p>}
      <div className="comer-tarjetas">
        {cb.desayuno && (
          <div className="tarjeta">
            <Sunrise size={18} strokeWidth={2} />
            <strong>
              {cb.desayuno.desde}
              {cb.desayuno.hasta ? `–${cb.desayuno.hasta}` : ""}
            </strong>
            <span>el desayuno, entre dos y tres horas antes de salir</span>
          </div>
        )}
        {desayunoSegunOleada && (
          <div className="tarjeta">
            <Sunrise size={18} strokeWidth={2} />
            <strong>{desayunoSegunOleada}</strong>
            <span>el desayuno</span>
          </div>
        )}
        {cb.geles_km.length > 0 && (
          <div className="tarjeta">
            <Zap size={18} strokeWidth={2} />
            <strong>km {cb.geles_km.map(km).join(" · ")}</strong>
            <span>dan geles</span>
            {productos.length > 0 && (
              <span className="tarjeta-productos">{productos}</span>
            )}
          </div>
        )}
        {cb.geles_km.length === 0 && productos.length > 0 && (
          <div className="tarjeta">
            <Package size={18} strokeWidth={2} />
            <span className="tarjeta-productos">{productos}</span>
          </div>
        )}
        {supers.length > 0 && (
          <div className="tarjeta">
            <ShoppingCart size={18} strokeWidth={2} />
            <strong>
              {
                supers.filter(
                  (s) =>
                    s.dia_antes !== "cerrado" &&
                    s.dia_antes !== "sin horario en OSM",
                ).length
              }{" "}
              de {supers.length}
            </strong>
            <span>
              supermercados cerca abren la víspera (ver «Supermercados»)
            </span>
          </div>
        )}
      </div>
      <ul className="pautas">
        {(cb.corta
          ? [PRUEBA_CORTA, PAUTAS_DE_COMER_Y_BEBER[0]!]
          : PAUTAS_DE_COMER_Y_BEBER
        ).map((p) => (
          <li key={p}>
            <CircleCheck size={15} strokeWidth={2.25} /> {p}
          </li>
        ))}
      </ul>
      <p className="alarma">
        <HeartPulse size={16} strokeWidth={2.25} /> {SENALES_DE_ALARMA}
      </p>
      <p className="descargo">
        {DESCARGO_CORTO} {CONSULTA_ANTES}
      </p>
      <p className="gancho">
        <Lock size={13} strokeWidth={2.25} /> {GANCHO_DE_COMER}
      </p>
    </section>
  );
}

function HojaComerSola({ guia }: { guia: GuiaDeCarrera }) {
  return (
    <>
      <Cabecera
        n={guia.numeros.comer}
        titulo={tituloDe("nutricion", "generico")}
        icono={Utensils}
        entradilla={guia.textos.comer_y_beber}
      />
      <div className="cuerpo">
        <BloqueComer guia={guia} conTitulo={false} />
      </div>
    </>
  );
}

function HojaLogistica({ guia }: { guia: GuiaDeCarrera }) {
  const l = guia.logistica;
  const mapa = enlacesDeLaLogistica(l, guia.carrera.ciudad);
  return (
    <>
      <Cabecera
        n={guia.numeros.logistica}
        titulo={tituloDe("logistica", "generico")}
        icono={Ticket}
        entradilla={guia.textos.logistica}
      />
      <div className="cuerpo">
        {!l && (
          <p className="aviso-suave">
            La organización aún no ha publicado la recogida del dorsal ni la
            consigna. Mira su web:{" "}
            <a href={guia.carrera.web_oficial ?? "#"}>
              {guia.carrera.web_oficial}
            </a>
          </p>
        )}
        {l?.dorsal && (
          <div className="bloque">
            <h3>
              <Ticket size={17} strokeWidth={2.25} /> Dorsal
            </h3>
            <p className="lugar">
              {l.dorsal.lugar}
              {l.dorsal.direccion ? <small>{l.dorsal.direccion}</small> : null}
              <EnlaceAlMapa enlace={mapa.dorsal} nombre="Recogida del dorsal" />
            </p>
            <div className="dias">
              {l.dorsal.dias.map((d) => (
                <div key={d.fecha} className="dia">
                  <span className="dia-semana">
                    {fmtFecha(d.fecha).split(" ")[0]}
                  </span>
                  <strong>{Number(d.fecha.slice(8, 10))}</strong>
                  <span className="dia-mes">
                    {fmtFecha(d.fecha, false, false).replace(/^\d+ de /, "")}
                  </span>
                  <span className="dia-hora">{horarioDelDia(d)}</span>
                </div>
              ))}
            </div>
            {l.dorsal.url && (
              <p className="fuente">
                <a href={l.dorsal.url}>
                  Lo que hay que llevar, en la web oficial
                </a>
              </p>
            )}
          </div>
        )}
        <div className="rejilla">
          {l?.feria && (
            <div className="tarjeta">
              <Package size={18} strokeWidth={2} />
              <strong>{l.feria.nombre ?? "Feria"}</strong>
              <span>{l.feria.lugar}<EnlaceAlMapa enlace={mapa.feria} nombre={l.feria.nombre ?? "Feria"} /></span>
            </div>
          )}
          {l?.consigna && (
            <div className="tarjeta">
              <Backpack size={18} strokeWidth={2} />
              <strong>
                Consigna
                {l.consigna.cierre
                  ? ` · cierra ${l.consigna.cierre}`
                  : l.consigna.abre && l.consigna.hasta
                    ? ` · ${l.consigna.abre}–${l.consigna.hasta}`
                    : ""}
              </strong>
              <span>{l.consigna.lugar}<EnlaceAlMapa enlace={mapa.consigna} nombre="Consigna" /></span>
            </div>
          )}
          {l?.cajones?.cierre && (
            <div className="tarjeta">
              <Clock size={18} strokeWidth={2} />
              <strong>Cajones · cierran {l.cajones.cierre}</strong>
              <span>Entra con margen</span>
            </div>
          )}
          {/* Sin hora de cierre publicada (Valencia 2026): cuándo abren y las oleadas, que van en el día D. */}
          {l?.cajones && !l.cajones.cierre && l.cajones.abre && (
            // Ancha si con ella la fila de dos se quedaría coja (la feria y la consigna ya hacen pareja).
            <div
              className={`tarjeta${[l.feria, l.consigna].filter(Boolean).length % 2 === 0 ? " ancha" : ""}`}
            >
              <Clock size={18} strokeWidth={2} />
              <strong>Cajones · abren {l.cajones.abre}</strong>
              <span>
                {(l.cajones.oleadas?.length ?? 0) > 1
                  ? `${l.cajones.oleadas!.length} oleadas, de las ${l.cajones.oleadas![0]!.hora} a las ${l.cajones.oleadas!.at(-1)!.hora}${guia.numeros.dia_d ? `: la tuya, en «${tituloDe("dia_d", "generico")}»` : ""}`
                  : "Entra con margen"}
              </span>
            </div>
          )}
          {l?.transporte?.nota && (
            <div className="tarjeta ancha">
              <TrainFront size={18} strokeWidth={2} />
              <strong>Cómo llegar</strong>
              <span>{l.transporte.nota}</span>
            </div>
          )}
          {(l?.encuentro?.puntos.length ?? 0) > 0 && (
            <div className="tarjeta ancha">
              <Users size={18} strokeWidth={2} />
              <strong>Puntos de encuentro, tras la meta</strong>
              {l!.encuentro!.puntos.map((p) => (
                <span key={p.nombre}>
                  <b>{p.nombre}</b> · {p.lugar}
                  <EnlaceAlMapa enlace={mapa.encuentro[p.nombre]} nombre={`Punto de encuentro ${p.nombre}`} />
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

/** Una fila de la línea de tiempo del día D (y de los días previos del informe personal). */
export interface FilaDeLaLinea {
  hora: string;
  /** Para ordenar (HH:MM). */
  orden: string;
  texto: string;
  tipo: "regla" | "oficial" | "luz";
  /** El rótulo pequeño de debajo; si no, el de su origen. */
  de?: string;
  salida?: boolean;
}

/** Las horas del día D (regla u oficial) con la luz y una llegada, ordenadas. La guía y el informe personal. */
export function filasDelDiaD(
  diaD: GuiaDeCarrera["dia_d"],
  luz: { amanecer: string | null } | null,
  llegada: { hora: string; texto: string } | null,
): FilaDeLaLinea[] {
  const filas: FilaDeLaLinea[] = [];
  // La salida de SU oleada lleva la oficial al lado («oleada 8 · salida oficial 08:15»).
  const oleada = textoDeLaOleada(diaD);
  for (const f of diaD?.filas ?? [])
    filas.push({
      hora: fmtHoraDelDiaD(f),
      orden: f.hora,
      texto: TEXTO_DEL_DIA_D[f.clave],
      tipo: f.origen.tipo,
      ...(f.clave === "salida" && oleada ? { de: oleada } : {}),
    });
  if (luz?.amanecer)
    filas.push({
      hora: luz.amanecer,
      orden: luz.amanecer,
      texto: "Amanece",
      tipo: "luz",
    });
  if (llegada)
    filas.push({
      hora: `~${llegada.hora}`,
      orden: llegada.hora,
      texto: llegada.texto,
      tipo: "luz",
    });
  return filas.sort((a, b) => a.orden.localeCompare(b.orden));
}

export function LineaDeTiempo({
  filas,
  relativa = false,
}: {
  filas: readonly FilaDeLaLinea[];
  /** Las horas cuentan desde la oleada de cada uno («de 3 h a 2 h antes de tu oleada»): más sitio para la hora. */
  relativa?: boolean;
}) {
  return (
    <ol className={`linea-tiempo${relativa ? " relativa" : ""}`}>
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

/** La tabla oficial de oleadas (n · hora · marca acreditada), la del día D de la guía por oleadas. */
function TablaDeOleadas({
  oleadas,
}: {
  oleadas: NonNullable<NonNullable<GuiaDeCarrera["dia_d"]>["oleadas"]>;
}) {
  return (
    <table className="oleadas" aria-label="Oleadas">
      <thead>
        <tr>
          <th scope="col">Oleada</th>
          <th scope="col">Sale</th>
          <th scope="col">Marca acreditada</th>
        </tr>
      </thead>
      <tbody>
        {oleadas.map((o) => (
          <tr key={o.n}>
            <td>{o.n}</td>
            <td>{o.hora}</td>
            <td>{marcaDeLaOleada(o)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function HojaDiaD({ guia }: { guia: GuiaDeCarrera }) {
  const g = guia;
  const llegada =
    g.luz?.llegada_desde && g.duracion_tipica_min
      ? {
          hora: g.luz.llegada_desde,
          texto: `Llegada de un tiempo típico (${fmtDuracionTipica(g.duracion_tipica_min)})`,
        }
      : null;
  const filas = filasDelDiaD(g.dia_d, g.luz, llegada);
  const conOleadas =
    !!g.dia_d?.segun_oleada && (g.dia_d.oleadas?.length ?? 0) > 0;
  return (
    <>
      <Cabecera
        n={g.numeros.dia_d}
        titulo={tituloDe("dia_d", "generico")}
        icono={Clock}
        entradilla={g.textos.dia_d}
      />
      <div className="cuerpo">
        {/* Por oleadas no hay una hora para todos: las filas van «según tu oleada» y, al lado (A4) o debajo, la tabla oficial. */}
        <div className={conOleadas ? "dia-d-oleadas" : undefined}>
          {filas.length === 0 ? (
            <p className="aviso-suave">Sin hora de salida publicada todavía.</p>
          ) : (
            <LineaDeTiempo filas={filas} relativa={!!g.dia_d?.segun_oleada} />
          )}
          {conOleadas ? <TablaDeOleadas oleadas={g.dia_d!.oleadas!} /> : null}
        </div>
        <p className="nota">
          Las horas de la organización mandan. El desayuno, dos o tres horas
          antes de salir, es una pauta general.
        </p>
      </div>
    </>
  );
}

/** La lista de material por grupos, con casillas. La guía y el informe personal (`informe-carrera.tsx`). */
export function ListaDeMaterial({
  material: m,
  llevas = [],
}: {
  material: NonNullable<GuiaDeCarrera["material"]>;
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
                    {/* El informe personal: lo que lleva de sus tomas («7 × Maurten · Gel 100 (1 de reserva)»), debajo. */}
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

/**
 * La hoja del material. Si con las normas no cabe (`normasEnOtraHoja`, lib),
 * sigue en otra con el mismo número, como los alrededores: `parte="lista"`
 * (la lista y el neopreno) y `parte="normas"` (lo que descalifica).
 */
function HojaMaterial({
  guia,
  parte = "todo",
}: {
  guia: GuiaDeCarrera;
  parte?: "todo" | "lista" | "normas";
}) {
  const m = guia.material;
  const conLista = parte !== "normas";
  const conNormas = parte !== "lista";
  return (
    <>
      {conLista ? (
        <Cabecera
          n={guia.numeros.material}
          titulo={tituloDe("material", "generico")}
          icono={Backpack}
        />
      ) : (
        <Cabecera
          n={guia.numeros.material}
          titulo="Lo que descalifica"
          icono={TriangleAlert}
        />
      )}
      <div className="cuerpo">
        {conLista && m && !guia.ocultas.includes("material") && (
          <ListaDeMaterial material={m} />
        )}
        {conLista && m?.neopreno && (
          <p className="nota">
            Neopreno: <strong>{TEXTO_DEL_NEOPRENO[m.neopreno.estado]}</strong> (
            {umbralesDelNeopreno(m.neopreno.reglamento, m.neopreno.distancia_m)}
            ).
          </p>
        )}
        {conNormas && <NormasDeLaCarrera guia={guia} conTitulo={conLista} />}
      </div>
    </>
  );
}

function NormasDeLaCarrera({
  guia,
  conTitulo,
}: {
  guia: GuiaDeCarrera;
  conTitulo: boolean;
}) {
  return (
    <>
      {conTitulo && (
        <h3 className="normas-titulo">
          <TriangleAlert size={17} strokeWidth={2.25} /> Lo que puede
          descalificarte
        </h3>
      )}
      <ul className="normas">
        {guia.normativa.map((f, i) => (
          <li key={i}>
            <strong>{f.que}</strong>
            {f.detalle ? <span>{f.detalle}</span> : null}
            {f.url ? (
              <a href={f.url}>
                ver <ArrowRight size={11} />
              </a>
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}

function HojaAlrededores({
  guia,
  mapa,
  parte,
}: {
  guia: GuiaDeCarrera;
  mapa: string | null;
  parte: "todo" | "mapa" | "listas";
}) {
  const a = guia.alrededores!;
  const ref = cabeceraDeDistancia(a.referencia).toLowerCase();
  const lista = (
    titulo: string,
    Icono: LucideIcon,
    filas: Array<{
      n: number;
      lugar: (typeof a.hoteles)[number]["lugar"];
      extra?: ReactNode;
    }>,
    junto?: ReactNode,
  ) =>
    filas.length === 0 ? null : (
      <div className="lugares">
        <h3>
          <Icono size={16} strokeWidth={2.25} /> {titulo}
          {junto}
        </h3>
        {filas.map((f) => (
          <div key={f.n} className="lugar-fila">
            <span className="num">{f.n}</span>
            <span className="lugar-nombre">
              <EnlaceAlMapa enlace={enlaceDelSitio(f.lugar)} nombre={f.lugar.nombre}>{f.lugar.nombre}</EnlaceAlMapa>
              {f.lugar.datos.estrellas ? (
                <small> {"★".repeat(f.lugar.datos.estrellas)}</small>
              ) : null}
              {f.extra}
            </span>
            <span className="lugar-dist">
              {distanciaEnLaTabla(f.lugar, a.referencia)}
            </span>
          </div>
        ))}
      </div>
    );
  // Sin horario en OSM no se dice nada: solo el nombre y la distancia (y si falta uno, el otro).
  const apertura = (s: (typeof a.supermercados)[number]) => {
    const h = a.dias ? horariosQueSeVen(s) : [];
    return h.length === 0 ? null : (
      <small className="apertura">
        {h.map((x) => (
          <span key={x.dia} className={x.texto === "cerrado" ? "cerrado" : ""}>
            {x.dia === "vispera" ? "víspera" : "día D"}: {x.texto}
          </span>
        ))}
      </small>
    );
  };
  const hayHorarios = [...a.supermercados, ...a.farmacias].some((s) => a.dias && horariosQueSeVen(s).length > 0);
  const dormir = lista("Dormir", Hotel, a.hoteles);
  const supermercados = lista(
    "Supermercados",
    ShoppingCart,
    a.supermercados.map((s) => ({ ...s, extra: apertura(s) })),
  );
  const farmacias = lista(
    "Farmacias",
    Pill,
    a.farmacias.map((s) => ({ ...s, extra: apertura(s) })),
  );
  // El 112, en el título de «Urgencias» (una línea menos: deja sitio al mapa); sin urgencias, suelto.
  const emergencias = (
    <span className="emergencia-112">
      <HeartPulse size={14} strokeWidth={2.25} /> Emergencias{" "}
      <strong>112</strong>
    </span>
  );
  const urgencias = lista("Urgencias", Hospital, a.urgencias, emergencias);
  const sinUrgencias = a.urgencias.length === 0 && (
    <p className="emergencia-suelta">{emergencias}</p>
  );
  const transporte = lista("Transporte", TrainFront, a.estaciones);
  const distancias = `Distancias ${ref}, en línea recta.`;
  const HORARIOS =
    "Horarios de OpenStreetMap: pueden no estar al día y cambian en festivos. Confírmalos antes de ir.";
  return (
    <>
      {parte !== "listas" ? (
        <Cabecera
          n={guia.numeros.alrededores}
          titulo={tituloDe("entorno", "generico")}
          icono={MapPin}
          entradilla={guia.textos.alrededores}
        />
      ) : (
        <Cabecera
          n={guia.numeros.alrededores}
          titulo="Compra y salud"
          icono={ShoppingCart}
        />
      )}
      {/* El mapa y lo que significa cada número, en la MISMA hoja: nada se parte entre páginas. */}
      {mapa && (
        <img
          className="mapa a-sangre"
          src={mapa}
          alt={
            parte === "listas"
              ? "Mapa de compra y salud cerca de la salida"
              : "Mapa de los alrededores de la salida"
          }
        />
      )}
      <div className="cuerpo">
        {parte === "todo" ? (
          // A4: todo en una hoja, en dos columnas que pesan lo mismo.
          <>
            <p className="nota">{distancias}</p>
            <div className="dos-columnas alrededores-columnas">
              <div>
                {dormir}
                {urgencias}
                {sinUrgencias}
                {transporte}
              </div>
              <div>
                {supermercados}
                {farmacias}
                {hayHorarios && <p className="nota">{HORARIOS}</p>}
              </div>
            </div>
          </>
        ) : parte === "mapa" ? (
          // Móvil, primera hoja: dormir y transporte (su mapa: la salida, la meta y esos números).
          <>
            <p className="nota">{distancias}</p>
            {dormir}
            {transporte}
          </>
        ) : (
          // Móvil, «Compra y salud»: súper, farmacia y urgencias (su mapa: la salida y esos números).
          <>
            {supermercados}
            {farmacias}
            {urgencias}
            {sinUrgencias}
            <p className="nota">
              {distancias}
              {hayHorarios ? ` ${HORARIOS}` : ""}
            </p>
          </>
        )}
      </div>
    </>
  );
}

function HojaCierre({ guia }: { guia: GuiaDeCarrera }) {
  const c = guia.contacto;
  const boton = c.whatsapp_url ?? c.correo_url;
  const paraElGrupo = enlaceParaElGrupo({ carrera: guia.carrera.nombre, entrenador: c.entrenador, enlace: c.llamada.enlace });
  const ICONO: Record<(typeof c.llamada.lista)[number], LucideIcon> = {
    tomas: Zap,
    ritmo: Route,
    dia_con_oleadas: Clock,
    dia_sin_oleadas: Clock,
    previos: Utensils,
  };
  return (
    <div className="cierre">
      <div className="cierre-velo" />
      <div className="cierre-dentro">
        <span className="antetitulo claro">
          <Lock size={14} strokeWidth={2.25} /> {CIERRE_DE_LA_GUIA.antetitulo}
        </span>
        <h2>{CIERRE_DE_LA_GUIA.titulo}</h2>
        {guia.textos.cierre && (
          <p className="cierre-texto">{guia.textos.cierre}</p>
        )}
        <ul className="cierre-lista">
          {c.llamada.lista.map((k) => {
            const I = ICONO[k];
            return (
              <li key={k}>
                <I size={16} strokeWidth={2.25} /> {CIERRE_DE_LA_GUIA.lista[k]}
              </li>
            );
          })}
        </ul>
        <div className={`cierre-llamada${c.llamada.enlace ? " con-qr" : ""}`}>
          <strong>{c.llamada.pregunta}</strong>
          <span>
            <MessageCircle size={18} strokeWidth={2.25} /> {c.llamada.accion}
          </span>
          {c.llamada.enlace && (
            <>
              <CodigoQrDelEnlace
                className="cierre-qr"
                enlace={c.llamada.enlace}
                titulo={`${PASALA_A_TU_GRUPO.qr_cierre}: ${c.llamada.enlace}`}
              />
              <a className="cierre-enlace" href={c.llamada.enlace}>
                Entra aquí →
              </a>
            </>
          )}
        </div>
        {/* Con el formulario, la llamada es él (con su QR) y escribirle queda en una línea; sin él, el botón grande. */}
        {c.llamada.enlace ? (
          boton ? (
            <p className="cierre-contacto">
              o escríbeme
              {c.whatsapp_url ? (
                <a href={c.whatsapp_url}>
                  <MessageCircle size={14} strokeWidth={2.25} /> por WhatsApp
                </a>
              ) : null}
              {c.whatsapp_url && c.correo_url ? " o " : null}
              {c.correo_url ? (
                <a href={c.correo_url}>
                  <Mail size={14} strokeWidth={2.25} /> a {c.correo}
                </a>
              ) : null}
            </p>
          ) : null
        ) : (
          <>
            {boton ? (
              <a className="boton" href={boton}>
                {c.whatsapp_url ? (
                  <MessageCircle size={20} strokeWidth={2.25} />
                ) : (
                  <Mail size={20} strokeWidth={2.25} />
                )}{" "}
                {c.whatsapp_url ? "Escríbeme por WhatsApp" : "Escríbeme un correo"}
              </a>
            ) : null}
            {c.whatsapp_url && c.correo_url && (
              <a className="boton-2" href={c.correo_url}>
                <Mail size={16} strokeWidth={2.25} /> o escríbeme a {c.correo}
              </a>
            )}
          </>
        )}
        <div className="cierre-grupo">
          <Users size={18} strokeWidth={2.25} />
          <p>
            <strong>{PASALA_A_TU_GRUPO.titulo}</strong> {PASALA_A_TU_GRUPO.texto}
          </p>
          {paraElGrupo ? (
            <a className="cierre-grupo-boton" href={paraElGrupo}>
              <Share2 size={14} strokeWidth={2.5} /> {PASALA_A_TU_GRUPO.boton}
            </a>
          ) : null}
        </div>
        <div className="cierre-firma">
          {c.entrenador && <strong>{c.entrenador}</strong>}
          <LogoNexo tono="oscuro" alto={26} />
        </div>
        <p className="cierre-legal">
          {INDEPENDIENTE} {DESCARGO_CORTO}
        </p>
      </div>
    </div>
  );
}

/* ── La guía ─────────────────────────────────────────────────────────────── */

export function GuiaCarrera({
  guia,
  formato,
  mapas,
  marcaDePrueba,
  atribucionDelTiempo,
}: PropsDeLaGuia) {
  const g = guia;
  const foto = (i: number) => g.fotos.secciones[i] ?? null;
  const fotoFrase = g.fotos.secciones.at(-1) ?? null;
  const hojas: Hoja[] = [];
  const conFoto = (f: FotoDeLaGuia | null): ReactNode[] =>
    f ? [<CreditoDeFoto key="f" foto={f} />] : [];

  const se = (k: HojaOcultable) => !g.ocultas.includes(k);
  const osm = [ATRIBUCION_OSM];
  // Cada hoja, por su clave; el ORDEN es el de `HOJAS_DE_LA_GUIA` (lib), el mismo que la tabla de la revisión.
  const pintar: Record<HojaDeLaGuia, () => Hoja[]> = {
    portada: () => [
      {
        clave: "portada",
        clase: "sin-margen",
        atrib: conFoto(g.fotos.portada),
        cuerpo: <Portada guia={g} />,
      },
    ],
    carrera: () => [
      {
        clave: "carrera",
        atrib: conFoto(foto(0)),
        cuerpo: <HojaCarrera guia={g} />,
      },
    ],
    tiempo: () => [
      {
        clave: "tiempo",
        atrib: atribucionDelTiempo
          ? [atribucionDelTiempo, "Sol: cálculo propio (NOAA)"]
          : ["Sol: cálculo propio (NOAA)"],
        cuerpo: <HojaTiempo guia={g} />,
      },
    ],
    recorrido: () => {
      if (!se("recorrido")) return [];
      // El trazado de OSM (ODbL) se atribuye también al pie; el crédito del mapa va impreso bajo cada mapa.
      const atrib = [
        ...(g.recorrido.perfiles.some((p) => p.credito.linea === "osm")
          ? [ATRIBUCION_TRAZADO_OSM]
          : []),
        ...(g.recorrido.perfiles.some((p) => p.credito.dem)
          ? [ATRIBUCION_DEM]
          : []),
      ];
      if (recorridoPorTramos(g))
        return g.recorrido.perfiles.map((p, i) => ({
          clave: i === 0 ? "recorrido" : `recorrido-${p.tramo}`,
          atrib,
          cuerpo: <HojaRecorrido guia={g} formato={formato} tramo={p.tramo} />,
        }));
      return [
        {
          clave: "recorrido",
          atrib,
          cuerpo: <HojaRecorrido guia={g} formato={formato} />,
        },
        ...(g.recorrido.ritmo
          ? [{ clave: "ritmo", atrib, cuerpo: <HojaRitmo guia={g} /> }]
          : []),
      ];
    },
    frase: () =>
      se("frase") && g.textos.frases[0]
        ? [
            {
              clave: "frase",
              clase: "sin-margen",
              atrib: conFoto(fotoFrase),
              cuerpo: (
                <HojaFrase
                  guia={g}
                  frase={g.textos.frases[0]}
                  foto={fotoFrase}
                />
              ),
            },
          ]
        : [],
    avituallamientos: () => [
      {
        clave: "avituallamientos",
        atrib: [],
        cuerpo: <HojaAvituallamientos guia={g} conComer={false} />,
      },
    ],
    comer: () => [
      { clave: "comer", atrib: [], cuerpo: <HojaComerSola guia={g} /> },
    ],
    logistica: () =>
      se("logistica")
        ? [
            {
              clave: "logistica",
              atrib: [],
              cuerpo: <HojaLogistica guia={g} />,
            },
          ]
        : [],
    dia_d: () =>
      se("dia_d")
        ? [{ clave: "dia_d", atrib: [], cuerpo: <HojaDiaD guia={g} /> }]
        : [],
    material: () =>
      normasEnOtraHoja(g, formato)
        ? [
            {
              clave: "material",
              atrib: [],
              cuerpo: <HojaMaterial guia={g} parte="lista" />,
            },
            {
              clave: "normas",
              atrib: [],
              cuerpo: <HojaMaterial guia={g} parte="normas" />,
            },
          ]
        : [{ clave: "material", atrib: [], cuerpo: <HojaMaterial guia={g} /> }],
    // El mapa y su lista, siempre en la misma hoja. En A4 cabe todo en una; en móvil, dos hojas
    // («Alrededores»: dormir; «Compra y salud») y cada una con su mapa (`puntosDelMapaDe`, lib).
    alrededores: () =>
      !g.alrededores || !se("entorno")
        ? []
        : formato === "a4"
          ? [
              {
                clave: "alrededores",
                atrib: mapas.alrededores ? [ATRIBUCION_DEL_MAPA] : osm,
                cuerpo: (
                  <HojaAlrededores
                    guia={g}
                    mapa={mapas.alrededores}
                    parte="todo"
                  />
                ),
              },
            ]
          : [
              {
                clave: "alrededores",
                atrib: mapas.alrededores ? [ATRIBUCION_DEL_MAPA] : osm,
                cuerpo: (
                  <HojaAlrededores
                    guia={g}
                    mapa={mapas.alrededores}
                    parte="mapa"
                  />
                ),
              },
              {
                clave: "compra",
                atrib: mapas.compra ? [ATRIBUCION_DEL_MAPA] : osm,
                cuerpo: (
                  <HojaAlrededores
                    guia={g}
                    mapa={mapas.compra ?? null}
                    parte="listas"
                  />
                ),
              },
            ],
    cierre: () => [
      {
        clave: "cierre",
        clase: "sin-margen",
        atrib: [],
        cuerpo: <HojaCierre guia={g} />,
      },
    ],
  };
  for (const h of HOJAS_DE_LA_GUIA) hojas.push(...pintar[h.hoja]());

  const total = hojas.length;
  return (
    <main className={`guia ${formato}`}>
      {hojas.map((h, i) => (
        <section
          key={h.clave}
          className={`hoja hoja-${h.clave} ${h.clase ?? ""}`}
          data-hoja={h.clave}
        >
          {marcaDePrueba && <div className="marca-prueba">{marcaDePrueba}</div>}
          <div className="hoja-dentro">{h.cuerpo}</div>
          <Pie
            n={i + 1}
            total={total}
            guia={g}
            extra={[
              ...h.atrib,
              ...(i === 0 || h.clave === "cierre" ? [] : [INDEPENDIENTE]),
            ]}
          />
        </section>
      ))}
    </main>
  );
}
