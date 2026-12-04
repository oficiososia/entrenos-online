// ESPEJO de entrenos-atleta/components/preparacion-carrera/informe-impreso.tsx — idéntico. Nace en Nexo; aquí lo pinta la pestaña «Nexo» de la revisión. Lo vigila `npm run espejo:check` del atleta (COPIAS_EN_EL_ENTRENADOR): un arreglo en un lado se lleva al otro en el mismo paso.
import type { ReactNode } from "react";

import { NexoLogo } from "@/components/brand/nexo-logo";
import { ATRIBUCION_OPEN_METEO } from "@/lib/meteo/open-meteo";
import { textoDelCalentamiento } from "@/lib/preparacion-carrera/calentamiento";
import { calendarioConElDorsal, textoDeLaRecogida } from "@/lib/preparacion-carrera/dorsal-en-el-calendario";
import { bebidaYSodio, cifrasDelResumen } from "@/lib/preparacion-carrera/datos-clave-del-informe";
import { etiquetaDelPaso, fmtHoraDelPaso, fmtTiempoDelPaso, textoDelPlanB } from "@/lib/preparacion-carrera/estrategia-de-ritmo";
import {
  bandasDeLaCalculadora,
  filasDeUnaVersionAnterior,
  fmtDia,
  fmtFecha,
  fmtRango,
  fmtRangoDeRitmo,
  fmtTiempoFinal,
  referenciasDeLasReglas,
  seccionDeLaCarga,
  seccionDespuesDeMeta,
  tablaGeneralPorKilos,
  TEXTOS_DE_LA_CALCULADORA,
  TEXTOS_DE_LA_CARGA,
  textoDeLaReglaPorKilo,
  textoDelEvento,
  TITULOS_DE_SECCION,
} from "@/lib/preparacion-carrera/informe";
import { mananaDelInforme } from "@/lib/preparacion-carrera/manana";
import { lineaDeLaAutoria, type ClaveDeSeccion, type FotoDeLaCarrera, type InformeDeCarrera, type SeccionDelInforme, type Tramo, type TramoDelRecorrido } from "@/lib/preparacion-carrera/modelo";
import { tituloDelPlano, type PlanoParaPintar } from "@/lib/preparacion-carrera/mapa/plano";
import { estaVisible } from "@/lib/preparacion-carrera/motor/secciones";
import { avisosDeLaCafeina, hayTomasQuePintar, loQueLleva, textoDeLoQueLleva } from "@/lib/preparacion-carrera/pintar-tomas";
import type { PlanDelInforme } from "@/lib/preparacion-carrera/plan";
import { EXPLICACION_DEL_CALOR, G_DE_HIDRATOS_POR_HORA, G_POR_KILO, G_POR_KILO_Y_DIA, nivelDeCalor, PALABRA_DEL_CALOR, ROTULO_DEL_CALOR } from "@/lib/preparacion-carrera/palabras-del-corredor";
import { fmtEntre } from "@/lib/preparacion-carrera/rango";

import { AntesDeUsar } from "./antes-de-usar";
import { EnlaceAlMapa } from "./enlace-al-mapa";
import { BloqueDiaD, BloqueEntorno, BloqueLogistica, BloqueMaterial, BloqueTomas, Dato, DatosDeLaLuz, Seccion } from "./informe-impreso-bloques";
import { IdeaDeHidratos } from "./idea-de-hidratos";
import { MapaDeLaCarrera } from "./mapa-de-la-carrera";
import { GraficaDelRitmo, puestosParaLaGrafica, tomasParaLaGrafica, VIENTO_EN_TU_PLAN } from "./grafica-del-ritmo";
import s from "./informe-impreso.module.css";

/**
 * EL INFORME «PREPARAR CARRERA» como página para leer e IMPRIMIR (A4; el
 * navegador lo guarda en PDF: sin dependencias). Lo pintan la ruta del atleta
 * (`app/informe-carrera/[id]`) y la del enlace personal de la página pública.
 *
 * Todo número sale de `cifras.plan` (las reglas); la prosa de cada sección va
 * encima (`secciones`, de la IA validada o de las reglas). Los ids de regla y
 * los grados NO se enseñan (van en los datos y en `data-regla`, para revisar).
 * El recuadro del descargo va antes de cualquier cifra (TEXTOS.md §4.2), el de
 * la bebida junto a la bebida (§4.3) y el corto en el pie de cada hoja (§4.1).
 * Denso y sin relleno: tablas, no párrafos. Los bloques del 28-nov (logística,
 * día D, material y normativa, luz y alrededor de la salida) están en
 * `informe-impreso-bloques.tsx`.
 *
 * Lo que el entrenador ocultó (`visible: false`) no se pinta: ni su texto, ni
 * sus tablas, ni sus cifras en el resumen (`estaVisible`, MOTOR-UNICO §3.3).
 * Su nota (`nota`, la pone el motor primera) va arriba, justo después del
 * descargo: el descargo va antes de cualquier cifra (TEXTOS §4.2) y la nota
 * puede llevar alguna. El A4 del entrenador (`components/competiciones/
 * informe-a4.tsx`) y la guía hacen lo mismo con la misma fila.
 */

const NOMBRE_TRAMO: Record<Tramo, string> = { natacion: "Natación", bici: "Bici", carrera: "Carrera a pie" };

const grados = (x: number) => x.toLocaleString("es-ES", { maximumFractionDigits: 1 });

