/** @jsxRuntime automatic */
/**
 * EL INFORME PERSONAL EN PAPEL (A4), con el mismo sistema visual que la guía
 * pero SEPARADO de ella (decisión del dueño, 6-dic: dos pintores): la portada
 * con la foto de la carrera (`PortadaDeCarrera`), las cabeceras numeradas
 * (`Cabecera`), la línea de tiempo (`LineaDeTiempo`), la tabla de
 * avituallamientos y la lista de material son SUS piezas
 * (`piezas-del-informe.tsx`), y todo su CSS está en `informe-carrera.css`,
 * acotado a la raíz del informe (`@scope (.informe)`). Este fichero, sus
 * piezas y su CSS se copian tal cual a la app del atleta: no importan nada
 * de la guía (`guia-carrera.tsx`, `guia-carrera.css`).
 *
 * No es una pantalla de la app: es HTML estático que arma
 * `lib/preparacion-carrera/informe-html.ts` (`renderToStaticMarkup`) y se ve en
 * un `<iframe>` (la revisión, la hoja para imprimir) o se imprime. A diferencia
 * de la guía, su texto es de largo variable: la portada es una hoja exacta y
 * el resto FLUYE por páginas A4 (`@page`, con el descargo corto y el número
 * en el pie de cada una: TEXTOS §4.1); en una pantalla estrecha, se recoloca.
 *
 * Pinta la versión que le den TAL CUAL (lo aprobado = lo que se ve): sin
 * reglas, grados ni orígenes; lo oculto (`estaVisible`) no sale, ni su texto,
 * ni sus cifras (`FilaDeCifra.seccion`), ni el calendario ni las horas del día
 * D. El recuadro «Antes de usar este plan» (TEXTOS §4.2) va en la portada,
 * antes de cualquier cifra; los avisos de la bebida (§4.3), junto a las
 * cifras de bebida; la nota del entrenador, arriba, antes de las cifras.
 *
 * «El recorrido» lleva los MAPAS (MAPA-RECORRIDO.md, `mapa-de-la-carrera.tsx`, los
 * mismos de la guía y de Nexo) si quien llama los pasa en `mapas`.
 *
 * «TUS TOMAS» (NUTRICION-TOMAS §6), dentro de «Hidratos, bebida y sodio»
 * (`TusTomas`): la tabla de tomas (km, hora, producto, hidratos, cafeína, de
 * dónde), lo que lleva (con la reserva), lo que no entra en el reparto, lo que
 * da la carrera («te sirve / no te sirve», con su certeza) y, solo si lleva
 * algo, «Para comprar lo que te falta» (los supermercados del entorno que no
 * cierran la víspera, OSM). Las filas y las frases fijas son de
 * `lib/preparacion-carrera/pintar-tomas.ts` (un sitio); al lado, la línea de
 * las cifras del envase (§9).
 *
 * EL DESCARGO, DOS VECES Y NO MÁS (juicio 29-nov, backlog #14): el recuadro entero
 * en la portada (TEXTOS §4.2, antes de cualquier cifra) y el corto en el pie de
 * cada página (§4.1, `informe-html.ts`). Los avisos de la bebida (§4.3) siguen
 * junto a las cifras de bebida: los pide la norma ahí. Ni «Tus tomas» ni el
 * cierre lo repiten.
 *
 * EL ÚNICO PINTOR DEL INFORME PERSONAL (6-dic): el PDF del entrenador y la web del
 * atleta en Nexo (que lo copia tal cual con `piezas-del-informe.tsx`,
 * `manana-del-dia-d.tsx`, `material-para-tachar.tsx`, `idea-de-hidratos.tsx` e
 * `informe-carrera.css`, y lo monta como server component dentro de una columna).
 * Trae lo que pintaba el de Nexo: la tarjeta «La mañana» (con «Salir del hotel»)
 * arriba del día D (`mananaDelInforme`, con `datos.parametros`), «Alrededores»
 * (`Alrededores`), la recogida del dorsal en el calendario
 * (`calendarioConElDorsal`; los días ya pasados, en gris; «Comida a comida»
 * enlaza a la carga), el material para tachar (componente cliente: en
 * `renderToStaticMarkup`, casillas vacías), las ideas de la carga sin partir
 * «≈ g de hidratos» (`IdeaDeHidratos`) y, en el cierre, la frase sanitaria
 * (`plan.sanitario`) y, con `privacidadHref`, el enlace a la privacidad.
 * Lo de la pantalla de Nexo entra por HUECOS (`ReactNode`, ausentes en el PDF):
 * `acciones` (arriba), `indice` (justo detrás de la portada), `calculadora` (una
 * función: pinta su peso y LA tabla de la carga, en el sitio de la tabla) y `dondeEntrenar` (en «Alrededores», bajo «El día
 * antes»). Los de la app con su propio CSS (`acciones`, `indice`) llevan `data-hueco`:
 * el CSS del papel no entra en lo que tienen dentro (`informe-carrera.css`); la
 * calculadora y «Dónde entrenar» usan a propósito las clases del papel.
 *
 * GANCHOS ESTABLES del DOM (para la capa de pantalla de Nexo; aditivos, no cambian el aspecto):
 *  · raíz `main#informe-a4.guia.a4.informe`; portada `section.hoja-portada[data-hoja=portada]`;
 *    el resto en `div.flujo`.
 *  · cada sección `section.capitulo[data-seccion=<clave>]#sec-<clave>` (también `resumen` y
 *    `fuentes`), con su título `h2#sec-<clave>-titulo` (dentro de `header.cabecera`) y su
 *    contenido en `div.cuerpo`.
 *  · `data-bloque`: acciones · indice · antes-de-usar · privacidad-del-externo · pie (portada) ·
 *    nota · resumen (las cifras de arriba) · cifras (las de cada sección) · bebida · ficha ·
 *    tiempo · horas · luz · mapas · plan-de-ritmo · pasos · plan-b · avituallamientos (una por
 *    tramo, `data-tramo`) · carga (`#carga-comida-a-comida`) · por-kilos · tomas · calendario ·
 *    dorsal · logistica · hotel · material · normas · manana · dia-d · despues-de-meta ·
 *    alrededores (sus tablas con `data-tabla` = dormir · comprar · salud · dia-antes · que-ver) ·
 *    donde-entrenar · sanitario · firma · fuentes · privacidad.
 *  · las cifras: `div.cifra[data-cifra=<clave>]` y su valor `strong.cifra-valor[data-k=<clave>]`.
 *  · las celdas de las tablas que se apilan en estrecho llevan `data-etiqueta`.
 * Componentes cliente que pinta: `MaterialParaTachar` (`material-para-tachar.tsx`). El resto,
 * sin estado.
 */
import type { CSSProperties, ReactNode } from "react";
import {
  Backpack,
  CalendarDays,
  Clock,
  CupSoda,
  Droplet,
  Flag,
  Gauge,
  HeartPulse,
  MapPin,
  Mountain,
  Route,
  ShieldAlert,
  Sun,
  Sunrise,
  Sunset,
  Thermometer,
  Ticket,
  Timer,
  TriangleAlert,
  Utensils,
  Wind,
  Zap,
  type LucideIcon,
} from "lucide-react";

import { textoDelCalentamiento } from "@/lib/preparacion-carrera/calentamiento";
import { CONTACTO_DATOS, RESPONSABLE_NOMBRE } from "@/lib/legal/titular";
import { calendarioConElDorsal, textoDeLaRecogida } from "@/lib/preparacion-carrera/dorsal-en-el-calendario";
import { mananaDelInforme } from "@/lib/preparacion-carrera/manana";
import {
  URL_ATRIBUCION_OSM,
  type EntornoDelInforme,
} from "@/lib/preparacion-carrera/entorno-del-informe";
import { puestosDeAguaDe } from "@/lib/preparacion-carrera/estrategia-avituallamientos";
import {
  etiquetaDelPaso,
  fmtHoraDelPaso,
  fmtTiempoDelPaso,
  textoDelPlanB,
} from "@/lib/preparacion-carrera/estrategia-de-ritmo";
import type { DatoDePortada } from "@/lib/preparacion-carrera/dato-de-portada";
import { filasDeCifras, type FilaDeCifra } from "@/lib/preparacion-carrera/filas-de-cifras";
import { fotosDeLaCarrera, type FotoDeLaGuia } from "@/lib/preparacion-carrera/fotos-de-la-guia";
import {
  LAS_CIFRAS_SON_BANDAS,
  nombreDeLaDisciplina,
  PAUTAS_DE_COMER_Y_BEBER,
  PRUEBA_CORTA,
  horasDeLaPrevisionPersonal,
  SENALES_DE_ALARMA,
} from "@/lib/preparacion-carrera/guia-textos";
import {
  bandasDeLaCalculadora,
  filasDeUnaVersionAnterior,
  filasSinTuPeso,
  type FilaDeLaSeccionDeLaCarga,
  fmtDia,
  fmtDuracion,
  fmtFecha,
  referenciasDeLasReglas,
  seccionDeLaCarga,
  seccionDespuesDeMeta,
  tablaGeneralPorKilos,
  TEXTOS_DE_LA_CALCULADORA,
  TEXTOS_DE_LA_CARGA,
  textoDeLaReglaPorKilo,
  textoDelEvento,
} from "@/lib/preparacion-carrera/informe";
import { filasDelDiaD } from "@/lib/preparacion-carrera/linea-del-dia-d";
import { fmtDiferencia } from "@/lib/preparacion-carrera/luz";
import {
  tituloDelPlano,
  type PlanoParaPintar,
} from "@/lib/preparacion-carrera/mapa/plano";
import {
  normativaDeLaCarrera,
  TEXTO_DE_MATERIAL,
  TEXTO_DEL_NEOPRENO,
  tituloDelGrupo,
  type FilaDeLaNormativa,
} from "@/lib/preparacion-carrera/material";
import {
  lineaDeLaAutoria,
  type CifrasDelInforme,
  type FotoDeLaCarrera,
  type RespuestasDelFormulario,
  type SeccionDelInforme,
} from "@/lib/preparacion-carrera/modelo";
import {
  disciplinaDe,
  distanciaDeLaCarrera,
} from "@/lib/preparacion-carrera/disciplina-y-distancia";
import {
  enOrdenDeLectura,
  estaVisible,
  tituloDe,
  type ClaveDeSeccion,
} from "@/lib/preparacion-carrera/motor/secciones";
import type { PlanDelInforme } from "@/lib/preparacion-carrera/plan";
import {
  codigoCortoDelInforme,
  recuadroDePrivacidadDelExterno,
} from "@/lib/preparacion-carrera/pintar-aviso-del-externo";
import {
  avisosDeLaCafeina,
  avisosDeNoLlega,
  cabeceraDeLasTomas,
  fechaDeLasCifras,
  filasDeLaCarrera,
  filasDeLasTomas,
  fmtDistancia,
  hayTomasQuePintar,
  loQueLleva,
  nombraMarcas,
  supermercadosParaComprar,
  tambienLleva,
  TEXTOS_DE_LAS_TOMAS,
  textoDeLasCifras,
  textoDeLoQueLleva,
  TRAMO_DE_LA_TOMA,
} from "@/lib/preparacion-carrera/pintar-tomas";
import { fmtEntre } from "@/lib/preparacion-carrera/rango";
import { diasEntre, type ParametrosDelEntrenador } from "@/lib/preparacion-carrera/reglas";
import type { TomasDelPlan } from "@/lib/preparacion-carrera/tomas";
import {
  horasDeLaVentana,
  resumenDeLasHoras,
  ventanaDeLaPersona,
} from "@/lib/preparacion-carrera/ventana-del-tiempo";
import { enlaceDelSitio } from "@/lib/preparacion-carrera/enlace-al-mapa";
import { nivelDeCalor, PALABRA_DEL_CALOR, ROTULO_DEL_CALOR } from "@/lib/preparacion-carrera/palabras-del-corredor";

