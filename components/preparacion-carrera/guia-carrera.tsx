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
import type { ReactNode } from "react";
import {
  Apple,
  ArrowRight,
  Backpack,
  CalendarDays,
  CircleCheck,
  Clock,
  CupSoda,
  Droplet,
  Flag,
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
  ShieldAlert,
  ShoppingCart,
  Sun,
  Sunrise,
  Sunset,
  Thermometer,
  Ticket,
  TrainFront,
  TriangleAlert,
  Users,
  Utensils,
  Wind,
  Zap,
  type LucideIcon,
} from "lucide-react";

import { ATRIBUCION_OSM, cabeceraDeDistancia, distanciaEnLaTabla } from "@/lib/preparacion-carrera/entorno-del-informe";
import { fmtHoraDelDiaD, TEXTO_DEL_DIA_D } from "@/lib/preparacion-carrera/dia-d";
import type { ClaseDeAvituallamiento } from "@/lib/preparacion-carrera/estrategia-avituallamientos";
import type { DatoDePortada, FotoDeLaGuia, GuiaDeCarrera, HojaOcultable } from "@/lib/preparacion-carrera/guia-carrera";
import { fmtDuracionTipica } from "@/lib/preparacion-carrera/guia-carrera";
import { CONSULTA_ANTES, DESCARGO_CORTO, nombreDeLaDisciplina, PAUTAS_DE_COMER_Y_BEBER, PRUEBA_CORTA, SENALES_DE_ALARMA } from "@/lib/preparacion-carrera/guia-textos";
import { fmtFecha } from "@/lib/preparacion-carrera/informe";
import { horarioDelDia } from "@/lib/preparacion-carrera/logistica";
import { fmtDiferencia } from "@/lib/preparacion-carrera/luz";
import { TEXTO_DE_MATERIAL, TEXTO_DEL_NEOPRENO, tituloDelGrupo, umbralesDelNeopreno } from "@/lib/preparacion-carrera/material";

export type FormatoDeLaGuia = "movil" | "a4";

export interface PropsDeLaGuia {
  guia: GuiaDeCarrera;
  formato: FormatoDeLaGuia;
  /** PNG en `data:` (los pinta `scripts/guia-carrera/mapa.ts`). */
  mapas: { recorrido: string | null; alrededores: string | null };
  /** Con relieve de Mapterhorn (solo con GPX). */
  conRelieve: boolean;
  /** «Prueba interna: no repartir» (previsión del plan gratuito de Open-Meteo). */
  marcaDePrueba: string | null;
  /** La atribución de la previsión, si la hay. */
  atribucionDelTiempo: string | null;
}

const ATRIBUCION_MAPA = "Mapa: OpenFreeMap © OpenMapTiles · Datos © OpenStreetMap contributors";
const INDEPENDIENTE = "Guía independiente: no es de la organización ni está avalada por ella. Manda siempre el reglamento oficial.";

/* ── Piezas ──────────────────────────────────────────────────────────────── */

/** El logotipo de Nexo: la N (dos trazos y la diagonal latón) + «exo» (docs/marca/HANDOFF.md). */
export function LogoNexo({ tono = "claro", alto = 18 }: { tono?: "claro" | "oscuro"; alto?: number }) {
  const tinta = tono === "claro" ? "#121A26" : "#F7F5F0";
  const laton = tono === "claro" ? "#B08A4A" : "#C9A468";
  const id = `corte-${tono}`;
  return (
    <span className="logo" style={{ fontSize: alto, color: tinta }}>
      <svg viewBox="12 9.5 40 45" aria-hidden="true">
        <defs>
          <mask id={id}>
            <rect x="0" y="0" width="64" height="64" fill="#fff" />
            <path d="M17 14L47 50" stroke="#000" strokeWidth="15" strokeLinecap="round" />
          </mask>
        </defs>
        <path d="M17 50V14M47 50V14" stroke={tinta} strokeWidth="9" strokeLinecap="round" mask={`url(#${id})`} />
        <path d="M17 14L47 50" stroke={laton} strokeWidth="9" strokeLinecap="round" />
      </svg>
      exo
    </span>
  );
}

function Pie({ n, total, guia, extra }: { n: number; total: number; guia: GuiaDeCarrera; extra: ReactNode[] }) {
  return (
    <footer className="pie">
      <div className="pie-linea">
        <span>
          Guía de carrera · {guia.carrera.nombre}
          {guia.contacto.entrenador ? ` · ${guia.contacto.entrenador} con Nexo` : " · Nexo"}
        </span>
        <span className="pie-n">
          {n}/{total}
        </span>
      </div>
      {extra.length > 0 && <div className="pie-atrib">{extra.map((x, i) => <span key={i}>{x}</span>)}</div>}
    </footer>
  );
}