const km = (m: number | null | undefined) => (m ? `${(m / 1000).toLocaleString("es-ES", { maximumFractionDigits: 1 })} km` : null);

/** El perfil viene de la web oficial, a menudo en inglés (Flat · Rolling · Hilly). */
const PERFIL_EN: Record<string, string> = { flat: "llano", rolling: "ondulado", hilly: "con desnivel" };
const perfilEnEspanol = (p: string) => PERFIL_EN[p.trim().toLowerCase()] ?? p;

/** «two-loop», «single lap», «5 loop»… → «2 vueltas»; otra cosa (una descripción del recorrido), `null`. */
const NUMERO_EN: Record<string, string> = { one: "1", single: "1", two: "2", three: "3", four: "4" };
function vueltasDelCircuito(c: string): string | null {
  const m = c.trim().toLowerCase().match(/^(one|single|two|three|four|\d+(?:[.,]\d+)?)\s*-?\s*(?:loops?|laps?)$/);
  if (!m) return null;
  const n = NUMERO_EN[m[1]] ?? m[1];
  return n === "1" ? "una vuelta" : `${n} vueltas`;
}

/**
 * Un tramo en una línea: las cifras y, si el circuito es una descripción (por dónde se
 * pasa), esa descripción, salvo que la sección ya tenga su prosa (`conProsa`): la prosa de
 * «La carrera» sale justo de ahí (recorrido, cortes) y la ficha la repetía (rediseño 2-dic).
 */
function tramoEnUnaLinea(t: TramoDelRecorrido, tramo: Tramo, conProsa: boolean): string {
  const circuito = t.circuito && !t.vueltas ? (vueltasDelCircuito(t.circuito) ?? (conProsa ? null : t.circuito)) : null;
  const partes = [
    km(t.distancia_m),
    t.desnivel_positivo_m ? `+${t.desnivel_positivo_m} m` : null,
    t.perfil ? perfilEnEspanol(t.perfil) : null,
    t.vueltas ? `${t.vueltas} vueltas`.replace(/vueltas vueltas|laps vueltas/i, "vueltas") : null,
    circuito,
    tramo === "natacion" && t.agua ? `en ${t.agua}` : null,
    tramo === "natacion" && t.temperatura_agua_c ? `agua típica ${t.temperatura_agua_c} °C` : null,
    tramo === "natacion" && typeof t.neopreno_habitual === "boolean" ? (t.neopreno_habitual ? "neopreno habitual" : "sin neopreno habitual") : null,
    tramo === "bici" && t.drafting_permitido === false ? "sin drafting" : tramo === "bici" && t.drafting_permitido ? "con drafting" : null,
  ].filter(Boolean);
  return partes.join(" · ");
}

export interface PropsDelInforme {
  informe: InformeDeCarrera;
  /** Enlaces del pie (privacidad), absolutos o relativos. */
  privacidadHref?: string;
  /** Lo que va arriba a la derecha en pantalla (imprimir, volver): no se imprime. */
  acciones?: ReactNode;
  /** Enlazar a «Dónde entrenar» de Nexo (el día antes). Sin sesión —la página pública—, no. */
  conDondeEntrenar?: boolean;
  /**
   * Los mapas del recorrido (entrenos-online, docs/specs/preparar-carrera/MAPA-RECORRIDO.md):
   * los arma la página en el servidor con `leerMapasDelInforme` (la línea y la base del
   * catálogo de esa carrera y edición). Sin ellos, no hay sección del recorrido.
   */
  mapas?: readonly PlanoParaPintar[] | null;
  /**
   * La calculadora con SU peso (VALIDACION-PESO, solo Nexo: `calculadora-de-carga.tsx`),
   * debajo de la tabla general por kilos. La monta la página solo si consta que es
   * adulto; el entrenador nunca la pasa. El peso no sale del navegador.
   */
  calculadora?: ReactNode;
  /**
   * El nombre de su entrenador, que firma el informe en primera persona (C5: su voz).
   * Sale de los datos (`profiles.display_name`, legible); sin él, «tu entrenador» y sin
   * la frase en primera persona. Nunca una constante.
   */
  entrenador?: string | null;
}

