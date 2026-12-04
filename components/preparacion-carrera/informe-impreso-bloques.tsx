// ESPEJO de entrenos-atleta/components/preparacion-carrera/informe-impreso-bloques.tsx — idéntico. Nace en Nexo; aquí lo pinta la pestaña «Nexo» de la revisión. Lo vigila `npm run espejo:check` del atleta (COPIAS_EN_EL_ENTRENADOR): un arreglo en un lado se lleva al otro en el mismo paso.
// ORIGINAL; entrenos-online/components/preparacion-carrera/informe-impreso-bloques.tsx es su ESPEJO idéntico (`COPIAS_EN_EL_ENTRENADOR`, `npm run espejo:check`): la pestaña «Nexo» de la revisión del entrenador lo pinta tal cual.
import { cloneElement, Fragment, isValidElement, type ReactNode } from "react";

import { enlaceDelSitio } from "@/lib/preparacion-carrera/enlace-al-mapa";
import { abiertoEn } from "@/lib/preparacion-carrera/horario-osm";
import { fmtHoraDelDiaD, TEXTO_DEL_DIA_D, textoDeLaOleada, type DiaD } from "@/lib/preparacion-carrera/dia-d";
import {
  ATRIBUCION_OSM,
  cabeceraDeDistancia,
  delTipo,
  diasDeApertura,
  distanciaEnLaTabla,
  URL_ATRIBUCION_OSM,
  urlOsm,
  type EntornoDelInforme,
  type LugarDelEntorno,
} from "@/lib/preparacion-carrera/entorno-del-informe";
import { fmtFecha, TITULOS_DE_SECCION } from "@/lib/preparacion-carrera/informe";
import type { Manana } from "@/lib/preparacion-carrera/manana";
import { fmtDiferencia, type LuzDeLaCarrera } from "@/lib/preparacion-carrera/luz";
import { fmtEntre, unidadesPegadas } from "@/lib/preparacion-carrera/rango";
import type { TomasDelPlan, TramoDeTomas } from "@/lib/preparacion-carrera/tomas";
import {
  normativaDeLaCarrera,
  REGLAS_DE_NEOPRENO,
  TEXTO_DE_MATERIAL,
  TEXTO_DEL_NEOPRENO,
  tituloDelGrupo,
  umbralesDelNeopreno,
  type MaterialDelInforme,
} from "@/lib/preparacion-carrera/material";
import type { ClaveDeSeccion, FotoDeLaCarrera, SeccionDelInforme } from "@/lib/preparacion-carrera/modelo";
import { estaVisible } from "@/lib/preparacion-carrera/motor/secciones";
import {
  avisosDeNoLlega,
  cabeceraDeLasTomas,
  fechaDeLasCifras,
  filasDeLaCarrera,
  filasDeLasTomas,
  fmtDistancia as fmtDistanciaDeLasTomas,
  hayTomasQuePintar,
  loQueLleva,
  nombraMarcas,
  supermercadosParaComprar,
  tambienLleva,
  TEXTOS_DE_LAS_TOMAS,
  textoDeLasCifras,
  textoDeLoQueLleva,
} from "@/lib/preparacion-carrera/pintar-tomas";

import { DibujoDelProducto } from "./dibujo-del-producto";
import { EnlaceAlMapa } from "./enlace-al-mapa";
import { hayLogisticaQuePintar, LogisticaDelInforme } from "./logistica-del-informe";
import { MaterialParaTachar } from "./material-para-tachar";
import { MananaDelDiaD } from "./manana-del-dia-d";
import s from "./informe-impreso.module.css";