function CreditoDeFoto({ foto }: { foto: FotoDeLaGuia }) {
  return (
    <>
      Foto: <a href={foto.origen_url}>{foto.autor}</a>, {foto.licencia_url ? <a href={foto.licencia_url}>{foto.licencia}</a> : foto.licencia}, Wikimedia Commons
    </>
  );
}

function Cabecera({ n, titulo, entradilla, foto, icono: Icono }: { n: number; titulo: string; entradilla?: string; foto?: FotoDeLaGuia | null; icono: LucideIcon }) {
  return (
    <header className={`cabecera${foto ? " con-foto" : ""}`} style={foto ? { backgroundImage: `url(${foto.src})` } : undefined}>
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

const ICONO_DE_CLASE: Record<ClaseDeAvituallamiento, { icono: LucideIcon; texto: string }> = {
  agua: { icono: Droplet, texto: "Agua" },
  isotonica: { icono: CupSoda, texto: "Isotónica" },
  gel: { icono: Zap, texto: "Geles" },
  solido: { icono: Apple, texto: "Sólido" },
  otro: { icono: Package, texto: "Otros" },
};

const km = (x: number) => x.toLocaleString("es-ES", { maximumFractionDigits: 1 });

/* ── Las hojas ───────────────────────────────────────────────────────────── */

type Hoja = { clave: string; atrib: ReactNode[]; cuerpo: ReactNode; clase?: string };

function Portada({ guia }: { guia: GuiaDeCarrera }) {
  const g = guia;
  const foto = g.fotos.portada;
  return (
    <div className="portada" style={foto ? { backgroundImage: `url(${foto.src})` } : undefined}>
      <div className="portada-velo" />
      <div className="portada-arriba">
        <span className="sello-guia">Guía de carrera</span>
        <span className="portada-disciplina">{nombreDeLaDisciplina(g.carrera.disciplina)}</span>
      </div>
      <div className="portada-centro">
        <p className="portada-fecha">
          <CalendarDays size={16} strokeWidth={2.25} /> {g.carrera.fecha_texto}
          {g.carrera.ciudad ? (
            <>
              {" "}
              · <MapPin size={16} strokeWidth={2.25} /> {g.carrera.ciudad}
            </>
          ) : null}
        </p>
        <h1>{g.carrera.nombre}</h1>
        <p className="portada-titular">{g.textos.portada.titular}</p>
        <div className="datos">
          {g.portada.map((d) => {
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
        {g.dias_que_faltan !== null && g.dias_que_faltan >= 0 && (
          <div className="cuenta">
            <strong>{g.dias_que_faltan}</strong>
            <span>
              días para la salida
              <br />
              <small>a {fmtFecha(g.generada, true, false)}</small>
            </span>
          </div>
        )}
        <div className="presenta">
          {g.contacto.entrenador ? (
            <>
              <span className="presenta-de">Presentada por</span>
              <strong>{g.contacto.entrenador}</strong>
            </>
          ) : null}
          <LogoNexo tono="oscuro" alto={22} />
        </div>
      </div>
    </div>
  );
}

/** La nota del entrenador (enmienda `nota.cabecera`), arriba: la primera hoja tras la portada. */
function NotaDelEntrenador({ guia }: { guia: GuiaDeCarrera }) {
  if (!guia.nota) return null;
  return (
    <blockquote className="nota-del-entrenador">
      <span>{guia.contacto.entrenador ? `Nota de ${guia.contacto.entrenador}` : "Nota de tu entrenador"}</span>
      {guia.nota}
    </blockquote>
  );
}

function HojaCarrera({ guia }: { guia: GuiaDeCarrera }) {
  const g = guia;
  const l = g.logistica;
  const filas: Array<{ icono: LucideIcon; que: string; valor: ReactNode }> = [];
  if (l?.salida?.lugar) filas.push({ icono: Flag, que: "Salida", valor: l.salida.lugar });
  if (l?.meta?.lugar) filas.push({ icono: Flag, que: "Meta", valor: l.meta.lugar });
  if (g.carrera.hora_salida) filas.push({ icono: Clock, que: "Hora", valor: g.carrera.nota_salida ?? g.carrera.hora_salida });
  if (g.carrera.tipo_circuito) filas.push({ icono: Route, que: "Circuito", valor: g.carrera.tipo_circuito });
  if (g.carrera.corte) filas.push({ icono: TriangleAlert, que: "Tiempo límite", valor: g.carrera.corte });
  if (g.carrera.sello) filas.push({ icono: ShieldAlert, que: "Sello", valor: g.carrera.sello.replace(/\s*\([^)]*\)\s*/g, " ").trim() });
  return (
    <>
      <Cabecera n={g.numeros.carrera} titulo="La carrera" icono={Route} foto={g.fotos.secciones[0] ?? null} />
      <div className="cuerpo">
        <NotaDelEntrenador guia={g} />
        <p className="destacado">{g.textos.carrera.entradilla}</p>
        <div className="dos-columnas">
          <div className="prosa">
            {g.textos.carrera.parrafos.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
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
        </div>
        <p className="fuente">
          Datos: <a href={g.carrera.web_oficial ?? g.carrera.normativa_url ?? "#"}>{(g.carrera.web_oficial ?? g.carrera.normativa_url ?? "").replace(/^https?:\/\//, "")}</a>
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
  const aMin = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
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
    .map((m, i) => `${i === 0 ? "M" : "L"}${x(m).toFixed(1)},${yArco(m).toFixed(1)}`)
    .join(" ");
  const salida = guia.carrera.hora_salida ? aMin(guia.carrera.hora_salida) : null;
  const llegada = luz.llegada_desde ? aMin(luz.llegada_desde) : null;
  const marca = (min: number, texto: string, color: string, arriba: boolean) => (
    <g>
      <line x1={x(min)} x2={x(min)} y1={H - 26} y2={arriba ? 18 : 40} stroke={color} strokeWidth="2" strokeDasharray="3 3" />
      <circle cx={x(min)} cy={yArco(min)} r="6" fill={color} stroke="#fff" strokeWidth="2" />
      <text x={x(min)} y={arriba ? 12 : 34} textAnchor="middle" className="arco-marca" fill={color}>
        {texto}
      </text>
    </g>
  );
  return (
    <svg className="arco" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="El Sol el día de la carrera">
      <defs>
        <linearGradient id="dia" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#efd5ab" />
          <stop offset="1" stopColor="#f7f5f0" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${ruta} L${x(p)},${H - 26} L${x(a)},${H - 26} Z`} fill="url(#dia)" />
      <path d={ruta} fill="none" stroke="#b08a4a" strokeWidth="3" strokeLinecap="round" />
      <line x1="12" x2={W - 12} y1={H - 26} y2={H - 26} stroke="#121a26" strokeOpacity=".25" />
      <text x={x(a)} y={H - 8} textAnchor="middle" className="arco-hora">
        {luz.amanecer}
      </text>
      <text x={x(p)} y={H - 8} textAnchor="middle" className="arco-hora">
        {luz.puesta}
      </text>
      {salida !== null && marca(salida, `Salida ${guia.carrera.hora_salida}`, "#121a26", true)}
      {llegada !== null && llegada < p + 60 && marca(llegada, `Meta ~${luz.llegada_desde}`, "#7d5f2c", false)}
    </svg>
  );
}

function HojaTiempo({ guia }: { guia: GuiaDeCarrera }) {
  const g = guia;
  const c = g.tiempo.clima;
  const prevision = g.tiempo.origen === "prevision";
  const celdas: Array<{ icono: LucideIcon; valor: string; texto: string }> = [];
  if (c?.aire_min_c != null && c.aire_max_c != null) celdas.push({ icono: Thermometer, valor: `${km(c.aire_min_c)}–${km(c.aire_max_c)} °C`, texto: "aire" });
  if (c?.viento_kmh != null) celdas.push({ icono: Wind, valor: `${km(c.viento_kmh)} km/h`, texto: "viento" });
  if (c?.humedad_pct != null) celdas.push({ icono: Droplet, valor: `${km(c.humedad_pct)} %`, texto: "humedad" });
  if (c?.wbgt_c != null) celdas.push({ icono: Sun, valor: `${km(c.wbgt_c)} °C`, texto: "WBGT máx." });
  if (c?.agua_c != null) celdas.push({ icono: Droplet, valor: `${km(c.agua_c)} °C`, texto: "agua" });
  const luz = g.luz;
  return (
    <>
      <Cabecera n={g.numeros.tiempo} titulo="El tiempo y la luz" icono={Sun} />
      <div className="cuerpo">
        <div className={`tiempo ${prevision ? "es-prevision" : "es-tipico"}${c ? "" : " sin-dato"}`}>
          <span className="tiempo-etiqueta">{prevision ? "Previsión" : c ? "Clima típico del mes" : "Sin clima típico"}</span>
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
          {!prevision && (
            <p className="tiempo-nota">
              <Clock size={13} strokeWidth={2.25} /> La previsión real se puede dar a partir de 16 días antes de la carrera.
            </p>
          )}
        </div>
        <p>{g.textos.tiempo}</p>
        {luz && (
          <div className="luz">
            <ArcoDelSol guia={g} />
            <div className="luz-datos">
              {luz.amanecer && (
                <span>
                  <Sunrise size={16} strokeWidth={2} /> Amanece <strong>{luz.amanecer}</strong>
                </span>
              )}
              {luz.puesta && (
                <span>
                  <Sunset size={16} strokeWidth={2} /> Se pone <strong>{luz.puesta}</strong>
                </span>
              )}
              {luz.diferencia_peninsula_min !== null && <span>Hora local: {fmtDiferencia(luz.diferencia_peninsula_min)} respecto a la península</span>}
            </div>
            {g.duracion_tipica_min && luz.llegada_desde && (
              <p className="nota">
                «Meta ~{luz.llegada_desde}»: la llegada de un tiempo típico de {fmtDuracionTipica(g.duracion_tipica_min)}, no la tuya. {luz.salida_antes_del_amanecer ? "Se sale antes de que amanezca." : ""}
              </p>
            )}
          </div>
        )}
      </div>
    </>
  );
}

/** La regla de km: los puestos sobre la distancia, por clase. */
function ReglaDeKm({ guia }: { guia: GuiaDeCarrera }) {
  const t = guia.avituallamientos.find((x) => x.tramo === "carrera") ?? guia.avituallamientos[0];
  const total = t?.distancia_km ?? guia.carrera.distancia_km;
  if (!t || !total || t.puestos.length === 0) return null;
  const W = 340;
  const x = (k: number) => 14 + (k / total) * (W - 28);
  const marcas = [0, ...Array.from({ length: Math.floor(total / 5) }, (_, i) => (i + 1) * 5)].filter((k) => k < total - 1.5);
  return (
    <svg className="regla" viewBox={`0 0 ${W} 92`} role="img" aria-label="Los avituallamientos sobre el recorrido">
      <line x1={x(0)} x2={x(total)} y1="46" y2="46" stroke="#121a26" strokeWidth="5" strokeLinecap="round" />
      {marcas.map((k) => (
        <g key={k}>
          <line x1={x(k)} x2={x(k)} y1="52" y2="58" stroke="#121a26" strokeOpacity=".4" />
          <text x={x(k)} y="72" textAnchor="middle" className="regla-km">
            {k}
          </text>
        </g>
      ))}
      <text x={x(total)} y="72" textAnchor="end" className="regla-km fuerte">
        {km(total)}
      </text>
      {t.puestos.map((p) => {
        const gel = p.clases.includes("gel");
        const solido = p.clases.includes("solido");
        return (
          <g key={p.km}>
            <circle cx={x(p.km)} cy="46" r={gel ? 7 : 5.5} fill={gel ? "#b08a4a" : solido ? "#2a4a7a" : "#0891b2"} stroke="#fff" strokeWidth="2" />
            {gel && (
              <text x={x(p.km)} y="30" textAnchor="middle" className="regla-gel">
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

function Perfil({ guia }: { guia: GuiaDeCarrera }) {
  const p = guia.recorrido.perfil;
  if (!p) return null;
  const W = 340;
  const H = 120;
  const rango = Math.max(20, p.max_m - p.min_m);
  const x = (k: number) => 8 + (k / p.distancia_km) * (W - 16);
  const y = (e: number) => H - 20 - ((e - p.min_m) / rango) * (H - 36);
  const linea = p.puntos.map((q, i) => `${i === 0 ? "M" : "L"}${x(q.km).toFixed(1)},${y(q.ele).toFixed(1)}`).join(" ");
  return (
    <figure className="perfil">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Perfil de desnivel">
        <defs>
          <linearGradient id="perfil" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#b08a4a" stopOpacity=".55" />
            <stop offset="1" stopColor="#b08a4a" stopOpacity=".05" />
          </linearGradient>
        </defs>
        <path d={`${linea} L${x(p.distancia_km)},${H - 20} L${x(0)},${H - 20} Z`} fill="url(#perfil)" />
        <path d={linea} fill="none" stroke="#7d5f2c" strokeWidth="2.25" strokeLinejoin="round" />
      </svg>
      <figcaption>
        <Mountain size={14} strokeWidth={2.25} /> +{p.subida_m} m · −{p.bajada_m} m · de {p.min_m} a {p.max_m} m (del GPX oficial)
      </figcaption>
    </figure>
  );
}

function HojaRecorrido({ guia, mapa }: { guia: GuiaDeCarrera; mapa: string | null }) {
  const g = guia;
  return (
    <>
      <Cabecera n={g.numeros.recorrido} titulo="El recorrido" icono={Route} entradilla={g.textos.recorrido} />
      {mapa ? (
        <img className="mapa a-sangre" src={mapa} alt="Mapa de la salida y la meta" />
      ) : g.recorrido.salida || g.recorrido.meta ? (
        <p className="cuerpo aviso-suave">
          <MapPin size={14} /> Salida: {g.recorrido.salida?.lugar ?? "—"} · Meta: {g.recorrido.meta?.lugar ?? "—"}
        </p>
      ) : (
        <p className="cuerpo aviso-suave">
          <MapPin size={14} /> Sin mapa: la salida y la meta aún no están situadas.
        </p>
      )}
      <div className="cuerpo">
        <Perfil guia={g} />
        <ReglaDeKm guia={g} />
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
        {!g.recorrido.perfil && (
          <p className="nota">
            <Mountain size={13} strokeWidth={2.25} /> La organización no publica un GPX del recorrido: sin perfil de desnivel. El plano oficial, en su web.
          </p>
        )}
      </div>
    </>
  );
}

function HojaFrase({ guia, frase, foto }: { guia: GuiaDeCarrera; frase: string; foto: FotoDeLaGuia | null }) {
  return (
    <div className="frase" style={foto ? { backgroundImage: `url(${foto.src})` } : undefined}>
      <div className="frase-velo" />
      <blockquote>
        <span className="comillas">“</span>
        {frase}
      </blockquote>
      <p className="frase-firma">{guia.carrera.nombre}</p>
    </div>
  );
}

function HojaAvituallamientos({ guia, conComer }: { guia: GuiaDeCarrera; conComer: boolean }) {
  const g = guia;
  return (
    <>
      <Cabecera n={g.numeros.avituallamientos} titulo="Avituallamientos" icono={CupSoda} entradilla={g.textos.avituallamientos} />
      <div className="cuerpo">
        {g.avituallamientos.length === 0 && <p className="aviso-suave">La organización aún no ha publicado los puntos de avituallamiento.</p>}
        {g.avituallamientos.map((t) => (
          <div key={t.tramo} className="tabla-av">
            {g.carrera.triatlon && <h3>{t.tramo === "bici" ? "En la bici" : "Corriendo"}</h3>}
            <div className="av-cab">
              <span>km</span>
              <span>qué dan</span>
              <span>desde el anterior</span>
            </div>
            {t.puestos.map((p) => (
              <div key={p.km} className={`av-fila${p.clases.includes("gel") ? " con-gel" : ""}`}>
                <strong className="av-km">{km(p.km)}</strong>
                <span className="av-iconos">
                  {p.clases.map((c) => {
                    const I = ICONO_DE_CLASE[c].icono;
                    return (
                      <span key={c} className={`chip chip-${c}`}>
                        <I size={13} strokeWidth={2.25} /> {ICONO_DE_CLASE[c].texto}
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
        <p className="fuente">
          Según publica la organización{g.carrera.fuentes["avituallamientos"] ? <> (<a href={g.carrera.fuentes["avituallamientos"]}>fuente</a>)</> : null}. Pueden cambiar: manda la organización.
        </p>
        {conComer && <BloqueComer guia={g} />}
      </div>
    </>
  );
}

function BloqueComer({ guia, conTitulo = true }: { guia: GuiaDeCarrera; conTitulo?: boolean }) {
  const g = guia;
  const cb = g.comer_y_beber;
  const supers = g.alrededores?.supermercados ?? [];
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
        {cb.geles_km.length > 0 && (
          <div className="tarjeta">
            <Zap size={18} strokeWidth={2} />
            <strong>km {cb.geles_km.map(km).join(" · ")}</strong>
            <span>dan geles</span>
          </div>
        )}
        {supers.length > 0 && (
          <div className="tarjeta">
            <ShoppingCart size={18} strokeWidth={2} />
            <strong>
              {supers.filter((s) => s.dia_antes !== "cerrado" && s.dia_antes !== "sin horario en OSM").length} de {supers.length}
            </strong>
            <span>supermercados cerca abren la víspera (ver «Alrededores»)</span>
          </div>
        )}
      </div>
      <ul className="pautas">
        {(cb.corta ? [PRUEBA_CORTA, PAUTAS_DE_COMER_Y_BEBER[0]!] : PAUTAS_DE_COMER_Y_BEBER).map((p) => (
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
        <Lock size={13} strokeWidth={2.25} /> Cuánto comer y beber por hora, y qué los días antes, es personal: va en tu informe, no en esta guía.
      </p>
    </section>
  );
}

function HojaComerSola({ guia }: { guia: GuiaDeCarrera }) {
  return (
    <>
      <Cabecera n={guia.numeros.comer} titulo="Comer y beber" icono={Utensils} entradilla={guia.textos.comer_y_beber} />
      <div className="cuerpo">
        <BloqueComer guia={guia} conTitulo={false} />
      </div>
    </>
  );
}

function HojaLogistica({ guia }: { guia: GuiaDeCarrera }) {
  const l = guia.logistica;
  return (
    <>
      <Cabecera n={guia.numeros.logistica} titulo="Logística" icono={Ticket} entradilla={guia.textos.logistica} />
      <div className="cuerpo">
        {!l && (
          <p className="aviso-suave">
            La organización aún no ha publicado la recogida del dorsal ni la consigna. Mira su web: <a href={guia.carrera.web_oficial ?? "#"}>{guia.carrera.web_oficial}</a>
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
            </p>
            <div className="dias">
              {l.dorsal.dias.map((d) => (
                <div key={d.fecha} className="dia">
                  <span className="dia-semana">{fmtFecha(d.fecha).split(" ")[0]}</span>
                  <strong>{Number(d.fecha.slice(8, 10))}</strong>
                  <span className="dia-mes">{fmtFecha(d.fecha, false, false).replace(/^\d+ de /, "")}</span>
                  <span className="dia-hora">{horarioDelDia(d)}</span>
                </div>
              ))}
            </div>
            {l.dorsal.url && (
              <p className="fuente">
                <a href={l.dorsal.url}>Lo que hay que llevar, en la web oficial</a>
              </p>
            )}
          </div>
        )}
        <div className="rejilla">
          {l?.feria && (
            <div className="tarjeta">
              <Package size={18} strokeWidth={2} />
              <strong>{l.feria.nombre ?? "Feria"}</strong>
              <span>{l.feria.lugar}</span>
            </div>
          )}
          {l?.consigna && (
            <div className="tarjeta">
              <Backpack size={18} strokeWidth={2} />
              <strong>Consigna{l.consigna.cierre ? ` · cierra ${l.consigna.cierre}` : ""}</strong>
              <span>{l.consigna.lugar}</span>
            </div>
          )}
          {l?.cajones?.cierre && (
            <div className="tarjeta">
              <Clock size={18} strokeWidth={2} />
              <strong>Cajones · cierran {l.cajones.cierre}</strong>
              <span>Entra con margen</span>
            </div>
          )}
          {l?.transporte?.nota && (
            <div className="tarjeta ancha">
              <TrainFront size={18} strokeWidth={2} />
              <strong>Cómo llegar</strong>
              <span>{l.transporte.nota}</span>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function HojaDiaD({ guia }: { guia: GuiaDeCarrera }) {
  const g = guia;
  const filas: Array<{ hora: string; orden: string; texto: string; tipo: "regla" | "oficial" | "luz" }> = [];
  for (const f of g.dia_d?.filas ?? []) filas.push({ hora: fmtHoraDelDiaD(f), orden: f.hora, texto: TEXTO_DEL_DIA_D[f.clave], tipo: f.origen.tipo });
  if (g.luz?.amanecer) filas.push({ hora: g.luz.amanecer, orden: g.luz.amanecer, texto: "Amanece", tipo: "luz" });
  if (g.luz?.llegada_desde && g.duracion_tipica_min) filas.push({ hora: `~${g.luz.llegada_desde}`, orden: g.luz.llegada_desde, texto: `Llegada de un tiempo típico (${fmtDuracionTipica(g.duracion_tipica_min)})`, tipo: "luz" });
  filas.sort((a, b) => a.orden.localeCompare(b.orden));
  return (
    <>
      <Cabecera n={g.numeros.dia_d} titulo="El día de la carrera" icono={Clock} entradilla={g.textos.dia_d} />
      <div className="cuerpo">
        {filas.length === 0 ? (
          <p className="aviso-suave">Sin hora de salida publicada todavía.</p>
        ) : (
          <ol className="linea-tiempo">
            {filas.map((f, i) => (
              <li key={i} className={`lt-${f.tipo}${f.texto === "Salida" ? " lt-salida" : ""}`}>
                <span className="lt-hora">{f.hora}</span>
                <span className="lt-texto">{f.texto}</span>
                <span className="lt-de">{f.tipo === "oficial" ? "organización" : f.tipo === "regla" ? "guía general" : ""}</span>
              </li>
            ))}
          </ol>
        )}
        <p className="nota">Las horas de la organización mandan. El desayuno, dos o tres horas antes de salir, es una pauta general.</p>
      </div>
    </>
  );
}

function HojaMaterial({ guia }: { guia: GuiaDeCarrera }) {
  const m = guia.material;
  return (
    <>
      <Cabecera n={guia.numeros.material} titulo="Material y normas" icono={Backpack} />
      <div className="cuerpo">
        {m && !guia.ocultas.includes("material") && (
          <div className="material">
            {m.grupos.map((gr) => (
              <div key={gr.grupo} className="grupo">
                <h3>{tituloDelGrupo(gr.grupo, m.bolsas)}</h3>
                <ul>
                  {gr.items.map((it) => (
                    <li key={it}>
                      <span className="casilla" /> {TEXTO_DE_MATERIAL[it]}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
        {m?.neopreno && (
          <p className="nota">
            Neopreno: <strong>{TEXTO_DEL_NEOPRENO[m.neopreno.estado]}</strong> ({umbralesDelNeopreno(m.neopreno.reglamento, m.neopreno.distancia_m)}).
          </p>
        )}
        <h3 className="normas-titulo">
          <TriangleAlert size={17} strokeWidth={2.25} /> Lo que puede descalificarte
        </h3>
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
      </div>
    </>
  );
}

function HojaAlrededores({ guia, mapa, parte }: { guia: GuiaDeCarrera; mapa: string | null; parte: "todo" | "mapa" | "listas" }) {
  const a = guia.alrededores!;
  const ref = cabeceraDeDistancia(a.referencia).toLowerCase();
  const lista = (titulo: string, Icono: LucideIcon, filas: Array<{ n: number; lugar: (typeof a.hoteles)[number]["lugar"]; extra?: ReactNode }>) =>
    filas.length === 0 ? null : (
      <div className="lugares">
        <h3>
          <Icono size={16} strokeWidth={2.25} /> {titulo}
        </h3>
        {filas.map((f) => (
          <div key={f.n} className="lugar-fila">
            <span className="num">{f.n}</span>
            <span className="lugar-nombre">
              {f.lugar.nombre}
              {f.lugar.datos.estrellas ? <small> {"★".repeat(f.lugar.datos.estrellas)}</small> : null}
              {f.extra}
            </span>
            <span className="lugar-dist">{distanciaEnLaTabla(f.lugar, a.referencia)}</span>
          </div>
        ))}
      </div>
    );
  const apertura = (s: (typeof a.supermercados)[number]) =>
    a.dias ? (
      <small className="apertura">
        <span className={s.dia_antes === "cerrado" ? "cerrado" : ""}>víspera: {s.dia_antes}</span>
        <span className={s.dia_d === "cerrado" ? "cerrado" : ""}>día D: {s.dia_d}</span>
      </small>
    ) : null;
  return (
    <>
      {parte !== "listas" ? (
        <Cabecera n={guia.numeros.alrededores} titulo="Alrededores" icono={MapPin} entradilla={guia.textos.alrededores} />
      ) : (
        <Cabecera n={guia.numeros.alrededores} titulo="Compra y salud" icono={ShoppingCart} />
      )}
      {parte !== "listas" && mapa && <img className="mapa a-sangre" src={mapa} alt="Mapa de los alrededores de la salida" />}
      <div className="cuerpo">
        {parte !== "listas" && <p className="nota">Distancias {ref}, en línea recta.</p>}
        <div className="dos-columnas">
          {parte !== "listas" && lista("Dormir", Hotel, a.hoteles)}
          {parte !== "mapa" &&
            lista(
              "Supermercados",
              ShoppingCart,
              a.supermercados.map((s) => ({ ...s, extra: apertura(s) })),
            )}
          {parte !== "mapa" && lista("Farmacias", Pill, a.farmacias.map((s) => ({ ...s, extra: apertura(s) })))}
          {parte !== "mapa" && lista("Urgencias", Hospital, a.urgencias)}
          {parte !== "mapa" && lista("Transporte", TrainFront, a.estaciones)}
        </div>
        {parte !== "mapa" && (
          <p className="emergencia">
            <HeartPulse size={18} strokeWidth={2.25} /> Emergencias: <strong>112</strong>
          </p>
        )}
        {parte !== "mapa" && <p className="nota">Horarios de OpenStreetMap: pueden no estar al día y cambian en festivos. Confírmalos antes de ir.</p>}
      </div>
    </>
  );
}

function HojaCierre({ guia }: { guia: GuiaDeCarrera }) {
  const c = guia.contacto;
  const boton = c.whatsapp_url ?? c.correo_url;
  return (
    <div className="cierre">
      <div className="cierre-velo" />
      <div className="cierre-dentro">
        <span className="antetitulo claro">
          <Lock size={14} strokeWidth={2.25} /> Lo que esta guía no tiene
        </span>
        <h2>Tu plan personal de nutrición y ritmo</h2>
        <p className="cierre-texto">{guia.textos.cierre}</p>
        <ul className="cierre-lista">
          <li>
            <Zap size={16} strokeWidth={2.25} /> Cuánto comer y beber por hora, para tu tiempo y tu calor
          </li>
          <li>
            <Utensils size={16} strokeWidth={2.25} /> Qué comer los días de antes y el desayuno, a tu medida
          </li>
          <li>
            <Route size={16} strokeWidth={2.25} /> Tu ritmo por kilómetro y cómo repartirlo
          </li>
          <li>
            <CalendarDays size={16} strokeWidth={2.25} /> Las cuatro últimas semanas, día a día
          </li>
        </ul>
        {boton ? (
          <a className="boton" href={boton}>
            {c.whatsapp_url ? <MessageCircle size={20} strokeWidth={2.25} /> : <Mail size={20} strokeWidth={2.25} />} Contacta con tu entrenador
          </a>
        ) : null}
        {c.whatsapp_url && c.correo_url && (
          <a className="boton-2" href={c.correo_url}>
            <Mail size={16} strokeWidth={2.25} /> o escribe a {c.correo}
          </a>
        )}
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

export function GuiaCarrera({ guia, formato, mapas, conRelieve, marcaDePrueba, atribucionDelTiempo }: PropsDeLaGuia) {
  const g = guia;
  const foto = (i: number) => g.fotos.secciones[i] ?? null;
  const atribMapa = conRelieve ? `${ATRIBUCION_MAPA} · Relieve © Mapterhorn` : ATRIBUCION_MAPA;
  const fotoFrase = g.fotos.secciones.at(-1) ?? null;
  const hojas: Hoja[] = [];
  const conFoto = (f: FotoDeLaGuia | null): ReactNode[] => (f ? [<CreditoDeFoto key="f" foto={f} />] : []);

  hojas.push({ clave: "portada", clase: "sin-margen", atrib: conFoto(g.fotos.portada), cuerpo: <Portada guia={g} /> });
  hojas.push({ clave: "carrera", atrib: conFoto(foto(0)), cuerpo: <HojaCarrera guia={g} /> });
  hojas.push({ clave: "tiempo", atrib: atribucionDelTiempo ? [atribucionDelTiempo, "Sol: cálculo propio (NOAA)"] : ["Sol: cálculo propio (NOAA)"], cuerpo: <HojaTiempo guia={g} /> });
  const se = (k: HojaOcultable) => !g.ocultas.includes(k);
  if (se("recorrido")) hojas.push({ clave: "recorrido", atrib: mapas.recorrido ? [atribMapa] : [], cuerpo: <HojaRecorrido guia={g} mapa={mapas.recorrido} /> });
  if (se("frase") && g.textos.frases[0]) hojas.push({ clave: "frase", clase: "sin-margen", atrib: conFoto(fotoFrase), cuerpo: <HojaFrase guia={g} frase={g.textos.frases[0]} foto={fotoFrase} /> });
  hojas.push({ clave: "avituallamientos", atrib: [], cuerpo: <HojaAvituallamientos guia={g} conComer={false} /> });
  hojas.push({ clave: "comer", atrib: [], cuerpo: <HojaComerSola guia={g} /> });
  if (se("logistica")) hojas.push({ clave: "logistica", atrib: [], cuerpo: <HojaLogistica guia={g} /> });
  if (se("dia_d")) hojas.push({ clave: "dia_d", atrib: [], cuerpo: <HojaDiaD guia={g} /> });
  hojas.push({ clave: "material", atrib: [], cuerpo: <HojaMaterial guia={g} /> });
  if (g.alrededores && se("entorno")) {
    const osm = [ATRIBUCION_OSM];
    hojas.push({ clave: "alrededores", atrib: mapas.alrededores ? [atribMapa] : osm, cuerpo: <HojaAlrededores guia={g} mapa={mapas.alrededores} parte="mapa" /> });
    hojas.push({ clave: "compra", atrib: osm, cuerpo: <HojaAlrededores guia={g} mapa={null} parte="listas" /> });
  }
  hojas.push({ clave: "cierre", clase: "sin-margen", atrib: [], cuerpo: <HojaCierre guia={g} /> });

  const total = hojas.length;
  return (
    <main className={`guia ${formato}`}>
      {hojas.map((h, i) => (
        <section key={h.clave} className={`hoja hoja-${h.clave} ${h.clase ?? ""}`} data-hoja={h.clave}>
          {marcaDePrueba && <div className="marca-prueba">{marcaDePrueba}</div>}
          <div className="hoja-dentro">{h.cuerpo}</div>
          <Pie n={i + 1} total={total} guia={g} extra={[...h.atrib, ...(i === 0 || h.clave === "cierre" ? [] : [INDEPENDIENTE])]} />
        </section>
      ))}
    </main>
  );
}