import { DibujoDelProducto } from "./dibujo-del-producto";
import { EnlaceAlMapa } from "./enlace-al-mapa";
import { IdeaDeHidratos } from "./idea-de-hidratos";
import { MananaDelDiaD } from "./manana-del-dia-d";
import { MaterialParaTachar } from "./material-para-tachar";
import {
  hayLogisticaQuePintar,
  LogisticaDelInforme,
} from "./logistica-del-informe";
import { MapaDeLaCarrera } from "./mapa-de-la-carrera";
import {
  Alrededores,
  Cabecera,
  CreditoDeFoto,
  LineaDeTiempo,
  LogoNexo,
  PortadaDeCarrera,
  TablaDeAvituallamientos,
  TablaDeHoras,
  type FilaPintadaDeLaLinea,
} from "./piezas-del-informe";
import { GraficaDelRitmo, puestosParaLaGrafica, tomasParaLaGrafica, VIENTO_EN_TU_PLAN } from "./grafica-del-ritmo";

/** Lo que hace falta para pintar UNA versión de un informe personal. */
export interface DatosDelInformePersonal {
  carrera: FotoDeLaCarrera;
  cifras: CifrasDelInforme;
  secciones: readonly SeccionDelInforme[];
  respuestas: RespuestasDelFormulario;
  version: number;
  /** AAAA-MM-DD de la aprobación; null = sin aprobar (la vista previa de un borrador). */
  fecha: string | null;
  /** AAAA-MM-DD: a qué día cuentan «los días para la salida» (la aprobación o hoy). */
  hoy: string;
  /**
   * (52) La entregó el SISTEMA al recibir la petición pública, sin revisar
   * (`entregadaSinRevisar`): sin la firma del entrenador; en su sitio, la línea de `lineaDeLaAutoria`.
   */
  sinRevisar?: boolean;
  /** El nombre del atleta o la etiqueta del externo; null en una petición pública (el entrenador no lo ve). */
  para: string | null;
  /** Quién lo prepara (el nombre del entrenador o su club). */
  entrenador: string | null;
  /** El entorno de la versión (`entradas.entorno`): los supermercados de «Para comprar lo que te falta». */
  entorno?: EntornoDelInforme | null;
  /**
   * El crédito de la previsión (`ATRIBUCION_OPEN_METEO`, CC BY 4.0), que lo pone
   * quien llama en el servidor (`lib/meteo/open-meteo.ts` es `server-only`), como
   * en la guía (`atribucionDelTiempoDe`). Sale en «Fuentes» si la versión usa la previsión.
   */
  atribucionDelTiempo?: string | null;
  /**
   * Los mapas del recorrido (docs/specs/preparar-carrera/MAPA-RECORRIDO.md): los arma
   * quien llama en el servidor con `leerMapasDelInforme` (la línea y la base del
   * catálogo de esa carrera y edición). Sin ellos, «El recorrido» sale sin mapa.
   */
  mapas?: readonly PlanoParaPintar[] | null;
  /** El id del informe: su código corto va en el recuadro de privacidad del externo (para ejercer sus derechos sin cuenta). */
  informeId?: string | null;
  /** Para una persona EXTERNA (sin cuenta): la segunda capa del aviso de privacidad, en la portada (`pintar-aviso-del-externo.ts`). */
  esExterno?: boolean;
  /**
   * La URL ABSOLUTA de la política de privacidad, sin ancla (`politicaPrivacidadUrl()`
   * de `lib/intervals/oauth.ts`, que es `server-only`: la pone quien llama en el servidor).
   */
  politicaPrivacidadUrl?: string | null;
  /** Los parámetros del entrenador aplicados en la versión (`entradas.parametros`): «Mañana» y el margen del cajón. */
  parametros?: ParametrosDelEntrenador | null;
}

/** El id del documento (lo buscan los tests y la hoja para imprimir). */
export const ID_DEL_INFORME = "informe-a4";

const OBJETIVO: Record<string, string> = {
  terminar: "Terminar",
  mejorar: "Mejorar tu marca",
  competir: "Competir",
};

const ICONO_DE_SECCION: Partial<Record<ClaveDeSeccion, LucideIcon>> = {
  resumen: Gauge,
  prueba: Route,
  recorrido: Mountain,
  logistica: Ticket,
  dia_d: Clock,
  avituallamientos: CupSoda,
  nutricion: Utensils,
  despues_de_meta: Flag,
  dias_previos: CalendarDays,
  gestion: Timer,
  material: Backpack,
  tiempo: Sun,
  entorno: MapPin,
};

/** Las cifras que más pesan van primero y en oscuro. */
const ORDEN_DE_CIFRA = [
  "tiempo",
  "ritmo",
  "hidratos",
  "bici",
  "duracion",
  "bebida",
  "sodio",
  "afinamiento",
];
const FUERTES = new Set(["tiempo", "ritmo", "hidratos", "bici"]);
/** Las que pueden ir ARRIBA, en «Tu plan en cifras» (mejora 8: tres como mucho). */
const ARRIBA = new Set(["tiempo", "duracion", "ritmo", "bici", "hidratos"]);

const ICONO_DE_CIFRA: Record<string, LucideIcon> = {
  duracion: Timer,
  hidratos: Zap,
  bebida: Droplet,
  sodio: CupSoda,
  ritmo: Gauge,
  tiempo: Flag,
  bici: Gauge,
  afinamiento: CalendarDays,
};

const PIE_DE_CIFRA: Record<string, string> = {
  hidratos: "por hora de carrera",
  bebida: "banda: bebe según la sed",
  sodio: "banda",
  bici: "en la bici",
  afinamiento: "de afinamiento",
};

/**
 * El pie de cada cifra, con DE DÓNDE sale el tiempo (`plan.ritmo.origen`, R7):
 * con objetivo, el ritmo y el tiempo final van al objetivo (doctrina 29-nov:
 * más rápido o más lento que la marca, que entonces solo avisa); sin objetivo,
 * a la marca reciente.
 */
export function pieDeCifra(
  clave: string,
  plan: Pick<PlanDelInforme, "duracion" | "ritmo">,
): string {
  const deLaMarca = plan.ritmo.origen === "marca";
  switch (clave) {
    case "duracion":
      return plan.duracion.origen === "objetivo"
        ? "tu objetivo"
        : plan.duracion.origen === "marca"
          ? "según tu marca reciente"
          : "estimación genérica";
    case "tiempo":
      return deLaMarca
        ? "en meta, según tu marca reciente"
        : "en meta, según tu objetivo";
    case "ritmo":
      return deLaMarca
        ? "por km, según tu marca reciente"
        : "por km, según tu objetivo";
    default:
      return PIE_DE_CIFRA[clave] ?? "";
  }
}

/**
 * «3:28:30–3:38:30» → «3:28–3:39» (h:mm; en una prueba de horas los segundos
 * no dicen nada). Redondea hacia fuera; un solo tiempo («3:30:00») o dos que
 * quedan iguales, una vez (`fmtEntre`).
 */