/**
 * LOS BLOQUES DEL INFORME DEL 28-NOV (DISENO-chatbot-y-entorno.md §3, P4):
 * logística oficial (D, con E), el día de la carrera por horas (C), material y
 * normativa (F, G), la luz (H) y lo de alrededor de la salida (A, B, I, J, K).
 * TABLAS, sin IA: los números salen de `cifras` (reglas) y de `entradas` (la
 * foto de la carrera y el entorno de OpenStreetMap, leído al generar); encima,
 * si la hay, la frase de su sección (de las reglas o del entrenador). Lo que
 * no hay no se pinta; lo de OSM lleva su atribución.
 * Lo usa `informe-impreso.tsx`, que también toma de aquí `Seccion` y `Dato`.
 *
 * LO OCULTO NO SE PINTA (MOTOR-UNICO §3.3): cada sección y cada bloque reciben
 * las `secciones` de la fila y miran `estaVisible` (`motor/secciones.ts`, espejo).
 * Una sección que el entrenador ocultó no sale, ni su texto ni sus tablas; el
 * material oculto quita la lista, pero el neopreno y la normativa siguen.
 *
 * «TUS TOMAS» (NUTRICION-TOMAS.md §6, `BloqueTomas`): dentro de «Hidratos,
 * bebida y sodio», el reparto de `cifras.plan.tomas` (regla TM) en una tabla
 * por tramo, lo que da la carrera («te sirve / no te sirve», con su certeza),
 * lo que se lleva, lo que no entra en el reparto y, si hay que llevar algo,
 * hasta 3 supermercados del entorno («Para comprar lo que te falta»). Los
 * nombres de los productos los pinta el código desde los datos (los eligió la
 * persona o los da la organización); la prosa no los nombra.
 */

/** Las secciones de la fila (lo que dice si cada una se ve). Sin ellas (filas de antes), todo se ve. */
export type SeccionesDeLaFila = ReadonlyArray<Pick<SeccionDelInforme, "clave" | "visible">> | null | undefined;

/**
 * CADA CIFRA PEGADA A SU UNIDAD en lo que pinta una sección (QA 4-dic: «5:11–5:26» en una línea
 * y «/km» en la siguiente): los textos de dentro, ya escritos, pasan por `unidadesPegadas`
 * (`rango.ts`, el espacio duro). Baja por las etiquetas (p, li, td, span…), no por los dibujos
 * (svg) ni por los componentes (cada uno pinta lo suyo; las cifras de las tablas ya van en `.num`,
 * sin partirse). Lo usa `Seccion`: con ella, la prosa y
 * lo de dentro de todas las secciones del informe.
 */
export function conUnidadesPegadas(nodo: ReactNode): ReactNode {
  if (typeof nodo === "string") return unidadesPegadas(nodo);
  if (Array.isArray(nodo)) {
    // «hasta {200} mg» son tres trozos: se juntan los de texto seguidos para ver la cifra junto a su unidad.
    const juntos: ReactNode[] = [];
    for (const x of nodo as ReactNode[]) {
      const ultimo = juntos.at(-1);
      if ((typeof x === "string" || typeof x === "number") && (typeof ultimo === "string" || typeof ultimo === "number")) juntos[juntos.length - 1] = `${ultimo}${x}`;
      else juntos.push(x);
    }
    // Al devolver una lista, cada elemento lleva su clave (si no la tenía, su posición): sin el aviso de React.
    return juntos.map((x, i) => {
      const r = conUnidadesPegadas(x);
      return isValidElement(r) && r.key == null ? cloneElement(r, { key: i }) : r;
    });
  }
  if (!isValidElement<{ children?: ReactNode }>(nodo) || (typeof nodo.type !== "string" && nodo.type !== Fragment) || nodo.type === "svg" || nodo.props.children === undefined) return nodo;
  return cloneElement(nodo, { children: conUnidadesPegadas(nodo.props.children) });
}

export function Seccion({
  id,
  titulo,
  texto,
  children,
  regla,
  secciones,
  aunqueOculta = false,
  prosaDespues = false,
}: {
  id: ClaveDeSeccion;
  titulo: string;
  texto?: string;
  children?: ReactNode;
  regla?: string;
  secciones: SeccionesDeLaFila;
  /** Solo el material: ocultarlo quita la lista, no la normativa (`SECCIONES`). */
  aunqueOculta?: boolean;
  /** La frase debajo de lo de dentro (el resumen: primero las cifras grandes). */
  prosaDespues?: boolean;
}) {
  if (!aunqueOculta && !estaVisible(secciones, id)) return null;
  const prosa = texto ? <p className={s.prosa}>{unidadesPegadas(texto)}</p> : null;
  return (
    <section className={s.seccion} aria-labelledby={`sec-${id}`} data-regla={regla}>
      <h2 id={`sec-${id}`} className={s.h2}>
        {titulo}
      </h2>
      {prosaDespues ? null : prosa}
      {conUnidadesPegadas(children)}
      {prosaDespues ? prosa : null}
    </section>
  );
}

