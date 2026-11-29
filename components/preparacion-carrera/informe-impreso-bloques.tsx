// ESPEJO de entrenos-atleta/components/preparacion-carrera/informe-impreso-bloques.tsx — idéntico. Nace en Nexo; aquí lo pinta la pestaña «Nexo» de la revisión. Lo vigila `npm run espejo:check` del atleta (COPIAS_EN_EL_ENTRENADOR): un arreglo en un lado se lleva al otro en el mismo paso.
import type { ReactNode } from "react";

import { abiertoEn } from "@/lib/preparacion-carrera/horario-osm";
import { fmtHoraDelDiaD, TEXTO_DEL_DIA_D, type DiaD } from "@/lib/preparacion-carrera/dia-d";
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
import { TITULOS_DE_SECCION } from "@/lib/preparacion-carrera/informe";
import { horarioDelDia, type Logistica } from "@/lib/preparacion-carrera/logistica";
import { fmtDiferencia, type LuzDeLaCarrera } from "@/lib/preparacion-carrera/luz";
import { fmtEntre } from "@/lib/preparacion-carrera/rango";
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
 */

/** Las secciones de la fila (lo que dice si cada una se ve). Sin ellas (filas de antes), todo se ve. */
export type SeccionesDeLaFila = ReadonlyArray<Pick<SeccionDelInforme, "clave" | "visible">> | null | undefined;