export function tiempoEnHorasYMinutos(v: string): string | null {
  const m = v.match(/^(\d+):(\d{2}):(\d{2})(?:–(\d+):(\d{2}):(\d{2}))?$/);
  if (!m) return null;
  const n = m.slice(1).map(Number);
  const rapido = Math.floor((n[0]! * 3600 + n[1]! * 60 + n[2]!) / 60);
  const lento =
    m[4] === undefined
      ? rapido
      : Math.ceil((n[3]! * 3600 + n[4]! * 60 + n[5]!) / 60);
  const hm = (min: number) =>
    `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
  return fmtEntre(hm(rapido), hm(lento));
}

const BANDA: Record<string, string> = {
  baja: "Baja",
  moderada: "Moderada",
  alta: "Alta",
};

/** Una cifra tal como la lee la persona: sin claves internas («sin_datos») ni huecos («—», «sin fijar»). */
export function cifraParaLaPersona(
  f: FilaDeCifra,
): { cifra: string; unidad: string | null } | null {
  const v = f.valor;
  if (v === "—" || v === "sin fijar" || v === "sin_datos") return null;
  if (f.clave === "bebida" || f.clave === "sodio") {
    if (BANDA[v]) return { cifra: BANDA[v]!, unidad: null };
    return v === "menos_de_60_min"
      ? { cifra: "Según la sed", unidad: null }
      : null;
  }
  if (f.clave === "hidratos" && !f.unidad)
    return v === "nada"
      ? { cifra: "No hace falta", unidad: null }
      : v === "poco"
        ? { cifra: "Poco o enjuague", unidad: null }
        : null;
  if (/^[a-z]+(_[a-z0-9]+)+$/.test(v)) return null;
  if (f.unidad && v.endsWith(` ${f.unidad}`))
    return { cifra: v.slice(0, -f.unidad.length - 1), unidad: f.unidad };
  // El tiempo final de horas, en h:mm y con su unidad.
  const hm = f.clave === "tiempo" ? tiempoEnHorasYMinutos(v) : null;
  if (hm) return { cifra: hm, unidad: "h" };
  // «3 h 45 min»: los minutos, como unidad (cabe en la tarjeta).
  if (f.clave === "duracion" && / h \d+ min$/.test(v))
    return { cifra: v.slice(0, -4), unidad: "min" };
  return { cifra: v, unidad: null };
}

/**
 * La hora de la portada: la SUYA (juicio 30-nov: «08:15 salida» en el informe de quien
 * sale en la oleada 8, a las 09:25). Con oleada, «09:25 · tu salida (oleada 8)»; sin
 * ella, la de su plan o la oficial, «salida». La oficial sigue en «La carrera».
 */
export function horaDeLaPortada(
  carrera: Pick<FotoDeLaCarrera, "hora_salida">,
  plan: Pick<PlanDelInforme, "salida"> | null,
): DatoDePortada | null {
  const s = plan?.salida ?? null;
  if (s?.hora && s.oleada)
    return {
      icono: "reloj",
      valor: s.hora,
      etiqueta: `tu salida (oleada ${s.oleada.n})`,
    };
  const hora = s?.hora ?? carrera.hora_salida;
  return hora ? { icono: "reloj", valor: hora, etiqueta: "salida" } : null;
}

/** Las cifras de la portada: de la carrera y SU hora de salida (las personales van después del recuadro, TEXTOS §4.2). */
function datosDeLaPortada(
  carrera: FotoDeLaCarrera,
  cifras: CifrasDelInforme,
  plan: PlanDelInforme | null,
): DatoDePortada[] {
  const datos: DatoDePortada[] = [];
  const dist = distanciaDeLaCarrera(carrera);
  if (dist.texto)
    datos.push({
      icono: "distancia",
      valor: dist.texto.replace(" km", ""),
      etiqueta: "km",
    });
  const hora = horaDeLaPortada(carrera, plan);
  if (hora) datos.push(hora);
  // Los de AGUA (`recuento.agua`, juicio 29-nov: «12» eran 9 de agua y 3 de geles); sin ninguno de agua, todos.
  const tramos = cifras.avituallamientos ?? [];
  const puestos = tramos.flatMap((t) => t.puestos);
  const deAgua = puestosDeAguaDe(tramos);
  if (puestos.length > 0)
    datos.push({
      icono: "avituallamiento",
      valor: String(deAgua || puestos.length),
      etiqueta: deAgua ? "puestos de agua" : "avituallamientos",
    });
  const desnivel = carrera.recorrido?.carrera?.desnivel_positivo_m;
  if (desnivel)
    datos.push({
      icono: "desnivel",
      valor: `+${desnivel}`,
      etiqueta: "m de desnivel",
    });
  return datos.slice(0, 4);
}

/** «Para Laura · Terminar en 3 h 45 min»: quién y a qué va. */
export function titularDelInforme(
  para: string | null,
  r: RespuestasDelFormulario,
): string {
  const objetivo = r.objetivo ? OBJETIVO[r.objetivo] : null;
  const tiempo = r.tiempo_objetivo_min
    ? fmtDuracion(r.tiempo_objetivo_min * 60)
    : null;
  const meta =
    objetivo && tiempo
      ? `${objetivo} en ${tiempo}`
      : (objetivo ?? (tiempo ? `Objetivo: ${tiempo}` : null));
  return [para ? `Para ${para}` : "Tu plan para el día D", meta]
    .filter(Boolean)
    .join(" · ");
}

/**
 * TEXTOS §4.2, entero: en la portada, antes de cualquier cifra. (4-dic) Sin avisos de la IA ni
 * de la revisión: van en UNA línea del cierre, donde la firma (`lineaDeLaAutoria`, VALIDACION-DATOS §14).
 */
function AntesDeUsar({
  fecha,
  normativa,
}: {
  fecha: string;
  normativa: string | null;
}) {
  return (
    <aside className="antes" aria-label="Antes de usar este plan" data-bloque="antes-de-usar">
      <h2>
        <ShieldAlert size={18} strokeWidth={2.25} /> Antes de usar este plan
      </h2>
      <ul>
        <li>
          Es una <strong>pauta orientativa general</strong> para la carrera que
          elegiste, preparada a partir de consensos científicos publicados
          (citados al final) y de lo que nos dijiste.{" "}
          <strong>No es consejo médico, dietético ni sanitario</strong>, no es
          un diagnóstico y no sustituye a tu médico ni a un
          dietista-nutricionista.
        </li>
        <li>
          <strong>Consulta antes con un profesional sanitario</strong> si tienes
          una enfermedad del corazón, del riñón, diabetes o tensión alta; si
          estás embarazada; si tomas medicación (en especial diuréticos o
          antiinflamatorios); si tienes o has tenido un trastorno de la conducta
          alimentaria; si alguna vez sufriste un golpe de calor o una
          hiponatremia; o si tienes alergias o intolerancias (revisa los
          ingredientes de lo que tomes).
        </li>
        <li>
          <strong>No pruebes nada nuevo el día de la carrera.</strong> Ensaya en
          tus entrenos lo que vayas a comer y beber.
        </li>
        <li>
          Los datos de la carrera (recorrido, avituallamientos, horarios, cortes
          y reglas) son de fuentes públicas a fecha de{" "}
          {fmtFecha(fecha, true, false)}.{" "}
          <strong>Manda siempre el reglamento oficial</strong> de la
          organización
          {normativa ? (
            <>
              : <a href={normativa}>{normativa.replace(/^https?:\/\//, "")}</a>
            </>
          ) : null}
          . Este informe no está hecho ni avalado por la organización.
        </li>
        <li>
          Puede contener errores: si algo no te cuadra, no lo sigas y pregunta.
        </li>
      </ul>
    </aside>
  );
}

/**
 * La segunda capa del aviso de privacidad de la persona EXTERNA (art. 13 RGPD;
 * `recuadroDePrivacidadDelExterno`, sus frases en UN sitio), en la portada.
 * Solo con todo lo que pide: el id (el código corto) y la URL de la política.
 */
export function lineasDePrivacidadDelExterno(
  datos: Pick<
    DatosDelInformePersonal,
    "esExterno" | "informeId" | "politicaPrivacidadUrl" | "entrenador"
  >,
): string[] | null {
  if (!datos.esExterno || !datos.informeId || !datos.politicaPrivacidadUrl)
    return null;
  return recuadroDePrivacidadDelExterno({
    responsable: datos.entrenador?.trim() || RESPONSABLE_NOMBRE,
    contacto: CONTACTO_DATOS,
    politicaUrl: `${datos.politicaPrivacidadUrl}#preparar-carrera`,
    codigo: codigoCortoDelInforme(datos.informeId),
  });
}