export function Dato({ k, v }: { k: string; v: ReactNode }) {
  return (
    <>
      <dt>{k}</dt>
      <dd data-k={k}>{v}</dd>
    </>
  );
}

/** «https://www.zurichmaratonsevilla.es/zms-…» → «zurichmaratonsevilla.es». */
function dominio(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Un texto que, si hay URL, enlaza a ella. */
const Enlazado = ({ url, children }: { url: string | null | undefined; children: ReactNode }) => (url ? <a href={url}>{children}</a> : <>{children}</>);

const DIA_CORTO = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
/** «2027-02-20» → «Sáb 20». */
function diaCorto(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return `${DIA_CORTO[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d}`;
}

const grados = (x: number) => x.toLocaleString("es-ES", { maximumFractionDigits: 1 });

/* ── D. Logística oficial (y E, cómo llegar) ─────────────────────────────── */

/**
 * La sección, con el MISMO pintor que el A4 del entrenador (`logistica-del-informe.tsx`,
 * juicio de calidad 29-nov #2: un concepto, un sitio): la tabla de la ficha, lo ampliado,
 * cómo llegar a la salida y sus fuentes. Aquí solo va la sección y la clase de la tabla.
 */
export function BloqueLogistica({
  carrera,
  entorno,
  secciones,
  texto,
}: {
  carrera: FotoDeLaCarrera;
  entorno: EntornoDelInforme | null | undefined;
  secciones: SeccionesDeLaFila;
  /** Su frase (de las reglas, o la que escribió el entrenador). */
  texto?: string;
}) {
  if (!estaVisible(secciones, "logistica") || !hayLogisticaQuePintar(carrera, entorno)) return null;
  return (
    <Seccion id="logistica" titulo={TITULOS_DE_SECCION.logistica} texto={texto} secciones={secciones}>
      <LogisticaDelInforme carrera={carrera} entorno={entorno} claseDeTabla={`${s.tabla} ${s.tablaFija}`} />
    </Seccion>
  );
}

/* ── C. El día de la carrera por horas ───────────────────────────────────── */

export function BloqueDiaD({
  diaD,
  calentamiento,
  manana,
  secciones,
  texto,
}: {
  diaD: DiaD | null | undefined;
  /** La frase del calentamiento (`textoDelCalentamiento`): su fila va en la tabla y la frase, debajo. */
  calentamiento?: string | null;
  /** «Mañana» (`mananaDelInforme`, 4-dic): la tarjeta de arriba, despertarse → salida. */
  manana?: Manana | null;
  secciones: SeccionesDeLaFila;
  texto?: string;
}) {
  if (!diaD || diaD.filas.length === 0 || !estaVisible(secciones, "dia_d")) return null;
  // SU salida con la oficial al lado («oleada 8 · salida oficial 08:15»).
  const oleada = textoDeLaOleada(diaD);
  return (
    <Seccion id="dia_d" titulo={TITULOS_DE_SECCION.dia_d} texto={texto} secciones={secciones}>
      <MananaDelDiaD manana={manana} />
      <table className={s.tabla}>
        <thead>
          <tr>
            <th scope="col">Hora</th>
            <th scope="col">Qué</th>
          </tr>
        </thead>
        <tbody>
          {diaD.filas.map((f) => (
            <tr key={f.clave} className={f.clave === "salida" ? s.destacada : undefined} data-regla={f.origen.tipo === "regla" ? f.origen.regla : "oficial"}>
              <td className={s.num}>{fmtHoraDelDiaD(f)}</td>
              <td>
                {f.origen.tipo === "oficial" && f.origen.url && f.clave !== "salida" ? <a href={f.origen.url}>{TEXTO_DEL_DIA_D[f.clave]}</a> : TEXTO_DEL_DIA_D[f.clave]}
                {f.clave === "salida" && oleada ? <span className={s.detalle}>{oleada}</span> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {calentamiento ? (
        <p className={s.nota} data-regla="CA">
          {calentamiento}
        </p>
      ) : null}
    </Seccion>
  );
}

/* ── F y G. Material y normativa ─────────────────────────────────────────── */

const ORIGEN_DEL_AGUA: Record<string, string> = { prevision: "previsión", tipico: "típica" };

export function BloqueMaterial({
  material,
  carrera,
  secciones,
  llevas = [],
  id = null,
}: {
  material: MaterialDelInforme | null | undefined;
  carrera: FotoDeLaCarrera;
  secciones: SeccionesDeLaFila;
  /** Lo que lleva de sus tomas (`loQueLleva` → `textoDeLoQueLleva`), junto a «Tus hidratos de carrera». */
  llevas?: readonly string[];
  /**
   * El informe (su `id`): con él, la lista se TACHA en pantalla y lo tachado se queda en el aparato
   * (`MaterialParaTachar`, mejora 9); al imprimir, casillas vacías. Sin él, la lista para marcar a mano.
   */
  id?: string | null;
}) {
  if (!material) return null;
  const n = material.neopreno;
  const normativa = normativaDeLaCarrera(carrera, n);
  const conLista = estaVisible(secciones, "material");
  return (
    <Seccion id="material" titulo={TITULOS_DE_SECCION.material} secciones={secciones} aunqueOculta>
      {conLista && id ? (
        <MaterialParaTachar
          id={id}
          grupos={material.grupos.map((g) => ({
            clave: g.grupo,
            titulo: tituloDelGrupo(g.grupo, material.bolsas),
            cosas: g.items.map((k) => ({ clave: k, texto: TEXTO_DE_MATERIAL[k], detalle: k === "hidratos_propios" && llevas.length > 0 ? llevas.join(" · ") : null })),
          }))}
        />
      ) : conLista ? (
        <div className={s.listas}>
          {material.grupos.map((g) => (
            <div key={g.grupo} className={s.lista}>
              <h3 className={s.h3}>{tituloDelGrupo(g.grupo, material.bolsas)}</h3>
              <ul>
                {g.items.map((k) => (
                  <li key={k}>
                    {TEXTO_DE_MATERIAL[k]}
                    {k === "hidratos_propios" && llevas.length > 0 ? <span className={s.detalle}>{llevas.join(" · ")}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : null}
      {n ? (
        <dl className={s.ficha} data-regla="neopreno">
          <Dato k="Agua" v={n.agua_c !== null ? `${grados(n.agua_c)} °C${n.origen_agua ? ` (${ORIGEN_DEL_AGUA[n.origen_agua]})` : ""}` : "sin dato"} />
          <Dato k="Neopreno" v={<strong>{TEXTO_DEL_NEOPRENO[n.estado]}</strong>} />
          <Dato
            k={REGLAS_DE_NEOPRENO[n.reglamento].nombre}
            v={
              <>
                {umbralesDelNeopreno(n.reglamento, n.distancia_m)} · <a href={REGLAS_DE_NEOPRENO[n.reglamento].url}>{REGLAS_DE_NEOPRENO[n.reglamento].articulo}</a>
              </>
            }
          />
          <Dato k="Decisión final" v="la organización, el día de la carrera" />
        </dl>
      ) : null}
      <table className={`${s.tabla} ${s.tablaFija}`}>
        <caption>Lo que puede descalificarte</caption>
        <thead>
          <tr>
            <th scope="col">Qué</th>
            <th scope="col" className={s.colFuente}>
              Fuente
            </th>
          </tr>
        </thead>
        <tbody>
          {normativa.map((f, i) => (
            <tr key={`${f.clave}-${i}`}>
              <td>
                {f.que}
                {f.detalle ? <span className={s.detalle}>{f.detalle}</span> : null}
              </td>
              <td>{f.url ? <a href={f.url}>{dominio(f.url)}</a> : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Seccion>
  );
}

/* ── H. La luz ───────────────────────────────────────────────────────────── */

export function DatosDeLaLuz({ luz }: { luz: LuzDeLaCarrera | null | undefined }) {
  if (!luz) return null;
  return (
    <dl className={s.cifras} data-regla="luz">
      {luz.amanecer ? <Dato k="Amanecer" v={`${luz.amanecer}${luz.salida_antes_del_amanecer ? " · sales de noche" : ""}`} /> : null}
      {luz.puesta ? <Dato k="Puesta de sol" v={luz.puesta} /> : null}
      {luz.llegada_desde ? (
        <Dato
          k="Llegada prevista"
          v={`${
            // Sin `llegada_hasta`: la más lenta pasa de medianoche (IRONMAN); se da la primera y que es de noche.
            !luz.llegada_hasta ? `desde ${luz.llegada_desde}` : fmtEntre(luz.llegada_desde, luz.llegada_hasta)
          }${luz.llegada_despues_de_la_puesta ? " · de noche" : ""}`}
        />
      ) : luz.llegada_despues_de_la_puesta ? (
        <Dato k="Llegada prevista" v="de noche" />
      ) : null}
      <Dato k="Hora local" v={luz.diferencia_peninsula_min !== null ? `${fmtDiferencia(luz.diferencia_peninsula_min)} que en la península` : "la de la península"} />
    </dl>
  );
}

/* ── A, B, I, J y K. Alrededor de la salida ──────────────────────────────── */

const Osm = () => (
  <a href={URL_ATRIBUCION_OSM} className={s.osm}>
    {ATRIBUCION_OSM}
  </a>
);

const NOMBRE_DEL_TIPO: Record<string, string> = {
  estacion: "Estación",
  aparcamiento: "Aparcamiento",
  farmacia: "Farmacia",
  urgencias: "Urgencias",
  fuente: "Fuente",
  parque: "Parque",
};

function TablaDeLugares({
  lugares,
  titulo,
  conTipo = false,
  referencia,
}: {
  lugares: LugarDelEntorno[];
  titulo: string;
  conTipo?: boolean;
  referencia: EntornoDelInforme["referencia"] | undefined;
}) {
  return (
    <table className={`${s.tabla} ${s.tablaFija}`}>
      <caption>{titulo}</caption>
      <thead>
        <tr>
          {conTipo ? (
            <th scope="col" className={s.colQue}>
              Qué
            </th>
          ) : null}
          <th scope="col">Nombre</th>
          <th scope="col" className={s.colDistancia}>
            {cabeceraDeDistancia(referencia)}
          </th>
        </tr>
      </thead>
      <tbody>
        {lugares.map((l) => (
          <tr key={`${l.tipo}-${l.osm ?? l.nombre}-${l.distancia_m}`}>
            {conTipo ? <td>{NOMBRE_DEL_TIPO[l.tipo] ?? l.tipo}</td> : null}
            <td>
              <Enlazado url={l.datos.web ?? urlOsm(l)}>{l.nombre}</Enlazado>
              <EnlaceAlMapa enlace={enlaceDelSitio(l)} nombre={l.nombre} />
            </td>
            <td className={s.num}>{distanciaEnLaTabla(l, referencia)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Lo que dice el horario de OSM ese día, sin suponer nada (`abiertoEn`, el lector del chat). */
function apertura(horario: string | undefined, fecha: string): string {
  const a = abiertoEn(horario ?? null, fecha);
  if (a.estado === "desconocido") return "sin horario en OSM";
  const texto = a.estado === "cerrado" ? "cerrado" : a.franjas.join(", ") || "abierto";
  return a.salvoFestivo ? `${texto} (salvo festivo)` : texto;
}

/** Los supermercados con lo que abren la víspera y el día de la carrera: los de «Alrededores» y los de «Para comprar lo que te falta». */
function TablaDeSupermercados({
  supers,
  titulo,
  fecha,
  referencia,
}: {
  supers: LugarDelEntorno[];
  titulo: string;
  fecha: string | null;
  referencia: EntornoDelInforme["referencia"] | undefined;
}) {
  const dias = diasDeApertura(fecha);
  return (
    <table className={`${s.tabla} ${s.tablaFija}`}>
      <caption>{titulo}</caption>
      <thead>
        <tr>
          <th scope="col">Súper</th>
          <th scope="col" className={s.colDistancia}>
            {cabeceraDeDistancia(referencia)}
          </th>
          {dias ? (
            <>
              <th scope="col" className={s.colDia}>
                {diaCorto(dias.dia_antes)}
              </th>
              <th scope="col" className={s.colDia}>
                {diaCorto(dias.dia_d)} · carrera
              </th>
            </>
          ) : null}
        </tr>
      </thead>
      <tbody>
        {supers.map((x) => (
          <tr key={`${x.osm ?? x.nombre}`}>
            <td>
              <Enlazado url={x.datos.web ?? urlOsm(x)}>{x.nombre}</Enlazado>
              <EnlaceAlMapa enlace={enlaceDelSitio(x)} nombre={x.nombre} />
            </td>
            <td className={s.num}>{distanciaEnLaTabla(x, referencia)}</td>
            {dias ? (
              <>
                <td>{apertura(x.datos.horario, dias.dia_antes)}</td>
                <td>{apertura(x.datos.horario, dias.dia_d)}</td>
              </>
            ) : null}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function BloqueEntorno({
  entorno,
  fecha,
  triatlon,
  conDondeEntrenar,
  secciones,
  texto,
}: {
  entorno: EntornoDelInforme | null | undefined;
  fecha: string | null;
  triatlon: boolean;
  /** ¿Enlazar a «Dónde entrenar» de Nexo? Sin sesión (la página pública), no. */
  conDondeEntrenar: boolean;
  secciones: SeccionesDeLaFila;
  texto?: string;
}) {
  if (!entorno || entorno.lugares.length === 0 || !estaVisible(secciones, "entorno")) return null;
  const ref = entorno.referencia;
  const hoteles = delTipo(entorno, "hotel");
  const supers = delTipo(entorno, "supermercado");
  const salud = [...delTipo(entorno, "farmacia"), ...delTipo(entorno, "urgencias")];
  const diaAntes = [...delTipo(entorno, "parque"), ...delTipo(entorno, "fuente")];
  const verDespues = delTipo(entorno, "atraccion");
  const dias = diasDeApertura(fecha);
  const distancia = cabeceraDeDistancia(ref);
  // La pestaña de «Dónde entrenar» viaja en `?en=` (y la instalación en `?tipo=`): app/(app)/donde-entrenar.
  const dondeEntrenarHref = conDondeEntrenar ? (triatlon ? "/donde-entrenar?en=interior&tipo=piscina" : "/donde-entrenar?en=aire-libre") : null;

  return (
    <Seccion id="entorno" titulo={TITULOS_DE_SECCION.entorno} texto={texto} secciones={secciones}>
      {hoteles.length > 0 ? (
        <table className={`${s.tabla} ${s.tablaFija}`}>
          <caption>Dormir</caption>
          <thead>
            <tr>
              <th scope="col">Hotel</th>
              <th scope="col" className={s.colEstrellas}>
                ★
              </th>
              <th scope="col" className={s.colDistancia}>
                {distancia}
              </th>
            </tr>
          </thead>
          <tbody>
            {hoteles.map((h) => (
              <tr key={`${h.osm ?? h.nombre}`}>
                <td>
                  <Enlazado url={h.datos.web ?? urlOsm(h)}>{h.nombre}</Enlazado>
                  <EnlaceAlMapa enlace={enlaceDelSitio(h)} nombre={h.nombre} />
                </td>
                <td className={s.num}>{h.datos.estrellas ?? "—"}</td>
                <td className={s.num}>{distanciaEnLaTabla(h, ref)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      {supers.length > 0 ? <TablaDeSupermercados supers={supers} titulo="Comprar" fecha={fecha} referencia={ref} /> : null}

      <table className={`${s.tabla} ${s.tablaFija}`}>
        <caption>Salud</caption>
        <thead>
          <tr>
            <th scope="col">Dónde</th>
            <th scope="col" className={s.colDistancia}>
              {distancia}
            </th>
            {dias ? (
              <th scope="col" className={s.colDia}>
                {diaCorto(dias.dia_d)} · carrera
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          <tr className={s.destacada}>
            <td>Emergencias</td>
            <td className={s.num}>112</td>
            {dias ? <td>siempre</td> : null}
          </tr>
          {salud.map((x) => (
            <tr key={`${x.tipo}-${x.osm ?? x.nombre}`}>
              <td>
                <Enlazado url={x.datos.web ?? urlOsm(x)}>{x.tipo === "urgencias" ? `Urgencias · ${x.nombre}` : x.nombre}</Enlazado>
                <EnlaceAlMapa enlace={enlaceDelSitio(x)} nombre={x.nombre} />
              </td>
              <td className={s.num}>{distanciaEnLaTabla(x, ref)}</td>
              {dias ? <td>{x.tipo === "farmacia" ? apertura(x.datos.horario, dias.dia_d) : "—"}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>

      {diaAntes.length > 0 || dondeEntrenarHref ? (
        <>
          {diaAntes.length > 0 ? <TablaDeLugares lugares={diaAntes} titulo="El día antes: soltar piernas y agua" conTipo referencia={ref} /> : <h3 className={s.h3}>El día antes</h3>}
          {dondeEntrenarHref ? (
            <p className={s.nota}>
              <a href={dondeEntrenarHref}>{triatlon ? "Piscinas cerca: Dónde entrenar" : "Rutas para soltar piernas: Dónde entrenar"}</a>
            </p>
          ) : null}
        </>
      ) : null}

      {verDespues.length > 0 ? <TablaDeLugares lugares={verDespues} titulo="Qué ver · para después de la carrera" referencia={ref} /> : null}

      <p className={s.fuente}>
        <Osm /> · distancias en línea recta
      </p>
    </Seccion>
  );
}

/* ── Tus tomas (NUTRICION-TOMAS §6; las tomas son de la regla TM, `tomas.ts`) ── */

/*
 * Las filas, los rótulos y las frases FIJAS salen de `pintar-tomas.ts` (el
 * mismo sitio que el A4 del entrenador): aquí solo se maqueta. Al atleta, lo
 * que da la carrera con el texto literal de la organización y la marca solo
 * si está confirmada (`filasDeLaCarrera(…, "persona")`), y «¿Cuenta en tu
 * plan?», nunca un juicio sobre la marca (VALIDACION-SALUD-CONSUMO §9).
 */

function TablaDeTomas({ t, tramo, cabecera, triatlon, conCafeina }: { t: TomasDelPlan; tramo: TramoDeTomas; cabecera: string; triatlon: boolean; conCafeina: boolean }) {
  const filas = filasDeLasTomas(t).filter((f) => f.tramo === tramo);
  if (filas.length === 0) return null;
  return (
    <table className={`${s.tabla} ${s.tablaFija}`} data-regla={t.regla}>
      <caption>{cabecera}</caption>
      <thead>
        <tr>
          <th scope="col" className={s.colKm}>
            Km
          </th>
          <th scope="col" className={s.colTiempo}>
            {tramo === "bici" ? "En bici" : triatlon ? "A pie" : "Tiempo"}
          </th>
          <th scope="col">Qué</th>
          <th scope="col" className={s.colGramos}>
            Hidr.
          </th>
          {conCafeina ? (
            <th scope="col" className={s.colCafeina}>
              Cafeína
            </th>
          ) : null}
        </tr>
      </thead>
      <tbody>
        {filas.map((f, i) => (
          <tr key={`${f.tramo}-${i}`} className={f.donde === "puesto" ? s.destacada : undefined}>
            <td className={s.num}>{f.km}</td>
            <td className={s.num}>{f.hora}</td>
            <td>
              {f.dibujo ? <DibujoDelProducto tipo={f.dibujo.tipo} color={f.dibujo.color} tamano={14} className={s.dibujo} /> : null}
              {f.que}
              {f.agua ? <span className={s.detalle}>{f.agua}</span> : null}
            </td>
            <td className={s.num}>{f.hidratos}</td>
            {conCafeina ? <td className={s.num}>{f.cafeina ?? "—"}</td> : null}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * «Tus tomas» dentro de «Hidratos, bebida y sodio». Lo que no hay no se pinta;
 * un informe de antes del 29-nov (sin `tomas`) no pinta nada. Los avisos de la
 * cafeína van con la de antes de la salida (`informe-impreso.tsx`).
 */
export function BloqueTomas({
  tomas: t,
  entorno,
  fecha,
  triatlon,
  secciones,
}: {
  tomas: TomasDelPlan | null | undefined;
  entorno: EntornoDelInforme | null | undefined;
  fecha: string | null;
  triatlon: boolean;
  secciones: SeccionesDeLaFila;
}) {
  if (!hayTomasQuePintar(t)) return null;
  const T = TEXTOS_DE_LAS_TOMAS;
  const conCafeina = t.tramos.some((x) => x.tomas.some((m) => m.cafeina_mg > 0));
  const cabeceras = cabeceraDeLasTomas(t);
  const llevas = loQueLleva(t);
  const tambien = tambienLleva(t);
  const carrera = filasDeLaCarrera(t, "persona");
  // «Para comprar»: la misma fuente que «Alrededores» (si el entrenador la ocultó, tampoco aquí).
  const supers = llevas.length > 0 && estaVisible(secciones, "entorno") ? supermercadosParaComprar(entorno, fecha) : [];
  const dias = diasDeApertura(fecha);
  const fechaDeLasFichas = fechaDeLasCifras(t);

  return (
    <div className={s.tomas} data-regla={t.regla}>
      <h3 className={s.h3}>{T.titulo}</h3>
      {avisosDeNoLlega(t).map((a) => (
        <p key={a} className={s.recuadro} data-aviso="no_llega">
          {a}
        </p>
      ))}
      {t.tramos.map((x, i) => (
        <TablaDeTomas key={x.tramo} t={t} tramo={x.tramo} cabecera={cabeceras[i] ?? ""} triatlon={triatlon} conCafeina={conCafeina} />
      ))}
      {llevas.length > 0 ? (
        <p className={s.nota}>
          <strong>{T.llevas}:</strong> {llevas.map(textoDeLoQueLleva).join(" · ")}
        </p>
      ) : null}
      {tambien.length > 0 ? (
        <ul className={s.tambien}>
          {tambien.map((x) => (
            <li key={x}>
              <strong>{T.tambien_llevas}:</strong> {x}
            </li>
          ))}
        </ul>
      ) : null}
      {conCafeina ? (
        <p className={s.nota} data-regla="R11">
          {T.cafeina}
        </p>
      ) : null}

      {carrera.length > 0 ? (
        <>
          <table className={`${s.tabla} ${s.tablaFija}`}>
            <caption>{T.de_la_carrera}</caption>
            <thead>
              <tr>
                <th scope="col" className={s.colKmLista}>
                  Km
                </th>
                <th scope="col">Qué dan</th>
                <th scope="col" className={s.colSirve}>
                  {T.cuenta}
                </th>
              </tr>
            </thead>
            <tbody>
              {carrera.map((f) => (
                <tr key={`${f.km}-${f.dice}`}>
                  <td className={s.kmLista}>{f.km}</td>
                  <td>
                    {f.dice}
                    {f.info ? <span className={s.detalle}>{f.info}</span> : null}
                  </td>
                  <td>{f.porque}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={s.nota}>{T.sigue_con_el_tuyo}</p>
        </>
      ) : null}
      <p className={s.nota}>{T.vaso}</p>

      {supers.length > 0 ? (
        <table className={`${s.tabla} ${s.tablaFija}`}>
          <caption>{T.para_comprar}</caption>
          <thead>
            <tr>
              <th scope="col">Súper</th>
              <th scope="col" className={s.colDistancia}>
                {cabeceraDeDistancia(entorno?.referencia)}
              </th>
              {dias ? (
                <>
                  <th scope="col" className={s.colDia}>
                    {diaCorto(dias.dia_antes)}
                  </th>
                  <th scope="col" className={s.colDia}>
                    {diaCorto(dias.dia_d)} · carrera
                  </th>
                </>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {supers.map((x) => (
              <tr key={`${x.osm ?? x.nombre}`}>
                <td>
                  <Enlazado url={x.osm ? `https://www.openstreetmap.org/${x.osm}` : null}>{x.nombre}</Enlazado>
                  <EnlaceAlMapa enlace={enlaceDelSitio(x)} nombre={x.nombre} />
                </td>
                <td className={s.num}>{fmtDistanciaDeLasTomas(x.distancia_m)}</td>
                {dias ? (
                  <>
                    <td>{x.vispera}</td>
                    <td>{x.dia_d}</td>
                  </>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      <p className={s.fuente}>
        {textoDeLasCifras(fechaDeLasFichas ? fmtFecha(fechaDeLasFichas, true, false) : null)}
        {nombraMarcas(t) ? ` ${T.marcas}` : ""}
        {supers.length > 0 ? ` · ${T.osm}` : ""}
      </p>
    </div>
  );
}