export function Seccion({
  id,
  titulo,
  texto,
  children,
  regla,
  secciones,
  aunqueOculta = false,
}: {
  id: ClaveDeSeccion;
  titulo: string;
  texto?: string;
  children?: ReactNode;
  regla?: string;
  secciones: SeccionesDeLaFila;
  /** Solo el material: ocultarlo quita la lista, no la normativa (`SECCIONES`). */
  aunqueOculta?: boolean;
}) {
  if (!aunqueOculta && !estaVisible(secciones, id)) return null;
  return (
    <section className={s.seccion} aria-labelledby={`sec-${id}`} data-regla={regla}>
      <h2 id={`sec-${id}`} className={s.h2}>
        {titulo}
      </h2>
      {texto ? <p className={s.prosa}>{texto}</p> : null}
      {children}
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
  if (!estaVisible(secciones, "logistica")) return null;
  const l: Logistica | null = carrera.logistica ?? null;
  const llegar = [...delTipo(entorno, "estacion"), ...delTipo(entorno, "aparcamiento")];
  if (!l && llegar.length === 0) return null;
  const filas: Array<{ que: string; donde: ReactNode; cuando: ReactNode; url: string | null }> = [];
  if (l?.salida?.lugar) filas.push({ que: "Salida", donde: l.salida.lugar, cuando: carrera.hora_salida ?? "—", url: carrera.fuentes?.["salida_hora"] ?? null });
  if (l?.meta?.lugar) filas.push({ que: "Meta", donde: l.meta.lugar, cuando: "—", url: null });
  if (l?.dorsal) {
    filas.push({
      que: "Dorsal",
      donde: [l.dorsal.lugar, l.dorsal.direccion].filter(Boolean).join(" · ") || "—",
      cuando:
        l.dorsal.dias.length > 0 ? (
          <>
            {l.dorsal.dias.map((d, i) => (
              // Zaragoza y Castellón publican dos tramos el mismo día: la fecha sola no es clave.
              <span key={`${d.fecha}-${d.desde}-${i}`} className={s.evento}>
                {diaCorto(d.fecha)} <span className={s.sinCortar}>{horarioDelDia(d)}</span>
              </span>
            ))}
          </>
        ) : (
          "sin horario publicado"
        ),
      url: l.dorsal.url,
    });
  }
  if (l?.feria) filas.push({ que: "Feria", donde: [l.feria.nombre, l.feria.lugar].filter(Boolean).join(" · ") || "—", cuando: "—", url: l.feria.url });
  if (l?.consigna) filas.push({ que: "Consigna", donde: l.consigna.lugar ?? "—", cuando: l.consigna.cierre ? `cierra ${l.consigna.cierre}` : "sin hora publicada", url: l.consigna.url });
  if (l?.cajones) filas.push({ que: "Cajones", donde: "—", cuando: l.cajones.cierre ? `cierran ${l.cajones.cierre}` : "sin hora publicada", url: l.cajones.url });
  if (l?.transporte?.nota) filas.push({ que: "Transporte", donde: l.transporte.nota, cuando: "—", url: l.transporte.url });

  return (
    <Seccion id="logistica" titulo={TITULOS_DE_SECCION.logistica} texto={texto} secciones={secciones}>
      {filas.length > 0 ? (
        <table className={`${s.tabla} ${s.tablaFija}`}>
          <thead>
            <tr>
              <th scope="col" className={s.colQue}>
                Qué
              </th>
              <th scope="col">Dónde</th>
              <th scope="col" className={s.colCuando}>
                Cuándo
              </th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.que}>
                <th scope="row" className={s.filaQue}>
                  <Enlazado url={f.url}>{f.que}</Enlazado>
                </th>
                <td>{f.donde}</td>
                <td>{f.cuando}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {llegar.length > 0 ? <TablaDeLugares lugares={llegar} titulo="Cómo llegar a la salida" conTipo referencia={entorno?.referencia} /> : null}
      {l ? (
        <p className={s.fuente}>
          Fuente: {[...new Set([l.dorsal?.url, l.feria?.url, l.consigna?.url, l.cajones?.url, l.transporte?.url].filter((x): x is string => !!x).map(dominio))].join(" · ") || "web oficial"}
          {llegar.length > 0 ? <> · <Osm /></> : null}
        </p>
      ) : llegar.length > 0 ? (
        <p className={s.fuente}>
          <Osm />
        </p>
      ) : null}
    </Seccion>
  );
}

/* ── C. El día de la carrera por horas ───────────────────────────────────── */

export function BloqueDiaD({ diaD, secciones, texto }: { diaD: DiaD | null | undefined; secciones: SeccionesDeLaFila; texto?: string }) {
  if (!diaD || diaD.filas.length === 0 || !estaVisible(secciones, "dia_d")) return null;
  return (
    <Seccion id="dia_d" titulo={TITULOS_DE_SECCION.dia_d} texto={texto} secciones={secciones}>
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
              <td>{f.origen.tipo === "oficial" && f.origen.url && f.clave !== "salida" ? <a href={f.origen.url}>{TEXTO_DEL_DIA_D[f.clave]}</a> : TEXTO_DEL_DIA_D[f.clave]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Seccion>
  );
}

/* ── F y G. Material y normativa ─────────────────────────────────────────── */

const ORIGEN_DEL_AGUA: Record<string, string> = { prevision: "previsión", tipico: "típica" };

export function BloqueMaterial({ material, carrera, secciones }: { material: MaterialDelInforme | null | undefined; carrera: FotoDeLaCarrera; secciones: SeccionesDeLaFila }) {
  if (!material) return null;
  const n = material.neopreno;
  const normativa = normativaDeLaCarrera(carrera, n);
  const conLista = estaVisible(secciones, "material");
  return (
    <Seccion id="material" titulo={TITULOS_DE_SECCION.material} secciones={secciones} aunqueOculta>
      {conLista ? (
        <div className={s.listas}>
          {material.grupos.map((g) => (
            <div key={g.grupo} className={s.lista}>
              <h3 className={s.h3}>{tituloDelGrupo(g.grupo, material.bolsas)}</h3>
              <ul>
                {g.items.map((k) => (
                  <li key={k}>{TEXTO_DE_MATERIAL[k]}</li>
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
                </td>
                <td className={s.num}>{h.datos.estrellas ?? "—"}</td>
                <td className={s.num}>{distanciaEnLaTabla(h, ref)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      {supers.length > 0 ? (
        <table className={`${s.tabla} ${s.tablaFija}`}>
          <caption>Comprar</caption>
          <thead>
            <tr>
              <th scope="col">Súper</th>
              <th scope="col" className={s.colDistancia}>
                {distancia}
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
                </td>
                <td className={s.num}>{distanciaEnLaTabla(x, ref)}</td>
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
      ) : null}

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