export function InformeImpreso({ informe, privacidadHref = "/privacidad#preparar-carrera", acciones, conDondeEntrenar = false, mapas = null, calculadora = null, entrenador = null }: PropsDelInforme) {
  const carrera = informe.entradas.carrera as FotoDeLaCarrera | undefined;
  const plan = informe.cifras?.plan as PlanDelInforme | undefined;
  const filas = informe.secciones;
  const secciones = new Map<ClaveDeSeccion, SeccionDelInforme>((filas ?? []).map((x) => [x.clave, x]));
  const ve = (k: ClaveDeSeccion) => estaVisible(filas, k);
  const texto = (k: ClaveDeSeccion) => (ve(k) ? secciones.get(k)?.texto : undefined);
  const nota = texto("nota")?.trim() || null;
  const conIa = (filas ?? []).some((x) => x.origen === "ia" && ve(x.clave));
  if (!carrera || !plan || !informe.cifras) return null;
  const c = informe.cifras;
  const clima = c.clima;
  const fuentes = carrera.fuentes ?? {};
  const normativa = carrera?.normativa_url ?? null;
  const tramos = (["natacion", "bici", "carrera"] as const).filter((t) => carrera.recorrido?.[t]);
  // Los días del calendario que ya habían pasado al hacer el informe, en gris.
  const hecho = (informe.generado_at ?? informe.created_at).slice(0, 10);
  // El calendario con la recogida del dorsal en su día: la LEE de la logística de la carrera, no la copia (mejora 6).
  const calendario = calendarioConElDorsal(plan.calendario, carrera);
  // pc-reglas-1.4: la carga comida a comida y el desayuno del día D (`seccionDeLaCarga`); una versión de antes, sus filas.
  const seccionCarga = seccionDeLaCarga(plan, carrera.fecha);
  const carga = seccionCarga ? [] : filasDeUnaVersionAnterior(plan);
  // R13: después de meta, solo a adultos y desde que la versión lo trae (`seccionDespuesDeMeta`).
  const despuesDeMeta = seccionDespuesDeMeta(plan);
  // La tabla general por kilos (VALIDACION-PESO §8.4): pesos de ejemplo, solo si consta que es adulto.
  const porKilos = tablaGeneralPorKilos(plan);
  const bandas = bandasDeLaCalculadora(plan);
  const conCarga = porKilos.some((f) => f.dia !== null);
  const conPrevia = porKilos.some((f) => f.previa !== null);
  // La derivación (C12) va una vez: con la tabla por kilos, debajo de la calculadora; si no, con las líneas de la carga.
  const lineasDeLaCarga = seccionCarga ? seccionCarga.lineas.filter((l) => !(porKilos.length > 0 && bandas && l === TEXTOS_DE_LA_CARGA.derivacion)) : [];
  const pasos = plan.pasos ?? [];
  const conHora = pasos.some((p) => p.hora);
  // Una frase que la prosa de «Ritmo y estrategia» ya dice tal cual (la de las reglas) no se repite debajo.
  const prosaDelRitmo = texto("gestion") ?? "";
  const planB = plan.plan_b ? plan.plan_b.claves.map((k) => textoDelPlanB(k, plan.plan_b!)).filter((t) => !prosaDelRitmo.includes(t)) : [];
  const calentamiento = plan.calentamiento ? textoDelCalentamiento(plan.calentamiento) : null;
  // Lo de sus tomas (junto a «Tus hidratos de carrera») es de «Hidratos, bebida y sodio»: si está oculta, tampoco en el material.
  const llevas = ve("nutricion") && hayTomasQuePintar(plan.tomas) ? loQueLleva(plan.tomas).map(textoDeLoQueLleva) : [];
  // El arranque: las tres cifras (el tiempo con su ritmo, los hidratos por hora y la salida; mejora 8).
  const resumen = cifrasDelResumen(informe);
  // «La carrera»: su prosa sale del recorrido y los cortes; la ficha no repite lo que ya dice (rediseño 2-dic).
  const prosaDeLaCarrera = texto("prueba")?.trim() ?? "";
  const cortesEnLaProsa = !!carrera.cortes?.resumen && prosaDeLaCarrera.includes(carrera.cortes.resumen.trim());
  // (4-dic) Cómo se hizo (automático, la IA): una línea, al final (VALIDACION-DATOS §14).
  const autoria = lineaDeLaAutoria({ sinRevisar: informe.sin_revisar === true, conIa, entrenador });
  const filasDelRecorrido = tramos.map((t) => ({ t, linea: tramoEnUnaLinea(carrera.recorrido[t]!, t, prosaDeLaCarrera !== "") })).filter((f) => f.linea || !prosaDeLaCarrera);

  return (
    <article className={s.informe} lang="es">
      <header className={s.cabecera}>
        <div className={s.marca}>
          <NexoLogo size={20} tone="dark" />
          <span>Preparar carrera</span>
        </div>
        {acciones ? <div className={s.acciones}>{acciones}</div> : null}
        <h1 className={s.h1}>{carrera.nombre}</h1>
        <p className={s.sub}>
          {[carrera.distancia_oficial, fmtFecha(carrera.fecha), carrera.ciudad, carrera.hora_salida ? `salida ${carrera.hora_salida}` : null].filter(Boolean).join(" · ")}
        </p>
        <p className={s.version}>
          Versión {informe.version}
          {informe.generado_at ? ` · ${fmtFecha(informe.generado_at.slice(0, 10), true, false)}` : ""}
          {" · "}
          {clima?.origen === "prevision" ? "con la previsión del tiempo" : "con el tiempo típico del mes; se rehace con la previsión a D-7"}
        </p>
      </header>

      {/* Antes de cualquier cifra (TEXTOS §4.2), entero; en pantalla, una tira plegada con lo que no puede faltar a la vista; al imprimir, abierto (rediseño 2-dic).
          (4-dic) Sin avisos de la IA ni de la revisión aquí arriba: van en UNA línea del cierre (`lineaDeLaAutoria`, VALIDACION-DATOS §14). */}
      <AntesDeUsar
        titulo="Antes de usar este plan"
        className={s.descargo}
        claseDelTitulo={s.descargoTitulo}
        claseDeLaAccion={s.descargoAccion}
        siempre={
          <span className={s.descargoSiempre}>
            <span>Pauta orientativa: no es consejo médico.</span>
          </span>
        }
      >
        <ul>
          <li>
            Es una <strong>pauta orientativa general</strong> para la carrera que elegiste, preparada a partir de consensos científicos publicados (citados al final) y de lo que nos dijiste.{" "}
            <strong>No es consejo médico, dietético ni sanitario</strong>, no es un diagnóstico y no sustituye a tu médico ni a un dietista-nutricionista.
          </li>
          <li>
            <strong>Consulta antes con un profesional sanitario</strong> si tienes una enfermedad del corazón, del riñón, diabetes o tensión alta; si estás embarazada; si tomas medicación (en especial diuréticos o antiinflamatorios); si tienes o has tenido un trastorno de la conducta alimentaria; si alguna vez sufriste un golpe de calor o una hiponatremia; o si tienes alergias o intolerancias (revisa los ingredientes de lo que tomes).
          </li>
          <li>
            <strong>No pruebes nada nuevo el día de la carrera.</strong> Ensaya en tus entrenos lo que vayas a comer y beber.
          </li>
          <li>
            Los datos de la carrera (recorrido, avituallamientos, horarios, cortes y reglas) son de fuentes públicas a fecha de {fmtFecha((informe.generado_at ?? informe.created_at).slice(0, 10), true, false)}.{" "}
            <strong>Manda siempre el reglamento oficial</strong> de la organización{normativa ? <>: <a href={normativa}>{normativa}</a></> : ""}. Este informe no está hecho ni avalado por la organización.
          </li>
          <li>Puede contener errores: si algo no te cuadra, no lo sigas y pregunta.</li>
        </ul>
      </AntesDeUsar>

      {nota ? (
        <aside className={s.notaDelEntrenador} aria-label={TITULOS_DE_SECCION.nota}>
          <h2 className={s.notaTitulo}>{TITULOS_DE_SECCION.nota}</h2>
          <p className={s.notaTexto}>{nota}</p>
        </aside>
      ) : null}

      {/* Las secciones, en el ORDEN CANÓNICO (`CLAVES_DE_SECCION`, motor/secciones.ts; mejora 10, 4-dic): la carrera, el tiempo, el recorrido, el ritmo, comer y beber, la semana antes, el día D y después. El mismo de la guía y del A4; `indice-del-plan.test.tsx` lo comprueba. */}
      {/* El arranque (mejora 8, 4-dic): TRES cifras y ninguna más —el tiempo con su ritmo, los hidratos por hora y la salida— y la frase del resumen debajo. El ritmo es de «Tu plan de ritmo»: si está oculta, tampoco aquí (`cifrasDelResumen`). La bebida y el sodio, en «Comer y beber». */}
      <Seccion id="resumen" titulo={TITULOS_DE_SECCION.resumen} texto={texto("resumen")} secciones={filas} prosaDespues>
        {resumen ? (
          <div className={s.heroe} data-bloque="resumen">
            <dl className={s.grandes}>
              {resumen.grandes.map((d) => (
                <div key={d.k} className={s.grande}>
                  <dt>{d.k}</dt>
                  <dd data-k={d.k}>
                    <span className={s.grandeValor}>{d.v}</span>
                    {d.detalle ? <span className={s.grandeDetalle}>{d.detalle}</span> : null}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ) : null}
      </Seccion>

      <Seccion id="prueba" titulo={TITULOS_DE_SECCION.prueba} texto={texto("prueba")} secciones={filas}>
        <dl className={s.ficha}>
          {filasDelRecorrido.map(({ t, linea }) => (
            <Dato key={t} k={NOMBRE_TRAMO[t]} v={linea || "—"} />
          ))}
          {cortesEnLaProsa ? null : carrera.cortes?.resumen ? <Dato k="Cortes" v={carrera.cortes.resumen} /> : <Dato k="Cortes" v="La organización aún no los ha publicado." />}
          <Dato k="Reglamento" v={normativa ? <a href={normativa}>{normativa}</a> : "Consúltalo en la web oficial."} />
          {carrera.normativa_general_url ? <Dato k="Reglas generales" v={<a href={carrera.normativa_general_url}>{carrera.normativa_general_url}</a>} /> : null}
          {carrera.guia_atleta_url ? <Dato k="Guía del atleta" v={<a href={carrera.guia_atleta_url}>{carrera.guia_atleta_url}</a>} /> : null}
        </dl>
        {/* El resumen del reglamento va, frase a frase, en «Lo que puede descalificarte» (Material y normativa). */}
        {carrera.descripcion ? <p className={s.nota}>{carrera.descripcion}</p> : null}
        {/* El texto oficial de cada tramo NO se reproduce: es obra de la organización (propiedad
            intelectual) y suele venir en inglés. Se queda en el catálogo para trazar las cifras;
            al atleta le llegan las cifras y los enlaces de arriba. */}
      </Seccion>

      <Seccion id="tiempo" titulo={TITULOS_DE_SECCION.tiempo} texto={texto("tiempo")} regla={plan.clima.regla} secciones={filas}>
        {clima ? (
          <dl className={s.cifras}>
            <Dato k={clima.origen === "prevision" ? "Previsión" : "Típico del mes"} v={clima.origen === "prevision" && clima.consultado_at ? `consultada ${fmtFecha(clima.consultado_at.slice(0, 10), false)}` : "no es una previsión"} />
            {clima.aire_max_c !== null ? <Dato k="Aire máx." v={`${grados(clima.aire_max_c)} °C`} /> : null}
            {clima.aire_min_c !== null ? <Dato k="Aire mín." v={`${grados(clima.aire_min_c)} °C`} /> : null}
            {clima.agua_c !== null ? <Dato k="Agua" v={`${grados(clima.agua_c)} °C`} /> : null}
            {clima.humedad_pct !== null ? <Dato k="Humedad" v={`${clima.humedad_pct} %`} /> : null}
            {clima.viento_kmh !== null ? <Dato k="Viento" v={`${clima.viento_kmh} km/h`} /> : null}
            {/* El WBGT como «calor para correr» con su escala, sin una cifra en °C que parezca la temperatura (juez 4-dic, I3). */}
            {nivelDeCalor(clima.wbgt_c) ? <Dato k="Calor para correr" v={PALABRA_DEL_CALOR[nivelDeCalor(clima.wbgt_c)!]} /> : null}
          </dl>
        ) : null}
        {clima && nivelDeCalor(clima.wbgt_c) ? <p className={s.fuente}>{EXPLICACION_DEL_CALOR}</p> : null}
        {clima?.origen === "prevision" && plan.ritmo_por_tramos?.viento === "prevision" ? <p className={s.nota}>{VIENTO_EN_TU_PLAN}</p> : null}
        {clima?.origen === "prevision" ? <p className={s.fuente}>{ATRIBUCION_OPEN_METEO}</p> : null}
        <DatosDeLaLuz luz={c.luz} />
      </Seccion>

      {mapas && mapas.length > 0 ? (
        <Seccion id="recorrido" titulo={TITULOS_DE_SECCION.recorrido} texto={texto("recorrido")} secciones={filas}>
          <div className={s.mapas}>
            {mapas.map((m) => (
              <MapaDeLaCarrera key={m.clave} plano={m} titulo={tituloDelPlano(m)} />
            ))}
          </div>
        </Seccion>
      ) : null}

      <Seccion id="gestion" titulo={TITULOS_DE_SECCION.gestion} texto={texto("gestion")} regla={plan.ritmo.regla} secciones={filas}>
        {plan.ritmo_por_tramos?.aplica ? (
          // EL plan de ritmo (pc-reglas-1.3): la meta repartida por el desnivel y el viento a su paso, la misma gráfica que el A4.
          <div className={s.entera} data-regla="RD" data-bloque="plan-de-ritmo">
            <GraficaDelRitmo plan={plan.ritmo_por_tramos} pasos={pasos} puestos={puestosParaLaGrafica(c.avituallamientos)} tomas={tomasParaLaGrafica(plan.tomas)} />
          </div>
        ) : plan.ritmo.aplica && plan.ritmo.tiempo_s ? (
          // Una versión de antes de pc-reglas-1.3 (sin plan de ritmo): las dos mitades a ritmo parejo.
          <table className={s.tabla}>
            <thead>
              <tr>
                <th scope="col">Tramo</th>
                <th scope="col">km</th>
                <th scope="col">Ritmo</th>
              </tr>
            </thead>
            <tbody>
              {plan.ritmo.tramos.map((t) => (
                <tr key={t.tramo}>
                  <td>{t.tramo === "primera_mitad" ? "Primera mitad (no más rápido)" : "Segunda mitad"}</td>
                  <td className={s.num}>
                    {t.desde_km.toLocaleString("es-ES")}–{t.hasta_km.toLocaleString("es-ES")}
                  </td>
                  <td className={s.num}>{fmtRangoDeRitmo(t.s_km)}</td>
                </tr>
              ))}
              <tr className={s.destacada}>
                <td>Tiempo final</td>
                <td />
                <td className={s.num}>
                  {fmtTiempoFinal(plan.ritmo.tiempo_s)}
                </td>
              </tr>
            </tbody>
          </table>
        ) : null}
        {pasos.length > 0 ? (
          <table className={`${s.tabla} ${s.entera}`} data-regla="R8" data-bloque="pasos">
            <caption>Tus pasos</caption>
            <thead>
              <tr>
                <th scope="col">Paso</th>
                <th scope="col">
                  Tiempo
                </th>
                {conHora ? (
                  <th scope="col">
                    Hora
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {pasos.map((p) => (
                <tr key={p.km} className={p.tipo === "km" ? undefined : s.destacada}>
                  <td>{etiquetaDelPaso(p)}</td>
                  <td className={s.num}>{fmtTiempoDelPaso(p)}</td>
                  {conHora ? <td className={s.num}>{fmtHoraDelPaso(p) ?? "—"}</td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        {planB.length > 0 ? (
          <div className={s.planB} data-regla="R8" data-bloque="plan-b">
            <h3 className={s.h3}>Plan B</h3>
            <ul>
              {planB.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {calentamiento && !prosaDelRitmo.includes(calentamiento) ? (
          <p className={s.nota} data-regla="CA">
            {calentamiento}
          </p>
        ) : null}
        {plan.ritmo.ajuste_calor ? (
          <p className={s.nota} data-regla="R7">
            {plan.ritmo.origen === "objetivo" && plan.ritmo.objetivo_s != null
              ? `Con el calor previsto (${ROTULO_DEL_CALOR}: ${nivelDeCalor(plan.ritmo.ajuste_calor.wbgt_c) ?? "moderado"}) lo esperable es ir un ${fmtRango(plan.ritmo.ajuste_calor.pct, "%", 1)} más lento que tu objetivo; en populares puede ser más. Si aprieta, el plan B.`
              : `Tu meta ya va un ${fmtRango(plan.ritmo.ajuste_calor.pct, "%", 1)} más lenta por el calor previsto (${ROTULO_DEL_CALOR}: ${nivelDeCalor(plan.ritmo.ajuste_calor.wbgt_c) ?? "moderado"}); en populares puede ser más.`}
          </p>
        ) : null}
        {plan.bici.aplica ? (
          <dl className={s.ficha} data-regla={plan.bici.regla}>
            <Dato k="Bici" v={plan.bici.pct_ftp ? `${fmtRango(plan.bici.pct_ftp, "% de tu FTP")} (potencia normalizada; IV ≤ ${plan.bici.iv_max})` : "Acuérdalo con tu entrenador."} />
            <Dato k="Primer km a pie" v={`un ${plan.bici.primer_km_mas_lento_pct} % más lento de lo que pretendes correr`} />
            {plan.hidratos.por_tramo ? (
              <Dato k="Hidratos" v={`bici ${fmtRango(plan.hidratos.por_tramo.bici!, G_DE_HIDRATOS_POR_HORA)} · a pie ${fmtRango(plan.hidratos.por_tramo.carrera!, G_DE_HIDRATOS_POR_HORA)}`} />
            ) : null}
          </dl>
        ) : null}
      </Seccion>

      <Seccion id="avituallamientos" titulo={TITULOS_DE_SECCION.avituallamientos} texto={texto("avituallamientos")} regla={plan.avituallamientos.regla} secciones={filas}>
        {plan.avituallamientos.tramos
          .filter((t) => t.puestos.length > 0)
          .map((t) => (
            <table key={t.tramo} className={s.tabla}>
              <caption>{t.tramo === "bici" ? "Bici" : "Carrera a pie"}</caption>
              <thead>
                <tr>
                  <th scope="col">km</th>
                  <th scope="col">Dan</th>
                  <th scope="col">Desde el anterior</th>
                  <th scope="col">Hidratos en el hueco</th>
                </tr>
              </thead>
              <tbody>
                {t.puestos.map((p) => (
                  <tr key={p.km} className={t.hueco_mas_largo && p.km === t.hueco_mas_largo.hasta_km ? s.destacada : undefined}>
                    <td className={s.num}>{p.km.toLocaleString("es-ES")}</td>
                    <td>{p.da.join(", ") || "—"}</td>
                    <td className={s.num}>{p.hueco_min ? fmtRango(p.hueco_min, "min") : "—"}</td>
                    <td className={s.num}>{p.hueco_g ? fmtRango(p.hueco_g, "g") : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        {plan.avituallamientos.productos ? (
          <dl className={s.ficha}>
            {Object.entries(plan.avituallamientos.productos)
              .filter(([k, v]) => v && k !== "nota")
              .map(([k, v]) => (
                <Dato key={k} k={k === "isotonica" ? "Isotónica" : k[0]!.toUpperCase() + k.slice(1)} v={`${v} (según la organización)`} />
              ))}
          </dl>
        ) : null}
      </Seccion>

      <Seccion id="nutricion" titulo={TITULOS_DE_SECCION.nutricion} texto={texto("nutricion")} regla={plan.hidratos.regla} secciones={filas}>
        {/* La bebida y el sodio, como qué hacer (bajaron del resumen, mejora 8), junto al recuadro de la bebida (TEXTOS §4.3). */}
        <dl className={s.cifras} data-bloque="bebida-y-sodio">
          {bebidaYSodio(c).map((d) => (
            <Dato key={d.k} k={d.k} v={d.v} />
          ))}
        </dl>
        <aside className={s.recuadro} aria-label="Sobre la bebida">
          {c.hidratacion.motivo === "menos_de_60_min" ? (
            <p>En una prueba de esta duración no hace falta un plan de bebida: bebe si tienes sed.</p>
          ) : (
            <ul>
              <li>Las cifras son <strong>bandas</strong>, no una cantidad exacta para ti: la gente suda muy distinto.</li>
              <li><strong>Bebe según la sed</strong> dentro de esa banda. <strong>No bebas por beber</strong> ni intentes reponer todo lo que sudas: beber de más no te protege del calor y puede ser peligroso (hiponatremia).</li>
              <li><strong>Si ganas peso durante la carrera, estás bebiendo de más.</strong></li>
              <li>Dolor de cabeza fuerte, náuseas o vómitos, confusión o hinchazón de manos: <strong>para y pide ayuda a la asistencia médica de la carrera.</strong></li>
              <li>Con calor, sigue las indicaciones y banderas de la organización.</li>
            </ul>
          )}
        </aside>
        <BloqueTomas
          tomas={plan.tomas}
          entorno={informe.entradas.entorno}
          fecha={carrera.fecha}
          triatlon={plan.triatlon}
          secciones={filas}
        />
        {/* LA CARGA COMIDA A COMIDA (pc-reglas-1.4; decisiones §7): la pinta el código, nunca la IA (C6). */}
        {seccionCarga ? (
          <div className={s.carga} id="carga-comida-a-comida" data-regla={plan.carga.regla} data-bloque="carga">
            <h3 className={s.h3}>{seccionCarga.titulo}</h3>
            {seccionCarga.decision.map((t) => (
              <p key={t} className={s.nota}>
                {t}
              </p>
            ))}
            {seccionCarga.filas.length > 0 ? (
              <table className={`${s.tabla} ${s.tablaFija} ${s.tablaCarga}`}>
                <thead>
                  <tr>
                    <th scope="col" className={s.colDia}>
                      Día
                    </th>
                    <th scope="col" className={s.colHora}>
                      Hora
                    </th>
                    <th scope="col" className={s.colComida}>
                      Comida
                    </th>
                    <th scope="col" className={s.colG}>
                      Hidratos
                    </th>
                    <th scope="col">{TEXTOS_DE_LA_CARGA.columna_ejemplos}</th>
                  </tr>
                </thead>
                <tbody>
                  {seccionCarga.filas.map((f) => (
                    <tr key={`${f.dia}-${f.comida}`}>
                      <td>{f.dia}</td>
                      <td className={s.num}>{f.hora}</td>
                      <td>{f.comida}</td>
                      <td className={s.num}>{f.g}</td>
                      <td className={s.ejemplos}>
                        {f.ejemplos.map((ej, i) => (
                          <IdeaDeHidratos key={ej} idea={ej} primera={i === 0} />
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
            {seccionCarga.generales.length > 0 ? (
              <table className={`${s.tabla} ${s.tablaFija} ${s.entera}`}>
                <tbody>
                  {seccionCarga.generales.map((f) => (
                    <tr key={f.que}>
                      <th scope="row" className={s.colCarga}>
                        {f.que}
                      </th>
                      <td>{f.valor}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
            {seccionCarga.desayuno.length > 0 ? (
              <ul>
                {seccionCarga.desayuno.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            ) : null}
            {lineasDeLaCarga.length > 0 ? (
              <ul>
                {lineasDeLaCarga.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            ) : null}
            {seccionCarga.atribucion ? <p className={s.fuente}>{seccionCarga.atribucion}</p> : null}
          </div>
        ) : null}
        {/* Una versión de antes de pc-reglas-1.4: sus gramos por comida y sus raciones sueltas. */}
        {carga.length > 0 ? (
          <table className={`${s.tabla} ${s.tablaFija} ${s.entera}`} data-regla={plan.carga.regla} data-bloque="carga">
            <caption>Carga y comida previa</caption>
            <tbody>
              {carga.map((f) => (
                <tr key={f.que}>
                  <th scope="row" className={s.colCarga}>
                    {f.que}
                  </th>
                  <td>{f.valor}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        {porKilos.length > 0 && bandas ? (
          <>
            <table className={`${s.tabla} ${s.tablaFija} ${s.entera}`} data-regla={plan.carga.regla} data-bloque="por-kilos">
              <caption>Según tu peso</caption>
              <thead>
                <tr>
                  <th scope="col">Si pesas</th>
                  {conCarga ? <th scope="col">Carga, al día</th> : null}
                  {conPrevia ? <th scope="col">{plan.comida_previa.nombre && plan.comida_previa.nombre !== "desayuno" ? "Comida previa" : "Desayuno del día D"}</th> : null}
                </tr>
              </thead>
              <tbody>
                {porKilos.map((f) => (
                  <tr key={f.peso_kg}>
                    <td className={s.num}>{f.peso_kg} kg</td>
                    {conCarga ? <td className={s.num}>{f.dia}</td> : null}
                    {conPrevia ? <td className={s.num}>{f.previa}</td> : null}
                  </tr>
                ))}
              </tbody>
            </table>
            {/* La calculadora de Nexo, entre la tabla y la regla: la regla y la derivación quedan debajo de su cifra (VALIDACION-PESO §4.6). */}
            {calculadora}
            <p className={s.fuente}>
              {textoDeLaReglaPorKilo(bandas)} {TEXTOS_DE_LA_CALCULADORA.derivacion}
            </p>
          </>
        ) : null}
        {!seccionCarga && !plan.carga.aplica ? <p className={s.nota}>Sin carga de hidratos: en una prueba de esta duración basta tu comida normal, rica en hidratos.</p> : null}
        {carga.length === 0 && !seccionCarga && plan.comida_previa.tabla.length > 0 ? (
        <div className={s.dosColumnas}>
          <table className={s.tabla}>
            <caption>Comida previa · {fmtRango(plan.comida_previa.gkg, G_POR_KILO)} · {plan.comida_previa.desde && plan.comida_previa.hasta ? fmtEntre(plan.comida_previa.desde, plan.comida_previa.hasta) : `${fmtRango(plan.comida_previa.horas, "h")} antes`}</caption>
            <thead>
              <tr>
                <th scope="col">Si pesas</th>
                <th scope="col">Hidratos</th>
              </tr>
            </thead>
            <tbody>
              {plan.comida_previa.tabla.map((f) => (
                <tr key={f.peso_kg}>
                  <td className={s.num}>{f.peso_kg} kg</td>
                  <td className={s.num}>{fmtRango({ min: f.g_min, max: f.g_max }, "g")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {plan.carga.aplica ? (
            <table className={s.tabla} data-regla={plan.carga.regla}>
              <caption>Carga · {fmtRango(plan.carga.gkg_dia, G_POR_KILO_Y_DIA)} · {fmtRango(plan.carga.horas, "h")} antes</caption>
              <thead>
                <tr>
                  <th scope="col">Si pesas</th>
                  <th scope="col">Hidratos al día</th>
                </tr>
              </thead>
              <tbody>
                {plan.carga.tabla.map((f) => (
                  <tr key={f.peso_kg}>
                    <td className={s.num}>{f.peso_kg} kg</td>
                    <td className={s.num}>{fmtRango({ min: f.g_min, max: f.g_max }, "g")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </div>
        ) : null}
        {/* La de antes de la salida es lo que deja el tope de toda la carrera tras las tomas (P3 + P4,
            `antes_mg_max`); una fila de antes del 29-nov no lo trae: entonces, el tope. Con 0, nada. */}
        {plan.cafeina.aplica && (plan.cafeina.antes_mg_max ?? plan.cafeina.mg_max_toma) > 0 ? (
          <p className={s.nota} data-regla={plan.cafeina.regla}>
            <strong>Cafeína (opcional):</strong> hasta {plan.cafeina.antes_mg_max ?? plan.cafeina.mg_max_toma} mg unos {plan.cafeina.minutos_antes} min antes de la salida, solo si ya la probaste en entrenos
            {plan.cafeina.solo_si_adulto ? " y eres mayor de edad" : ""}. Nunca en embarazo o lactancia, ni con una afección cardiaca o de ansiedad.
          </p>
        ) : null}
        {/* Los avisos de la cafeína (VALIDACION-SALUD-CONSUMO §2.3, frases de `pintar-tomas.ts`): el café del desayuno cuenta, con calor lo confirma el entrenador, de tarde quita el sueño. */}
        {avisosDeLaCafeina({
          aplica: plan.cafeina.aplica,
          tope_mg: plan.cafeina.mg_max_toma,
          calor: c.hidratacion.banda === "alta",
          hora_salida: plan.salida?.hora ?? carrera.hora_salida,
          tomas_mg: plan.tomas?.cafeina.total_mg ?? 0,
        }).map((a) => (
          <p key={a} className={s.nota} data-regla={plan.cafeina.regla} data-aviso="cafeina">
            {a}
          </p>
        ))}
      </Seccion>

      <Seccion id="dias_previos" titulo={TITULOS_DE_SECCION.dias_previos} texto={texto("dias_previos")} regla={plan.afinamiento.regla} secciones={filas}>
        {calendario.length > 0 ? (
          <table className={s.tabla}>
            <thead>
              <tr>
                <th scope="col">Día</th>
                <th scope="col">Fecha</th>
                <th scope="col">Qué</th>
              </tr>
            </thead>
            <tbody>
              {calendario.map((d) => (
                <tr key={d.dia} className={d.dia === 0 ? s.destacada : d.fecha < hecho ? s.pasado : undefined}>
                  <td className={s.num}>{fmtDia(d.dia)}</td>
                  <td>{fmtFecha(d.fecha, false)}</td>
                  <td>
                    {d.dorsal ? (
                      <span className={s.evento} data-bloque="dorsal">
                        {textoDeLaRecogida(d.dorsal)}
                        <EnlaceAlMapa enlace={d.dorsal.mapa} nombre={d.dorsal.lugar} />
                      </span>
                    ) : null}
                    {d.eventos.map((e) => (
                      <span key={e.clave} className={s.evento} data-regla={e.regla}>
                        {textoDelEvento(e.clave, plan, carrera)}
                        {/* De «560 g al día» a los platos: la tabla comida a comida, con sus equivalencias (mejora 5). */}
                        {e.clave === "carga_empieza" && seccionCarga && seccionCarga.filas.length > 0 ? (
                          <>
                            {" "}
                            <a href="#carga-comida-a-comida">Comida a comida</a>
                          </>
                        ) : null}
                      </span>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </Seccion>

      <BloqueLogistica carrera={carrera} entorno={informe.entradas.entorno} secciones={filas} texto={texto("logistica")} />

      <BloqueMaterial material={c.material} carrera={carrera} secciones={filas} llevas={llevas} id={informe.id} />

      <BloqueDiaD diaD={c.dia_d} calentamiento={calentamiento} manana={mananaDelInforme(informe)} secciones={filas} texto={texto("dia_d")} />

      {/* DESPUÉS DE META (R13; TEXTOS §4.6): la pinta el código, nunca la IA (C6). */}
      {despuesDeMeta ? (
        <Seccion id="despues_de_meta" titulo={despuesDeMeta.titulo} regla={plan.despues_de_meta?.regla} secciones={filas}>
          {despuesDeMeta.lineas.map((t) => (
            <p key={t} className={s.nota}>
              {t}
            </p>
          ))}
        </Seccion>
      ) : null}

      <BloqueEntorno entorno={informe.entradas.entorno} fecha={carrera.fecha} triatlon={plan.triatlon} conDondeEntrenar={conDondeEntrenar} secciones={filas} texto={texto("entorno")} />

      <footer className={s.cierre}>
        <p>
          <strong>{plan.sanitario.texto.replace(/^Esto/, "Si has perdido la regla, tienes fracturas por estrés o pierdes peso sin buscarlo, esto")}</strong>
        </p>
        <p className={s.fuente}>
          Referencias: {referenciasDeLasReglas().join(" · ")}. Fuentes de la carrera: {[...new Set(Object.values(fuentes))].slice(0, 6).join(" · ") || "web oficial"}.
        </p>
        {/* (52) Sin revisar: nunca la firma en primera persona del entrenador. En su sitio, UNA línea discreta que dice cómo se hizo (4-dic). */}
        {informe.sin_revisar ? null : entrenador ? (
          <p className={s.firma} data-firma>
            Lo he revisado y aprobado yo. Si algo no te cuadra, escríbeme antes de la carrera. <strong>{entrenador}</strong>
          </p>
        ) : null}
        {autoria ? (
          <p className={s.autoria} data-autoria={informe.sin_revisar ? "sin-revisar" : "ia"}>
            {autoria}
          </p>
        ) : null}
        <p className={s.fuente}>
          Preparado para ti por {entrenador ?? "tu entrenador"} con Nexo. Privacidad: <a href={privacidadHref}>{privacidadHref.replace(/^https?:\/\//, "")}</a>.
        </p>
        <p className={s.pie}>
          Pauta orientativa general, basada en consensos científicos publicados. No es consejo médico, dietético ni sanitario y no sustituye a tu médico ni a un dietista-nutricionista.
        </p>
      </footer>
    </article>
  );
}