function PrivacidadDelExterno({ lineas }: { lineas: readonly string[] }) {
  const [titulo, ...resto] = lineas;
  return (
    <aside
      className="privacidad-externo"
      aria-label={titulo}
      data-bloque="privacidad-del-externo"
    >
      <h2>{titulo}</h2>
      <ul>
        {resto.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </aside>
  );
}

/** Cuántas columnas (de 12) ocupa una cifra: las fuertes, hasta tres por fila; las demás, hasta cuatro. */
function anchoDeLaCifra(
  fuerte: boolean,
  fuertes: number,
  normales: number,
): number {
  const porFila = fuerte
    ? fuertes === 4
      ? 2
      : Math.max(1, Math.min(3, fuertes))
    : Math.max(1, Math.min(4, normales));
  return 12 / porFila;
}

/** Lo que mide cada letra de la cifra, en «em» de su letra (negra 900, con −0,03 em entre letras); por lo alto. */
const ANCHO_DE_LETRA: Record<string, number> = {
  " ": 0.28,
  ":": 0.32,
  ",": 0.32,
  ".": 0.32,
  "–": 0.58,
  "+": 0.62,
  "%": 0.86,
};

/**
 * Cuánto mide en «em» la cifra con su unidad (que va al 45 %). La CSS hace
 * con esto que quepa en la tarjeta: `font-size: min(tamaño, 100cqi / em)`
 * (`.cifra` es un contenedor), así que «Moderada» baja lo justo en una
 * tarjeta estrecha del A4 en vez de salirse (QA 29-nov) y a 375 px, con la
 * tarjeta ancha, va entera. En UNA línea: no se parte.
 */
export function anchoEnEm(cifra: string, unidad: string | null): number {
  const em = (t: string) =>
    [...t].reduce(
      (n, c) => n + (ANCHO_DE_LETRA[c] ?? (/[MWmw]/.test(c) ? 0.92 : 0.66)),
      0,
    );
  return Number(
    (em(cifra) + (unidad ? 0.45 * em(` ${unidad}`) : 0) + 0.15).toFixed(2),
  );
}

function Cifras({
  filas,
  plan,
  bloque = "cifras",
}: {
  filas: Array<{ f: FilaDeCifra; c: { cifra: string; unidad: string | null } }>;
  plan: PlanDelInforme;
  /** Su `data-bloque`: «resumen» las de arriba; «cifras» las de cada sección. */
  bloque?: string;
}) {
  const fuertes = filas.filter((x) => FUERTES.has(x.f.clave)).length;
  const normales = filas.length - fuertes;
  // Las de una misma clase van a la MISMA letra: la de la que más mide (si «Moderada» baja, «4 h 30» baja con ella).
  const mide = (fuerte: boolean) =>
    Math.max(
      1,
      ...filas
        .filter((x) => FUERTES.has(x.f.clave) === fuerte)
        .map((x) => anchoEnEm(x.c.cifra, x.c.unidad)),
    );
  const em = { fuerte: mide(true), normal: mide(false) };
  return (
    <div className="cifras-grandes" data-bloque={bloque}>
      {filas.map(({ f, c }) => {
        const I = ICONO_DE_CIFRA[f.clave] ?? Gauge;
        const fuerte = FUERTES.has(f.clave);
        const ancho = anchoDeLaCifra(fuerte, fuertes, normales);
        return (
          <div
            key={f.clave}
            className={`cifra${fuerte ? " fuerte" : ""}`}
            data-cifra={f.clave}
            style={{ gridColumn: `span ${ancho}` }}
          >
            <span className="cifra-dato">
              <I size={15} strokeWidth={2.25} /> {f.dato}
            </span>
            {/* En UNA línea, con la unidad al lado: si no cabe en la tarjeta, la letra baja (`--em`, la CSS). */}
            <strong
              className="cifra-valor"
              data-k={f.clave}
              style={
                {
                  "--em": String(fuerte ? em.fuerte : em.normal),
                } as CSSProperties
              }
            >
              {c.cifra}
              {c.unidad ? <small> {c.unidad}</small> : null}
            </strong>
            <span className="cifra-pie">{pieDeCifra(f.clave, plan)}</span>
          </div>
        );
      })}
    </div>
  );
}

/** TEXTOS §4.3: junto a las cifras de bebida, siempre. */
function AvisosDeLaBebida({ corta }: { corta: boolean }) {
  const pautas = corta
    ? [PRUEBA_CORTA]
    : [LAS_CIFRAS_SON_BANDAS, ...PAUTAS_DE_COMER_Y_BEBER.slice(1)];
  return (
    <section className="bebida" aria-label="Sobre la bebida" data-bloque="bebida">
      <ul className="pautas">
        {pautas.map((p) => (
          <li key={p}>
            <Droplet size={15} strokeWidth={2.25} /> {p}
          </li>
        ))}
      </ul>
      <p className="alarma">
        <HeartPulse size={16} strokeWidth={2.25} /> {SENALES_DE_ALARMA}
      </p>
    </section>
  );
}

function Prosa({ texto, ia = false }: { texto: string; ia?: boolean }) {
  const parrafos = texto
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  // Sin texto, nada: un `.prosa` vacío entre la cabecera y el primer bloque abría un corte de página (título huérfano, juicio 29-nov).
  if (parrafos.length === 0) return null;
  return (
    <div className="prosa" {...(ia ? { "data-ai-generated": "true" } : {})}>
      {parrafos.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
    </div>
  );
}

function FichaDeLaCarrera({ carrera }: { carrera: FotoDeLaCarrera }) {
  const l = carrera.logistica;
  const filas: Array<{ icono: LucideIcon; que: string; valor: ReactNode }> = [];
  const dist = distanciaDeLaCarrera(carrera);
  if (dist.texto)
    filas.push({
      icono: Route,
      que: "Distancia",
      valor: carrera.distancia_oficial ?? dist.texto,
    });
  if (l?.salida?.lugar)
    filas.push({ icono: Flag, que: "Salida", valor: l.salida.lugar });
  if (l?.meta?.lugar)
    filas.push({ icono: Flag, que: "Meta", valor: l.meta.lugar });
  if (carrera.hora_salida)
    filas.push({ icono: Clock, que: "Hora", valor: carrera.hora_salida });
  if (carrera.cortes?.resumen)
    filas.push({
      icono: TriangleAlert,
      que: "Tiempo límite",
      valor: carrera.cortes.resumen,
    });
  if (filas.length === 0) return null;
  return (
    <dl className="ficha" data-bloque="ficha">
      {filas.map((f) => (
        <div key={f.que}>
          <dt>
            <f.icono size={14} strokeWidth={2.25} /> {f.que}
          </dt>
          <dd>{f.valor}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * «El tiempo y la luz» del informe PERSONAL (juicio 30-nov): con la previsión por horas,
 * SUS horas (de su salida a su llegada, `ventanaDeLaPersona`): el recuadro con su aire,
 * su viento y su humedad y la tabla hora a hora (`TablaDeHoras`, la de la guía). El
 * viento por tramos a su paso NO va aquí: va en su plan de ritmo (la gráfica de «Ritmo y
 * estrategia»), y esto solo lo señala (decisión del dueño, 1-dic). Sin horas (lo típico
 * del mes o una versión de antes), el recuadro de siempre.
 */
function ElTiempo({
  cifras,
  plan,
}: {
  cifras: CifrasDelInforme;
  plan: PlanDelInforme | null;
}) {
  const c = cifras.clima;
  const luz = cifras.luz ?? null;
  const g = (x: number) =>
    x.toLocaleString("es-ES", { maximumFractionDigits: 1 });
  const prevision = c?.origen === "prevision";
  const ventana = prevision ? ventanaDeLaPersona(plan) : null;
  const horas = prevision ? horasDeLaVentana(c?.horas, ventana) : [];
  const suyas = ventana ? resumenDeLasHoras(horas) : null;
  const celdas: Array<{ icono: LucideIcon; valor: string; texto: string }> = [];
  if (suyas)
    celdas.push(
      {
        icono: Thermometer,
        valor: fmtEntre(g(suyas.aire_min_c), g(suyas.aire_max_c), "°C"),
        texto: "aire",
      },
      {
        icono: Wind,
        valor: `${g(suyas.viento_max_kmh)} km/h`,
        texto:
          suyas.racha_max_kmh !== null &&
          suyas.racha_max_kmh > suyas.viento_max_kmh
            ? `viento (rachas ${g(suyas.racha_max_kmh)})`
            : "viento",
      },
      {
        icono: Droplet,
        valor: fmtEntre(
          g(suyas.humedad_min_pct),
          g(suyas.humedad_max_pct),
          "%",
        ),
        texto: "humedad",
      },
    );
  else {
    if (c?.aire_min_c != null && c.aire_max_c != null)
      celdas.push({
        icono: Thermometer,
        valor: fmtEntre(g(c.aire_min_c), g(c.aire_max_c), "°C"),
        texto: "aire",
      });
    if (c?.viento_kmh != null)
      celdas.push({
        icono: Wind,
        valor: `${g(c.viento_kmh)} km/h`,
        texto: "viento",
      });
    if (c?.humedad_pct != null)
      celdas.push({
        icono: Droplet,
        valor: `${g(c.humedad_pct)} %`,
        texto: "humedad",
      });
  }
  // El WBGT como «calor para correr», con su escala y sin °C (juez 4-dic, I3; `palabras-del-corredor.ts`).
  const calor = nivelDeCalor(c?.wbgt_c);
  if (calor) celdas.push({ icono: Sun, valor: PALABRA_DEL_CALOR[calor], texto: ROTULO_DEL_CALOR });
  if (c?.agua_c != null)
    celdas.push({ icono: Droplet, valor: `${g(c.agua_c)} °C`, texto: "agua" });
  const neopreno = cifras.material?.neopreno ?? null;
  if (!c && !luz && !neopreno) return null;
  const consultada = c?.consultado_at
    ? fmtFecha(c.consultado_at.slice(0, 10), false, false)
    : null;
  return (
    <>
      {c ? (
        <div
          className={`tiempo ${prevision ? "es-prevision" : "es-tipico"}${horas.length > 0 ? " con-horas" : ""}`}
          data-bloque="tiempo"
        >
          <span className="tiempo-etiqueta">
            {prevision ? "Previsión" : "Clima típico del mes"}
          </span>
          <p className="tiempo-cuando">
            {ventana && suyas
              ? horasDeLaPrevisionPersonal(
                  ventana.salida,
                  ventana.llegada,
                  consultada,
                )
              : prevision
                ? `Para las horas de carrera${consultada ? ` (consultada el ${consultada})` : ""}`
                : "No es una previsión: es lo habitual en la sede ese mes"}
          </p>
          {celdas.length > 0 ? (
            <div className="tiempo-celdas">
              {celdas.map((x) => (
                <div key={x.texto}>
                  <x.icono size={18} strokeWidth={2} />
                  <strong>{x.valor}</strong>
                  <span>{x.texto}</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
      {horas.length > 0 ? <TablaDeHoras horas={horas} /> : null}
      {prevision && plan?.ritmo_por_tramos?.viento === "prevision" ? (
        <p className="nota" data-viento="en-el-plan">
          {VIENTO_EN_TU_PLAN}
        </p>
      ) : null}
      {luz && (luz.amanecer || luz.puesta) ? (
        <div className="luz-datos" data-bloque="luz">
          {luz.amanecer ? (
            <span>
              <Sunrise size={16} strokeWidth={2} /> Amanece{" "}
              <strong>{luz.amanecer}</strong>
            </span>
          ) : null}
          {luz.puesta ? (
            <span>
              <Sunset size={16} strokeWidth={2} /> Se pone{" "}
              <strong>{luz.puesta}</strong>
            </span>
          ) : null}
          {luz.llegada_desde ? (
            <span>
              <Flag size={16} strokeWidth={2} /> Tu llegada{" "}
              <strong>
                {luz.llegada_hasta
                  ? fmtEntre(luz.llegada_desde, luz.llegada_hasta)
                  : `desde ${luz.llegada_desde}`}
              </strong>
              {luz.llegada_despues_de_la_puesta ? " (de noche)" : ""}
            </span>
          ) : null}
          {luz.diferencia_peninsula_min !== null ? (
            <span>
              Hora local: {fmtDiferencia(luz.diferencia_peninsula_min)} respecto
              a la península
            </span>
          ) : null}
        </div>
      ) : null}
      {neopreno ? (
        <p className="nota">
          Neopreno: <strong>{TEXTO_DEL_NEOPRENO[neopreno.estado]}</strong>
          {neopreno.agua_c !== null
            ? ` (agua ${g(neopreno.agua_c)} °C, ${neopreno.origen_agua === "prevision" ? "previsión" : "típica"})`
            : ""}
          . Manda la organización el día de la carrera.
        </p>
      ) : null}
    </>
  );
}

/**
 * «Lo que puede descalificarte» (`normativaDeLaCarrera`, la misma tabla que la
 * guía y el informe de Nexo): solo lo publicado, y siempre la última fila,
 * dónde está el reglamento completo. Por eso «Material y normativa» nunca
 * sale vacía aunque falte la lista o el texto.
 */
function LoQuePuedeDescalificarte({ filas }: { filas: FilaDeLaNormativa[] }) {
  if (filas.length === 0) return null;
  return (
    <>
      <h3 className="normas-titulo">
        <TriangleAlert size={17} strokeWidth={2.25} /> Lo que puede
        descalificarte
      </h3>
      <ul className="normas" data-bloque="normas">
        {filas.map((f, i) => (
          <li key={`${f.clave}-${i}`}>
            <strong>{f.que}</strong>
            {f.detalle ? <span>{f.detalle}</span> : null}
            {f.url ? (
              <a href={f.url}>
                {f.url.replace(/^https?:\/\//, "").replace(/\/$/, "")}
              </a>
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * Los días previos en la misma línea de tiempo que el día D: «D-21», su fecha y lo que toca, con la
 * RECOGIDA DEL DORSAL en su día (`calendarioConElDorsal`: la lee de la logística de la carrera, no la
 * copia; mejora 6) y, el día que empieza la carga, el enlace a la tabla comida a comida (mejora 5).
 * Los días que ya habían pasado (`hecho`: la aprobación o hoy), en gris.
 */
function filasDelCalendario(
  plan: PlanDelInforme,
  carrera: FotoDeLaCarrera,
  hecho: string,
  conComidaAComida: boolean,
): FilaPintadaDeLaLinea[] {
  return calendarioConElDorsal(plan.calendario, carrera).map((d) => ({
    hora: d.dia === 0 ? "Día D" : fmtDia(d.dia),
    orden: String(100 + d.dia),
    texto: (
      <>
        {d.dorsal ? (
          <span className="evento" data-bloque="dorsal">
            {textoDeLaRecogida(d.dorsal)}
            <EnlaceAlMapa enlace={d.dorsal.mapa} nombre={d.dorsal.lugar} />
          </span>
        ) : null}
        {d.eventos.map((e, i) => (
          <span key={e.clave} className="evento">
            {d.dorsal || i > 0 ? " " : ""}
            {textoDelEvento(e.clave, plan, carrera)}
            {e.clave === "carga_empieza" && conComidaAComida ? (
              <>
                {" "}
                <a href="#carga-comida-a-comida">Comida a comida</a>
              </>
            ) : null}
          </span>
        ))}
      </>
    ),
    tipo: d.fecha < hecho ? "luz" : "regla",
    de: fmtFecha(d.fecha, false, true),
    salida: d.dia === 0,
  }));
}

/* ── Tus tomas (dentro de «Hidratos, bebida y sodio») ────────────────────── */

/**
 * El reparto en tomas como lo lee la persona: sin reglas ni grados. Lo que
 * escribe sale de `pintar-tomas.ts`; aquí solo se maqueta. «Para comprar lo
 * que te falta» solo si lleva algo (`llevar`), con la atribución de OSM.
 */
function TusTomas({
  tomas,
  entorno,
  fecha,
  avisosCafeina,
}: {
  tomas: TomasDelPlan;
  entorno: EntornoDelInforme | null;
  fecha: string | null;
  avisosCafeina: string[];
}) {
  const filas = filasDeLasTomas(tomas);
  const tri = tomas.tramos.length > 1;
  const llevar = loQueLleva(tomas);
  const tambien = tambienLleva(tomas);
  const carrera = filasDeLaCarrera(tomas);
  const noLlega = avisosDeNoLlega(tomas);
  const supers =
    llevar.length > 0 ? supermercadosParaComprar(entorno, fecha) : [];
  // La columna, solo si alguna toma la lleva (como en Nexo: sin columnas vacías).
  const cafeinaEnLaTabla = filas.some((f) => f.cafeina);
  // Con la de antes de la salida (los avisos) aunque las tomas no lleven cafeína.
  const conCafeina =
    tomas.cafeina.aplica ||
    filas.some((f) => f.cafeina) ||
    avisosCafeina.length > 0;
  return (
    <section
      className="tomas"
      aria-label={TEXTOS_DE_LAS_TOMAS.titulo}
      data-bloque="tomas"
    >
      {/* El título, la banda y los avisos van con la tabla: nunca solos al pie de una hoja (medido en el PDF de Carla, 29-nov). */}
      <div className="tomas-arranque">
        <h3 className="tomas-titulo">
          <Zap size={17} strokeWidth={2.25} /> {TEXTOS_DE_LAS_TOMAS.titulo}
        </h3>
        {cabeceraDeLasTomas(tomas).map((c) => (
          <p key={c} className="tomas-banda">
            {c}
          </p>
        ))}
        {noLlega.map((t) => (
          <p key={t} className="tomas-aviso" role="note">
            <TriangleAlert size={15} strokeWidth={2.25} /> {t}
          </p>
        ))}
        {filas.length > 0 ? (
          <table className="tomas-tabla tomas-reparto">
            <thead>
              <tr>
                <th scope="col">Km</th>
                <th scope="col">{tri ? "Tramo · min" : "Hora carrera"}</th>
                <th scope="col">Qué</th>
                <th scope="col" className="tomas-num">
                  Hidratos
                </th>
                {cafeinaEnLaTabla ? (
                  <th scope="col" className="tomas-num">
                    Cafeína
                  </th>
                ) : null}
                <th scope="col">Dónde</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f, i) => (
                <tr
                  key={i}
                  className={f.donde === "puesto" ? "en-puesto" : undefined}
                >
                  <td className="tomas-num toma-km" data-etiqueta="km">{f.km}</td>
                  <td className="tomas-hora toma-hora">
                    {tri ? `${TRAMO_DE_LA_TOMA[f.tramo]} · ${f.hora}` : f.hora}
                  </td>
                  <td className="toma-que">
                    {f.dibujo ? (
                      <DibujoDelProducto
                        tipo={f.dibujo.tipo}
                        color={f.dibujo.color}
                        tamano={14}
                        className="tomas-dibujo"
                      />
                    ) : null}
                    {f.que}
                    {f.agua ? (
                      <span className="tomas-info">{f.agua}</span>
                    ) : null}
                  </td>
                  <td className="tomas-num toma-g">{f.hidratos}</td>
                  {cafeinaEnLaTabla ? (
                    <td className={`tomas-num toma-cafeina${f.cafeina ? "" : " vacia"}`} data-etiqueta="cafeína">
                      {f.cafeina ?? "—"}
                    </td>
                  ) : null}
                  <td className="toma-donde">{f.donde === "puesto" ? "puesto" : "tuyo"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </div>
      {conCafeina ? (
        <ul className="tomas-cafeina">
          {[TEXTOS_DE_LAS_TOMAS.cafeina, ...avisosCafeina].map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      ) : null}
      {llevar.length > 0 ? (
        <p className="tomas-llevas">
          <Backpack size={15} strokeWidth={2.25} />{" "}
          <strong>{TEXTOS_DE_LAS_TOMAS.llevas}:</strong>{" "}
          {llevar.map(textoDeLoQueLleva).join(" · ")}
        </p>
      ) : null}
      {tambien.length > 0 ? (
        <div className="tomas-tambien">
          <strong>{TEXTOS_DE_LAS_TOMAS.tambien_llevas}:</strong>
          <ul>
            {tambien.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {carrera.length > 0 ? (
        <div className="tomas-carrera">
          <h4>
            <CupSoda size={15} strokeWidth={2.25} />{" "}
            {TEXTOS_DE_LAS_TOMAS.de_la_carrera}
          </h4>
          <table className="tomas-tabla tomas-de-la-carrera">
            <thead>
              <tr>
                <th scope="col">Km</th>
                <th scope="col">Lo que dan</th>
                <th scope="col">{TEXTOS_DE_LAS_TOMAS.cuenta}</th>
              </tr>
            </thead>
            <tbody>
              {carrera.map((c, i) => (
                <tr key={i}>
                  <td className="tomas-num toma-km" data-etiqueta="km">{c.km}</td>
                  <td className="toma-que">{c.dice}</td>
                  <td className="toma-cuenta">
                    <strong className={c.cuenta ? "si" : undefined}>
                      {c.porque}
                    </strong>
                    {c.info ? (
                      <span className="tomas-info">{c.info}</span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="tomas-nota">
            {TEXTOS_DE_LAS_TOMAS.sigue_con_el_tuyo} {TEXTOS_DE_LAS_TOMAS.vaso}
          </p>
        </div>
      ) : null}
      {supers.length > 0 ? (
        <div className="tomas-comprar">
          <h4>
            <MapPin size={15} strokeWidth={2.25} />{" "}
            {TEXTOS_DE_LAS_TOMAS.para_comprar}
          </h4>
          <ul>
            {supers.map((x) => (
              <li key={`${x.nombre}-${x.distancia_m}`}>
                <strong>{x.nombre}</strong> · {fmtDistancia(x.distancia_m)} · la
                víspera: {x.vispera} · el día D: {x.dia_d}
                <EnlaceAlMapa enlace={enlaceDelSitio(x)} nombre={x.nombre} />
              </li>
            ))}
          </ul>
          <p className="atrib">
            <a href={URL_ATRIBUCION_OSM}>{TEXTOS_DE_LAS_TOMAS.osm}</a>
          </p>
        </div>
      ) : null}
      <p className="tomas-cifras">
        {textoDeLasCifras(
          fechaDeLasCifras(tomas)
            ? fmtFecha(fechaDeLasCifras(tomas), true, false)
            : null,
        )}
      </p>
      {nombraMarcas(tomas) ? (
        <p className="tomas-cifras">{TEXTOS_DE_LAS_TOMAS.marcas}</p>
      ) : null}
    </section>
  );
}

/* ── La carga comida a comida (pc-reglas-1.4); los pasos y el plan B ─────── */

/**
 * El HUECO de la calculadora (Nexo): recibe lo que el pintor pondría sin peso (las filas de la
 * versión aprobada, los gramos de un día de carga y las líneas de la decisión) y devuelve SU
 * bloque, que va en el sitio de la tabla: el peso arriba y UNA tabla que se ajusta. En el PDF, ausente.
 */
export type HuecoDeLaCalculadora = (sinPeso: { filas: FilaDeLaSeccionDeLaCarga[]; dia: string | null; decision: ReactNode }) => ReactNode;

/**
 * «Tu carga de hidratos, comida a comida» (`seccionDeLaCarga`, informe.ts: UN sitio con el A4):
 * la decisión, la tabla (solo adultos), el desayuno del día D y las líneas fijas. Debajo, la
 * TABLA GENERAL POR KILOS (VALIDACION-PESO §8.4) con pesos de ejemplo, solo si consta adulto.
 * Con la calculadora (Nexo), su bloque va en el sitio de la decisión y la tabla, y la tabla por
 * kilos queda solo para el papel (`solo-papel`): en pantalla la casilla ya la dice.
 * Una versión de antes de pc-reglas-1.4, sus filas «qué · cuánto». La pinta el código, nunca la IA.
 */
function CargaYComidaPrevia({ plan, fecha, calculadora = null }: { plan: PlanDelInforme; fecha: string | null; calculadora?: HuecoDeLaCalculadora | null }) {
  const porKilos = tablaGeneralPorKilos(plan);
  const bandas = bandasDeLaCalculadora(plan);
  const conCalculadora = calculadora !== null && bandas !== null;
  const seccion = seccionDeLaCarga(plan, fecha, { conCalculadora });
  const anteriores = seccion ? [] : filasDeUnaVersionAnterior(plan);
  if (!seccion && anteriores.length === 0) return null;
  const conCarga = porKilos.some((f) => f.dia !== null);
  const conPrevia = porKilos.some((f) => f.previa !== null);
  const lineas = seccion ? seccion.lineas.filter((l) => !(porKilos.length > 0 && bandas && l === TEXTOS_DE_LA_CARGA.derivacion)) : [];
  const decision = seccion?.decision.map((t) => (
    <p key={t} className="tomas-cifras">
      {t}
    </p>
  ));
  return (
    <section
      className="bloque-plan"
      aria-label={seccion?.titulo ?? "Carga y comida previa"}
      data-bloque="carga"
      id={seccion && (seccion.filas.length > 0 || conCalculadora) ? "carga-comida-a-comida" : undefined}
    >
      <h3 className="bloque-plan-titulo">
        <Utensils size={17} strokeWidth={2.25} /> {seccion?.titulo ?? "Carga y comida previa"}
      </h3>
      {seccion && conCalculadora ? (
        <>
          {calculadora!({ ...filasSinTuPeso(plan, fecha), decision })}
          <ul className="carga-lineas">
            {[...seccion.desayuno, ...lineas].map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          {seccion.atribucion ? <p className="tomas-cifras">{seccion.atribucion}</p> : null}
        </>
      ) : seccion ? (
        <>
          {decision}
          {seccion.filas.length > 0 ? (
            <table className="tomas-tabla carga-comidas">
              <thead>
                <tr>
                  <th scope="col">Día</th>
                  <th scope="col">Hora</th>
                  <th scope="col">Comida</th>
                  <th scope="col">Hidratos</th>
                  <th scope="col">{TEXTOS_DE_LA_CARGA.columna_ejemplos}</th>
                </tr>
              </thead>
              <tbody>
                {seccion.filas.map((f) => (
                  <tr key={`${f.dia}-${f.comida}`}>
                    <td className="carga-dia">{f.dia}</td>
                    <td className="tomas-num carga-hora">{f.hora}</td>
                    <td className="carga-comida">{f.comida}</td>
                    <td className="tomas-num carga-g">{f.g}</td>
                    <td className="carga-ejemplos">
                      {f.ejemplos.map((ej, i) => (
                        <IdeaDeHidratos key={ej} idea={ej} primera={i === 0} />
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          {seccion.generales.length > 0 ? (
            <table className="tomas-tabla carga-tabla">
              <tbody>
                {seccion.generales.map((f) => (
                  <tr key={f.que}>
                    <th scope="row">{f.que}</th>
                    <td>{f.valor}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          <ul className="carga-lineas">
            {[...seccion.desayuno, ...lineas].map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          {seccion.atribucion ? <p className="tomas-cifras">{seccion.atribucion}</p> : null}
        </>
      ) : (
        <table className="tomas-tabla carga-tabla">
          <tbody>
            {anteriores.map((f) => (
              <tr key={f.que}>
                <th scope="row">{f.que}</th>
                <td>{f.valor}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {porKilos.length > 0 && bandas ? (
        <>
          <table className={`tomas-tabla por-kilos-tabla${conCalculadora ? " solo-papel" : ""}`} data-bloque="por-kilos">
            <caption>Según tu peso</caption>
            <thead>
              <tr>
                <th scope="col">Si pesas</th>
                {conCarga ? <th scope="col">Carga, al día</th> : null}
                {conPrevia ? <th scope="col">Desayuno del día D</th> : null}
              </tr>
            </thead>
            <tbody>
              {porKilos.map((f) => (
                <tr key={f.peso_kg}>
                  <td className="tomas-num">{f.peso_kg} kg</td>
                  {conCarga ? <td className="tomas-num">{f.dia}</td> : null}
                  {conPrevia ? <td className="tomas-num">{f.previa}</td> : null}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="tomas-cifras">
            {textoDeLaReglaPorKilo(bandas)} {TEXTOS_DE_LA_CALCULADORA.derivacion}
          </p>
        </>
      ) : null}
    </section>
  );
}

/**
 * «Ritmo y estrategia»: los pasos (km, tiempo de carrera y hora del día desde SU
 * salida), el plan B y el calentamiento. Una frase que la prosa de la sección ya
 * dice tal cual (la de las reglas) no se repite debajo. Una función (no un componente):
 * sin nada que pintar da null y la sección sin texto no sale vacía.
 */
function bloqueDelRitmo(plan: PlanDelInforme, prosa: string, avituallamientos: CifrasDelInforme["avituallamientos"]): ReactNode {
  const pasos = plan.pasos ?? [];
  const conHora = pasos.some((p) => p.hora);
  const planB = plan.plan_b
    ? plan.plan_b.claves
        .map((k) => textoDelPlanB(k, plan.plan_b!))
        .filter((t) => !prosa.includes(t))
    : [];
  const calentamiento = plan.calentamiento
    ? textoDelCalentamiento(plan.calentamiento)
    : null;
  const conCalentamiento =
    calentamiento && !prosa.includes(calentamiento) ? calentamiento : null;
  const grafica = plan.ritmo_por_tramos?.aplica ? plan.ritmo_por_tramos : null;
  if (!grafica && pasos.length === 0 && planB.length === 0 && !conCalentamiento)
    return null;
  return (
    <>
      {grafica ? (
        <section
          className="bloque-plan"
          aria-label="Tu plan de ritmo"
          data-bloque="plan-de-ritmo"
        >
          <h3 className="bloque-plan-titulo">
            <Gauge size={17} strokeWidth={2.25} /> Tu plan de ritmo
          </h3>
          <GraficaDelRitmo
            plan={grafica}
            pasos={pasos}
            puestos={puestosParaLaGrafica(avituallamientos)}
            tomas={tomasParaLaGrafica(plan.tomas)}
          />
        </section>
      ) : null}
      {pasos.length > 0 ? (
        <section
          className="bloque-plan"
          aria-label="Tus pasos"
          data-bloque="pasos"
        >
          <h3 className="bloque-plan-titulo">
            <Timer size={17} strokeWidth={2.25} /> Tus pasos
          </h3>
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
              {pasos.map((p) => (
                <tr
                  key={p.km}
                  className={p.tipo === "km" ? undefined : "en-puesto"}
                >
                  <td>{etiquetaDelPaso(p)}</td>
                  <td className="tomas-num">{fmtTiempoDelPaso(p)}</td>
                  {conHora ? (
                    <td className="tomas-num">{fmtHoraDelPaso(p) ?? "—"}</td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
      {planB.length > 0 ? (
        <section
          className="bloque-plan"
          aria-label="Plan B"
          data-bloque="plan-b"
        >
          <h3 className="bloque-plan-titulo">
            <TriangleAlert size={17} strokeWidth={2.25} /> Plan B
          </h3>
          <ul className="plan-b">
            {planB.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </section>
      ) : null}
      {conCalentamiento ? <p className="nota">{conCalentamiento}</p> : null}
    </>
  );
}

/* ── El informe ──────────────────────────────────────────────────────────── */

export interface PropsDelInformePersonal {
  datos: DatosDelInformePersonal;
  /** «Vista previa · sin aprobar» en lo que aún no está aprobado; nunca en lo que se entrega. */
  marcaDePrueba: string | null;
  /** Las fotos (de `fotos-de-la-guia.json`); por defecto, las de la carrera. */
  fotos?: { portada: FotoDeLaGuia | null; secciones: FotoDeLaGuia[] };
  /** La dirección de la privacidad (Nexo): con ella, el cierre dice quién lo preparó y dónde leerla. En el PDF, nada. */
  privacidadHref?: string | null;
  /** HUECO de pantalla (Nexo): arriba de todo (descargar, compartir…). En el PDF, ausente. */
  acciones?: ReactNode;
  /** HUECO de pantalla (Nexo): el índice visual del plan, justo detrás de la portada. En el PDF, ausente. */
  indice?: ReactNode;
  /** HUECO de pantalla (Nexo): la calculadora con su peso, en el sitio de la tabla de la carga (`HuecoDeLaCalculadora`). En el PDF, ausente. */
  calculadora?: HuecoDeLaCalculadora | null;
  /** HUECO de pantalla (Nexo): «Dónde entrenar», en «Alrededores» bajo «El día antes». En el PDF, ausente. */
  dondeEntrenar?: ReactNode;
}

export function InformeCarrera({
  datos,
  marcaDePrueba,
  fotos: dadas,
  privacidadHref = null,
  acciones = null,
  indice = null,
  calculadora = null,
  dondeEntrenar = null,
}: PropsDelInformePersonal) {
  const { carrera, cifras } = datos;
  const plan = (cifras.plan ?? null) as PlanDelInforme | null;
  const fotos = dadas ?? fotosDeLaCarrera(carrera.clave);
  const ve = (k: ClaveDeSeccion) => estaVisible(datos.secciones, k);
  const conTexto = datos.secciones.filter(
    (s) => ve(s.clave) && s.texto.trim() !== "",
  );
  const nota = conTexto.find((s) => s.clave === "nota") ?? null;
  const resumen = conTexto.find((s) => s.clave === "resumen") ?? null;
  const conIa = conTexto.some((s) => s.origen === "ia");
  // (4-dic) Cómo se hizo (automático, la IA): una línea, en el cierre (VALIDACION-DATOS §14).
  const autoria = lineaDeLaAutoria({ sinRevisar: datos.sinRevisar === true, conIa, entrenador: datos.entrenador });
  const fecha = datos.fecha ?? datos.hoy;
  const faltan = carrera.fecha ? diasEntre(datos.hoy, carrera.fecha) : null;
  const corta = cifras.hidratacion?.motivo === "menos_de_60_min";
  const privacidad = lineasDePrivacidadDelExterno(datos);

  const cifrasVisibles = plan
    ? filasDeCifras(plan, cifras, datos.respuestas)
        .filter((f) => ve(f.seccion))
        .map((f) => ({ f, c: cifraParaLaPersona(f) }))
        .filter(
          (
            x,
          ): x is {
            f: FilaDeCifra;
            c: { cifra: string; unidad: string | null };
          } => x.c !== null,
        )
        .sort(
          (a, b) =>
            ORDEN_DE_CIFRA.indexOf(a.f.clave) -
            ORDEN_DE_CIFRA.indexOf(b.f.clave),
        )
    : [];
  // ARRIBA, TRES cifras como mucho (mejora 8, 4-dic: «el resumen de arriba es demasiado denso»): el
  // tiempo (o la duración), el ritmo (o la bici) y los hidratos por hora; la salida va en la portada.
  // Las demás (la bebida, el sodio, el afinamiento) bajan a su sección (`cifrasDe`).
  const claves = new Set(cifrasVisibles.map((x) => x.f.clave));
  const arriba = cifrasVisibles
    .filter((x) => ARRIBA.has(x.f.clave))
    .filter((x) => !(x.f.clave === "duracion" && claves.has("tiempo")) && !(x.f.clave === "bici" && claves.has("ritmo")))
    .slice(0, 3);
  const cifrasDe = (k: ClaveDeSeccion) => cifrasVisibles.filter((x) => !arriba.includes(x) && x.f.seccion === k);
  // Con cualquier cifra de «Comer y beber» van los avisos de la bebida (TEXTOS §4.3: siempre), UNA vez:
  // junto a la bebida y el sodio en su sección; arriba, solo si ahí no queda ninguna.
  const bebidaAbajo = cifrasDe("nutricion").length > 0;
  const conBebida = arriba.some((x) => x.f.seccion === "nutricion") && !bebidaAbajo;
  // Sin repetir el reglamento ni la web oficial, que tienen su línea en «Fuentes».
  const fuentes = [...new Set(conTexto.flatMap((s) => s.fuentes ?? []))].filter(
    (u) => u !== carrera.normativa_url && u !== carrera.web_oficial,
  );
  const referencias = referenciasDeLasReglas();

  // Los bloques propios de cada sección (lo que no es prosa). De una oculta, nada; salvo la normativa (como en la guía y en Nexo).
  const bloque = (k: ClaveDeSeccion): ReactNode => {
    if (!ve(k) && k !== "material") return null;
    switch (k) {
      case "prueba":
        return <FichaDeLaCarrera carrera={carrera} />;
      case "dia_d": {
        const luz = cifras.luz ?? null;
        // Con la fila «Llegada prevista a meta» (R7, pc-reglas-1.2), la de la luz sobra: saldría dos veces.
        const conMeta = (cifras.dia_d?.filas ?? []).some(
          (f) => f.clave === "meta",
        );
        const llegada =
          luz?.llegada_desde && !conMeta
            ? { hora: luz.llegada_desde, texto: "Tu llegada prevista" }
            : null;
        const filas = filasDelDiaD(cifras.dia_d ?? null, luz, llegada);
        if (filas.length === 0) return null;
        // «La mañana» (con «Salir del hotel»), arriba del reloj: las horas, de `manana.ts` con SUS parámetros.
        const manana = mananaDelInforme({
          entradas: { entorno: datos.entorno ?? null, parametros: datos.parametros ?? null },
          cifras: { dia_d: cifras.dia_d ?? null, plan: plan ? { triatlon: plan.triatlon } : null },
        });
        // El calentamiento (CA), también aquí: su fila va en el reloj y la frase, debajo.
        return (
          <>
            <MananaDelDiaD manana={manana} />
            <LineaDeTiempo filas={filas} bloque="dia-d" />
            {plan?.calentamiento ? (
              <p className="nota">
                {textoDelCalentamiento(plan.calentamiento)}
              </p>
            ) : null}
          </>
        );
      }
      case "dias_previos":
        return plan && plan.calendario.length > 0 ? (
          <div className="calendario" data-bloque="calendario">
            <LineaDeTiempo
              filas={filasDelCalendario(plan, carrera, datos.hoy, ve("nutricion") && (seccionDeLaCarga(plan, carrera.fecha)?.filas.length ?? 0) > 0)}
            />
          </div>
        ) : null;
      case "avituallamientos":
        return (cifras.avituallamientos ?? []).some(
          (t) => t.puestos.length > 0 || t.sin_km.length > 0,
        ) ? (
          <TablaDeAvituallamientos
            tramos={cifras.avituallamientos ?? []}
            triatlon={plan?.triatlon ?? false}
          />
        ) : null;
      case "material": {
        // Lo de sus tomas es de «Hidratos, bebida y sodio»: si está oculta, tampoco aquí.
        const llevas =
          ve("nutricion") && hayTomasQuePintar(plan?.tomas)
            ? loQueLleva(plan!.tomas).map(textoDeLoQueLleva)
            : [];
        const material = cifras.material;
        // Para tachar (componente cliente): en el PDF, las casillas vacías; en Nexo, se tachan y se recuerdan en ESE aparato.
        const lista =
          ve("material") && material && material.grupos.length > 0 ? (
            <MaterialParaTachar
              id={datos.informeId ?? null}
              grupos={material.grupos.map((g) => ({
                clave: g.grupo,
                titulo: tituloDelGrupo(g.grupo, material.bolsas),
                cosas: g.items.map((k) => ({
                  clave: k,
                  texto: TEXTO_DE_MATERIAL[k],
                  detalle: k === "hidratos_propios" && llevas.length > 0 ? llevas.join(" · ") : null,
                })),
              }))}
            />
          ) : null;
        const normas = normativaDeLaCarrera(
          carrera,
          cifras.material?.neopreno ?? null,
        );
        return lista || normas.length > 0 ? (
          <>
            {lista}
            <LoQuePuedeDescalificarte filas={normas} />
          </>
        ) : null;
      }
      case "tiempo":
        return (
          <ElTiempo cifras={cifras} plan={plan} />
        );
      case "logistica":
        // UN pintor para el A4 y Nexo (juicio 29-nov #2): la tabla de la ficha (consigna, cajones, transporte…), lo ampliado y cómo llegar.
        return hayLogisticaQuePintar(carrera, datos.entorno) ? (
          <LogisticaDelInforme carrera={carrera} entorno={datos.entorno} />
        ) : null;
      case "recorrido":
        return datos.mapas && datos.mapas.length > 0 ? (
          <div className="mapas-del-informe" data-bloque="mapas">
            {datos.mapas.flatMap((m) => [
              <MapaDeLaCarrera
                key={m.clave}
                plano={m}
                titulo={tituloDelPlano(m)}
                // Su plan de ritmo, encima de la línea de la carrera a pie (encargo del dueño, 4-dic).
                ritmo={(datos.cifras.plan as PlanDelInforme | undefined)?.ritmo_por_tramos?.aplica ? { plan: (datos.cifras.plan as PlanDelInforme).ritmo_por_tramos! } : null}
              />,
            ])}
          </div>
        ) : null;
      case "nutricion": {
        // Los avisos de la cafeína (§2.3), UNA vez y junto a la cafeína: dentro de «Tus tomas» o, sin tomas, solos (como Nexo).
        // Con la cafeína de las tomas (si ya suman el tope, el aviso lo dice) y SU salida (la de su oleada).
        const avisosCafeina = plan
          ? avisosDeLaCafeina({
              aplica: plan.cafeina.aplica,
              tope_mg: plan.cafeina.mg_max_toma,
              calor: plan.bebida.banda === "alta",
              hora_salida: plan.salida?.hora ?? carrera.hora_salida,
              tomas_mg: plan.tomas?.cafeina.total_mg ?? 0,
            })
          : [];
        const carga = plan ? <CargaYComidaPrevia plan={plan} fecha={carrera.fecha} calculadora={calculadora} /> : null;
        if (hayTomasQuePintar(plan?.tomas))
          return (
            <>
              {carga}
              <TusTomas
                tomas={plan!.tomas}
                entorno={ve("entorno") ? (datos.entorno ?? null) : null} // «Alrededores» oculta: tampoco «Para comprar»
                fecha={carrera.fecha}
                avisosCafeina={avisosCafeina}
              />
            </>
          );
        return carga || avisosCafeina.length > 0 ? (
          <>
            {carga}
            {avisosCafeina.length > 0 ? (
              <ul className="tomas-cafeina" data-aviso="cafeina">
                {avisosCafeina.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            ) : null}
          </>
        ) : null;
      }
      case "despues_de_meta": {
        // R13 (A7): la línea general y las ideas, sin cantidades; solo a adultos. La pinta el código, nunca la IA.
        const d = plan ? seccionDespuesDeMeta(plan) : null;
        return d ? (
          <div className="bloque-plan" data-bloque="despues-de-meta" data-regla={plan?.despues_de_meta?.regla}>
            {d.lineas.map((t) => (
              <p key={t} className="tomas-cifras">
                {t}
              </p>
            ))}
          </div>
        ) : null;
      }
      case "gestion": {
        // Los pasos, el plan B y el calentamiento (R8, CA), junto al ritmo.
        const prosa = ve("gestion")
          ? (datos.secciones.find((s) => s.clave === "gestion")?.texto ?? "")
          : "";
        return plan ? bloqueDelRitmo(plan, prosa, cifras.avituallamientos) : null;
      }
      case "entorno":
        return datos.entorno && datos.entorno.lugares.length > 0 ? (
          <Alrededores entorno={datos.entorno} fecha={carrera.fecha} dondeEntrenar={dondeEntrenar} />
        ) : null;
      default:
        return null;
    }
  };

  // Una sección sale si tiene texto o un bloque que pintar: sin texto (las reglas no escriben
  // el de «Material y normativa»), su lista y su normativa salen igual (QA 29-nov).
  // El informe personal solo trae «El recorrido» con el GPX oficial: con mapas y sin esa sección, va igual, tras «La carrera».
  const conRecorrido: readonly SeccionDelInforme[] =
    datos.mapas &&
    datos.mapas.length > 0 &&
    !datos.secciones.some((s) => s.clave === "recorrido")
      ? datos.secciones.flatMap((s) =>
          s.clave === "prueba"
            ? [
                s,
                {
                  clave: "recorrido" as const,
                  titulo: "El recorrido",
                  texto: "",
                  fuentes: [],
                  origen: "reglas" as const,
                  visible: true,
                },
              ]
            : [s],
        )
      : datos.secciones;
  // «Alrededores», igual: con lugares en el entorno y sin su fila (las versiones de antes), va en su sitio canónico.
  const conAlrededores: readonly SeccionDelInforme[] =
    (datos.entorno?.lugares.length ?? 0) > 0 && !conRecorrido.some((s) => s.clave === "entorno")
      ? [
          ...conRecorrido,
          { clave: "entorno" as const, titulo: "Alrededores", texto: "", fuentes: [], origen: "reglas" as const, visible: true },
        ]
      : conRecorrido;
  // En el ORDEN CANÓNICO y con su título canónico (mejora 10: `CLAVES_DE_SECCION` y `SECCIONES`, motor/secciones.ts),
  // no en el de las filas guardadas: las de antes traen otro orden y otros títulos («Ritmo y estrategia»).
  const resto = enOrdenDeLectura(conAlrededores)
    .filter((s) => s.clave !== "nota" && s.clave !== "resumen")
    .map((s) => ({
      s,
      texto: ve(s.clave) ? s.texto : "",
      extra:
        cifrasDe(s.clave).length > 0 || bloque(s.clave) ? (
          <>
            {cifrasDe(s.clave).length > 0 ? <Cifras filas={cifrasDe(s.clave)} plan={plan!} /> : null}
            {s.clave === "nutricion" && bebidaAbajo ? <AvisosDeLaBebida corta={corta} /> : null}
            {bloque(s.clave)}
          </>
        ) : null,
    }))
    .filter((x) => x.texto.trim() !== "" || x.extra);

  let n = 1; // 01 es «Tu plan en cifras».
  const fotoDeLaCarrera = fotos.secciones[0] ?? null;

  return (
    <main id={ID_DEL_INFORME} lang="es" className="guia a4 informe">
      {acciones ? (
        <div className="acciones" data-bloque="acciones" data-hueco="">
          {acciones}
        </div>
      ) : null}
      <section className="hoja hoja-portada" data-hoja="portada">
        {marcaDePrueba ? (
          <div className="marca-prueba">{marcaDePrueba}</div>
        ) : null}
        <PortadaDeCarrera
          foto={fotos.portada}
          sello="Informe personal"
          etiqueta={nombreDeLaDisciplina(
            cifras.rasgos?.disciplina ?? disciplinaDe(carrera),
          )}
          fecha_texto={fmtFecha(carrera.fecha)}
          ciudad={carrera.ciudad}
          titulo={carrera.nombre}
          titular={titularDelInforme(datos.para, datos.respuestas)}
          datos={datosDeLaPortada(carrera, cifras, plan)}
          dias_que_faltan={faltan}
          a_fecha={datos.hoy}
          entrenador={datos.entrenador}
          presenta="Preparado por"
        />
        <AntesDeUsar
          fecha={fecha}
          normativa={carrera.normativa_url}
        />
        {privacidad ? <PrivacidadDelExterno lineas={privacidad} /> : null}
        <footer className="pie" data-bloque="pie">
          <div className="pie-linea">
            <span>
              Versión {datos.version}
              {datos.sinRevisar
                ? " · generada automáticamente"
                : datos.fecha
                  ? ` · aprobada el ${fmtFecha(datos.fecha, true, false)}`
                  : ""}
              {cifras.clima
                ? ` · ${cifras.clima.origen === "prevision" ? "con la previsión del tiempo" : "con el tiempo típico del mes"}`
                : ""}
            </span>
            <span className="pie-n">1</span>
          </div>
          {fotos.portada ? (
            <div className="pie-atrib">
              <span>
                <span className="credito">
                  <CreditoDeFoto foto={fotos.portada} />
                </span>
              </span>
            </div>
          ) : null}
        </footer>
      </section>

      {indice ? (
        <div className="indice-del-plan" data-bloque="indice" data-hueco="">
          {indice}
        </div>
      ) : null}

      <div className="flujo">
        <section className="capitulo" data-seccion="resumen" id="sec-resumen">
          <Cabecera
            id="sec-resumen-titulo"
            n={n}
            titulo={tituloDe("resumen", "personal")}
            icono={Gauge}
            entradilla={resumen?.texto}
          />
          <div className="cuerpo">
            {nota ? (
              <blockquote className="nota-del-entrenador" data-bloque="nota">
                <span>
                  {datos.entrenador
                    ? `Nota de ${datos.entrenador}`
                    : nota.titulo}
                </span>
                {nota.texto}
              </blockquote>
            ) : null}
            {arriba.length > 0 ? (
              <Cifras filas={arriba} plan={plan!} bloque="resumen" />
            ) : (
              <p className="aviso-suave">
                Sin cifras: faltan datos para calcularlas.
              </p>
            )}
            {conBebida || (corta && !bebidaAbajo) ? <AvisosDeLaBebida corta={corta} /> : null}
          </div>
        </section>

        {resto.map(({ s, texto, extra }) => {
          const Icono = ICONO_DE_SECCION[s.clave] ?? Route;
          const conFoto = s.clave === "prueba" ? fotoDeLaCarrera : null;
          const dos = s.clave === "prueba" && extra;
          return (
            <section
              key={s.clave}
              className={`capitulo capitulo-${s.clave}`}
              data-seccion={s.clave}
              id={`sec-${s.clave}`}
              aria-label={tituloDe(s.clave, "personal")}
            >
              <Cabecera
                id={`sec-${s.clave}-titulo`}
                n={++n}
                titulo={tituloDe(s.clave, "personal")}
                icono={Icono}
                foto={conFoto}
                compacta={!conFoto}
              />
              <div className="cuerpo">
                {dos ? (
                  <div className="dos-columnas">
                    <Prosa texto={texto} ia={s.origen === "ia"} />
                    {extra}
                  </div>
                ) : (
                  <>
                    <Prosa texto={texto} ia={s.origen === "ia"} />
                    {extra}
                  </>
                )}
              </div>
            </section>
          );
        })}

        <section className="capitulo capitulo-fuentes" data-seccion="fuentes" id="sec-fuentes">
          <div className="cuerpo">
            {/* La frase sanitaria (R12, `plan.sanitario`), con quién: la pinta el código, nunca la IA. */}
            {plan?.sanitario?.texto ? (
              <p className="sanitario" data-bloque="sanitario">
                <strong>
                  {plan.sanitario.texto.replace(
                    /^Esto/,
                    "Si has perdido la regla, tienes fracturas por estrés o pierdes peso sin buscarlo, esto",
                  )}
                </strong>
              </p>
            ) : null}
            {/* La firma, antes de las fuentes: sola tras ellas acababa en una hoja casi vacía (juicio 29-nov, medido en el PDF de Carla). */}
            {/* Firma él, en primera persona (C5: su voz); el logo, en el tono para fondo Noche. */}
            <div className="firma" data-bloque="firma">
              {/* (52) Sin revisar: nunca su firma en primera persona. En su sitio, UNA línea discreta que dice cómo se hizo (4-dic). */}
              {datos.sinRevisar ? null : datos.entrenador ? (
                <p className="firma-voz">
                  {datos.fecha
                    ? `Lo he revisado y aprobado yo el ${fmtFecha(datos.fecha, true, false)}. `
                    : ""}
                  Si algo no te cuadra, escríbeme antes de la carrera.
                </p>
              ) : null}
              {autoria ? (
                <p className="firma-autoria" data-autoria={datos.sinRevisar ? "sin-revisar" : "ia"}>
                  {autoria}
                </p>
              ) : null}
              <div>
                {datos.entrenador ? <strong>{datos.entrenador}</strong> : null}
                <LogoNexo tono="oscuro" alto={22} />
              </div>
            </div>
            <div className="fuentes" data-bloque="fuentes">
              <h3>Fuentes</h3>
              {carrera.normativa_url ? (
                <p>
                  Reglamento oficial:{" "}
                  <a href={carrera.normativa_url}>{carrera.normativa_url}</a>
                </p>
              ) : null}
              {carrera.web_oficial ? (
                <p>
                  Web oficial:{" "}
                  <a href={carrera.web_oficial}>{carrera.web_oficial}</a>
                </p>
              ) : null}
              {fuentes.length > 0 ? (
                <p>Datos de la carrera: {fuentes.join(" · ")}</p>
              ) : null}
              <p>
                Consensos científicos de las pautas: {referencias.join(" · ")}.
              </p>
              {cifras.luz ? <p>Sol: cálculo propio (NOAA).</p> : null}
              {cifras.clima?.origen === "prevision" &&
              datos.atribucionDelTiempo ? (
                <p data-fuente="open-meteo">
                  Previsión del tiempo: {datos.atribucionDelTiempo}{" "}
                  (creativecommons.org/licenses/by/4.0). WBGT y ritmos
                  calculados por nosotros a partir de esos datos.
                </p>
              ) : null}
              {fotoDeLaCarrera ? (
                <p>
                  <span className="credito">
                    <CreditoDeFoto foto={fotoDeLaCarrera} />
                  </span>
                </p>
              ) : null}
            </div>
            {privacidadHref ? (
              <p className="privacidad" data-bloque="privacidad">
                Preparado para ti por {datos.entrenador ?? "tu entrenador"} con Nexo. Privacidad:{" "}
                <a href={privacidadHref}>{privacidadHref.replace(/^https?:\/\//, "")}</a>.
              </p>
            ) : null}
          </div>
        </section>
      </div>
    </main>
  );
}
