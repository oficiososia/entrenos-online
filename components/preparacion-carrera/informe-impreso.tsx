// ESPEJO de entrenos-atleta/components/preparacion-carrera/informe-impreso.tsx — idéntico. Nace en Nexo; aquí lo pinta la pestaña «Nexo» de la revisión. Lo vigila `npm run espejo:check` del atleta (COPIAS_EN_EL_ENTRENADOR): un arreglo en un lado se lleva al otro en el mismo paso.
import type { ReactNode } from "react";

import { NexoLogo } from "@/components/brand/nexo-logo";
import { ATRIBUCION_OPEN_METEO } from "@/lib/meteo/open-meteo";
import { textoDelCalentamiento } from "@/lib/preparacion-carrera/calentamiento";
import { etiquetaDelPaso, fmtHoraDelPaso, fmtTiempoDelPaso, textoDelPlanB } from "@/lib/preparacion-carrera/estrategia-de-ritmo";
import {
  bandasDeLaCalculadora,
  filasDeLaCargaYLaComidaPrevia,
  fmtDia,
  fmtDuracion,
  fmtFecha,
  fmtRango,
  fmtRangoDeRitmo,
  fmtReloj,
  referenciasDeLasReglas,
  tablaGeneralPorKilos,
  TEXTOS_DE_LA_CALCULADORA,
  textoDeLaReglaPorKilo,
  textoDelEvento,
  TITULOS_DE_SECCION,
} from "@/lib/preparacion-carrera/informe";
import type { ClaveDeSeccion, FotoDeLaCarrera, InformeDeCarrera, SeccionDelInforme, Tramo, TramoDelRecorrido } from "@/lib/preparacion-carrera/modelo";
import { tituloDelPlano, type PlanoParaPintar } from "@/lib/preparacion-carrera/mapa/plano";
import { estaVisible } from "@/lib/preparacion-carrera/motor/secciones";
import { avisosDeLaCafeina, hayTomasQuePintar, loQueLleva, textoDeLoQueLleva } from "@/lib/preparacion-carrera/pintar-tomas";
import type { PlanDelInforme } from "@/lib/preparacion-carrera/plan";
import { fmtEntre } from "@/lib/preparacion-carrera/rango";

import { AntesDeUsar } from "./antes-de-usar";
import { BloqueDiaD, BloqueEntorno, BloqueLogistica, BloqueMaterial, BloqueTomas, Dato, DatosDeLaLuz, Seccion } from "./informe-impreso-bloques";
import { MapaDeLaCarrera } from "./mapa-de-la-carrera";
import { PerfilPorTramos } from "./perfil-por-tramos";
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
const BANDA: Record<string, string> = { baja: "Baja", moderada: "Moderada", alta: "Alta" };

const grados = (x: number) => x.toLocaleString("es-ES", { maximumFractionDigits: 1 });

const km = (m: number | null | undefined) => (m ? `${(m / 1000).toLocaleString("es-ES", { maximumFractionDigits: 1 })} km` : null);

/** El perfil viene de la web oficial, a menudo en inglés (Flat · Rolling · Hilly). */
const PERFIL_EN: Record<string, string> = { flat: "llano", rolling: "ondulado", hilly: "con desnivel" };
const perfilEnEspanol = (p: string) => PERFIL_EN[p.trim().toLowerCase()] ?? p;

/** «two-loop», «single lap», «5 loop»… → «2 vueltas»; lo que ya está en español pasa tal cual. */
const NUMERO_EN: Record<string, string> = { one: "1", single: "1", two: "2", three: "3", four: "4" };
function circuitoEnEspanol(c: string): string {
  const m = c.trim().toLowerCase().match(/^(one|single|two|three|four|\d+(?:[.,]\d+)?)\s*-?\s*(?:loops?|laps?)$/);
  if (!m) return c;
  const n = NUMERO_EN[m[1]] ?? m[1];
  return n === "1" ? "una vuelta" : `${n} vueltas`;
}

function tramoEnUnaLinea(t: TramoDelRecorrido, tramo: Tramo): string {
  const partes = [
    km(t.distancia_m),
    t.desnivel_positivo_m ? `+${t.desnivel_positivo_m} m` : null,
    t.perfil ? perfilEnEspanol(t.perfil) : null,
    t.vueltas ? `${t.vueltas} vueltas`.replace(/vueltas vueltas|laps vueltas/i, "vueltas") : null,
    t.circuito && !t.vueltas ? circuitoEnEspanol(t.circuito) : null,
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
  // pc-reglas-1.2: la carga y la comida previa sin peso; los pasos, el plan B y el calentamiento.
  const carga = filasDeLaCargaYLaComidaPrevia(plan);
  // La tabla general por kilos (VALIDACION-PESO §8.4): pesos de ejemplo, solo si consta que es adulto.
  const porKilos = tablaGeneralPorKilos(plan);
  const bandas = bandasDeLaCalculadora(plan);
  const conCarga = porKilos.some((f) => f.dia !== null);
  const pasos = plan.pasos ?? [];
  const conHora = pasos.some((p) => p.hora);
  // Una frase que la prosa de «Ritmo y estrategia» ya dice tal cual (la de las reglas) no se repite debajo.
  const prosaDelRitmo = texto("gestion") ?? "";
  const planB = plan.plan_b ? plan.plan_b.claves.map((k) => textoDelPlanB(k, plan.plan_b!)).filter((t) => !prosaDelRitmo.includes(t)) : [];
  const calentamiento = plan.calentamiento ? textoDelCalentamiento(plan.calentamiento) : null;
  // Lo de sus tomas (junto a «Tus hidratos de carrera») es de «Hidratos, bebida y sodio»: si está oculta, tampoco en el material.
  const llevas = ve("nutricion") && hayTomasQuePintar(plan.tomas) ? loQueLleva(plan.tomas).map(textoDeLoQueLleva) : [];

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

      {/* Antes de cualquier cifra (TEXTOS §4.2), entero; en pantalla se pliega tras la primera lectura y al imprimir va abierto (juicio 29-nov #14). */}
      <AntesDeUsar informeId={informe.id} titulo="Antes de usar este informe" className={s.descargo} claseDelTitulo={s.descargoTitulo}>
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
          <li>
            {conIa ? "Parte del texto lo ha redactado una inteligencia artificial" : "El texto sale de reglas fijas"} a partir de cifras calculadas con reglas. Puede contener errores: si algo no te cuadra, no lo sigas y pregunta.
          </li>
        </ul>
      </AntesDeUsar>

      {nota ? (
        <aside className={s.notaDelEntrenador} aria-label={TITULOS_DE_SECCION.nota}>
          <h2 className={s.notaTitulo}>{TITULOS_DE_SECCION.nota}</h2>
          <p className={s.notaTexto}>{nota}</p>
        </aside>
      ) : null}

      <Seccion id="resumen" titulo={TITULOS_DE_SECCION.resumen} texto={texto("resumen")} secciones={filas}>
        <dl className={s.cifras}>
          {plan.duracion.min ? <Dato k={plan.duracion.origen === "tipica" ? "Duración (genérica)" : "Duración prevista"} v={fmtDuracion(plan.duracion.min * 60)} /> : null}
          <Dato
            k="Hidratos en carrera"
            v={plan.hidratos.g_h ? fmtRango(plan.hidratos.por_tramo?.bici ?? plan.hidratos.g_h, "g/h") : plan.hidratos.tipo === "poco" ? "Poco o enjuague" : "No hace falta"}
          />
          <Dato k="Bebida" v={c.hidratacion.banda ? BANDA[c.hidratacion.banda] : c.hidratacion.motivo === "menos_de_60_min" ? "Según la sed" : "Con la previsión"} />
          <Dato k="Sodio" v={c.sodio.banda ? (c.sodio.banda === "baja" ? "Al gusto" : BANDA[c.sodio.banda]) : "—"} />
          {/* El ritmo y la bici son de «Ritmo y estrategia»: si está oculta, tampoco aquí. */}
          {!ve("gestion") ? null : plan.ritmo.tramos[0] ? (
            <Dato k="Ritmo" v={fmtRangoDeRitmo(plan.ritmo.tramos[0].s_km)} />
          ) : plan.bici.aplica ? (
            <Dato k="Bici" v={plan.bici.pct_ftp ? fmtRango(plan.bici.pct_ftp, "% FTP") : "Con tu entrenador"} />
          ) : null}
        </dl>
      </Seccion>

      <Seccion id="prueba" titulo={TITULOS_DE_SECCION.prueba} texto={texto("prueba")} secciones={filas}>
        <dl className={s.ficha}>
          {tramos.map((t) => (
            <Dato key={t} k={NOMBRE_TRAMO[t]} v={tramoEnUnaLinea(carrera.recorrido[t]!, t) || "—"} />
          ))}
          {carrera.cortes?.resumen ? <Dato k="Cortes" v={carrera.cortes.resumen} /> : <Dato k="Cortes" v="La organización aún no los ha publicado." />}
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

      {mapas && mapas.length > 0 ? (
        <Seccion id="recorrido" titulo={TITULOS_DE_SECCION.recorrido} texto={texto("recorrido")} secciones={filas}>
          <div className={s.mapas}>
            {mapas.flatMap((m) => [
              <MapaDeLaCarrera key={m.clave} plano={m} titulo={tituloDelPlano(m)} />,
              // El perfil con sus tramos de ritmo, bajo el mapa de la carrera a pie (RITMO-POR-DESNIVEL.md §5).
              m.perfil_por_tramos ? <PerfilPorTramos key={`${m.clave}-ritmo`} {...m.perfil_por_tramos} /> : null,
            ])}
          </div>
        </Seccion>
      ) : null}

      <BloqueLogistica carrera={carrera} entorno={informe.entradas.entorno} secciones={filas} texto={texto("logistica")} />

      <BloqueDiaD diaD={c.dia_d} calentamiento={calentamiento} secciones={filas} texto={texto("dia_d")} />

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
        {/* Sin peso (pc-reglas-1.2): los gramos por comida y las raciones de ejemplo. Una versión de antes, su tabla por peso. */}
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
                  {conCarga ? (
                    <>
                      <th scope="col">Carga, al día</th>
                      <th scope="col">Carga, cada comida</th>
                    </>
                  ) : null}
                  <th scope="col">Comida previa</th>
                </tr>
              </thead>
              <tbody>
                {porKilos.map((f) => (
                  <tr key={f.peso_kg}>
                    <td className={s.num}>{f.peso_kg} kg</td>
                    {conCarga ? (
                      <>
                        <td className={s.num}>{f.dia}</td>
                        <td className={s.num}>{f.comida}</td>
                      </>
                    ) : null}
                    <td className={s.num}>{f.previa}</td>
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
        {!plan.carga.aplica ? <p className={s.nota}>Sin carga de hidratos: en una prueba de esta duración basta tu comida normal, rica en hidratos.</p> : null}
        {carga.length === 0 && plan.comida_previa.tabla.length > 0 ? (
        <div className={s.dosColumnas}>
          <table className={s.tabla}>
            <caption>Comida previa · {fmtRango(plan.comida_previa.gkg, "g/kg")} · {plan.comida_previa.desde && plan.comida_previa.hasta ? fmtEntre(plan.comida_previa.desde, plan.comida_previa.hasta) : `${fmtRango(plan.comida_previa.horas, "h")} antes`}</caption>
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
              <caption>Carga · {fmtRango(plan.carga.gkg_dia, "g/kg y día")} · {fmtRango(plan.carga.horas, "h")} antes</caption>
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
        {plan.calendario.length > 0 ? (
          <table className={s.tabla}>
            <thead>
              <tr>
                <th scope="col">Día</th>
                <th scope="col">Fecha</th>
                <th scope="col">Qué</th>
              </tr>
            </thead>
            <tbody>
              {plan.calendario.map((d) => (
                <tr key={d.dia} className={d.dia === 0 ? s.destacada : d.fecha < hecho ? s.pasado : undefined}>
                  <td className={s.num}>{fmtDia(d.dia)}</td>
                  <td>{fmtFecha(d.fecha, false)}</td>
                  <td>
                    {d.eventos.map((e) => (
                      <span key={e.clave} className={s.evento} data-regla={e.regla}>
                        {textoDelEvento(e.clave, plan, carrera)}
                      </span>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </Seccion>

      <Seccion id="gestion" titulo={TITULOS_DE_SECCION.gestion} texto={texto("gestion")} regla={plan.ritmo.regla} secciones={filas}>
        {plan.ritmo.aplica && plan.ritmo.tiempo_s ? (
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
                  {fmtEntre(fmtReloj(plan.ritmo.tiempo_s.rapido), fmtReloj(plan.ritmo.tiempo_s.lento))}
                  {plan.ritmo.incertidumbre_min ? ` (±${plan.ritmo.incertidumbre_min} min)` : ""}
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
            El rango ya va un {fmtRango(plan.ritmo.ajuste_calor.pct, "%", 1)} más lento por el calor previsto (WBGT {grados(plan.ritmo.ajuste_calor.wbgt_c)} °C); en populares puede ser más.
          </p>
        ) : null}
        {plan.bici.aplica ? (
          <dl className={s.ficha} data-regla={plan.bici.regla}>
            <Dato k="Bici" v={plan.bici.pct_ftp ? `${fmtRango(plan.bici.pct_ftp, "% de tu FTP")} (potencia normalizada; IV ≤ ${plan.bici.iv_max})` : "Acuérdalo con tu entrenador."} />
            <Dato k="Primer km a pie" v={`un ${plan.bici.primer_km_mas_lento_pct} % más lento de lo que pretendes correr`} />
            {plan.hidratos.por_tramo ? (
              <Dato k="Hidratos" v={`bici ${fmtRango(plan.hidratos.por_tramo.bici!, "g/h")} · a pie ${fmtRango(plan.hidratos.por_tramo.carrera!, "g/h")}`} />
            ) : null}
          </dl>
        ) : null}
      </Seccion>

      <BloqueMaterial material={c.material} carrera={carrera} secciones={filas} llevas={llevas} />

      <Seccion id="tiempo" titulo={TITULOS_DE_SECCION.tiempo} texto={texto("tiempo")} regla={plan.clima.regla} secciones={filas}>
        {clima ? (
          <dl className={s.cifras}>
            <Dato k={clima.origen === "prevision" ? "Previsión" : "Típico del mes"} v={clima.origen === "prevision" && clima.consultado_at ? `consultada ${fmtFecha(clima.consultado_at.slice(0, 10), false)}` : "no es una previsión"} />
            {clima.aire_max_c !== null ? <Dato k="Aire máx." v={`${grados(clima.aire_max_c)} °C`} /> : null}
            {clima.aire_min_c !== null ? <Dato k="Aire mín." v={`${grados(clima.aire_min_c)} °C`} /> : null}
            {clima.agua_c !== null ? <Dato k="Agua" v={`${grados(clima.agua_c)} °C`} /> : null}
            {clima.humedad_pct !== null ? <Dato k="Humedad" v={`${clima.humedad_pct} %`} /> : null}
            {clima.viento_kmh !== null ? <Dato k="Viento" v={`${clima.viento_kmh} km/h`} /> : null}
            {clima.wbgt_c !== null ? <Dato k="WBGT" v={`${clima.wbgt_c.toLocaleString("es-ES", { maximumFractionDigits: 1 })} °C (±2)`} /> : null}
          </dl>
        ) : null}
        {clima?.origen === "prevision" ? <p className={s.fuente}>{ATRIBUCION_OPEN_METEO}</p> : null}
        <DatosDeLaLuz luz={c.luz} />
      </Seccion>

      <BloqueEntorno entorno={informe.entradas.entorno} fecha={carrera.fecha} triatlon={plan.triatlon} conDondeEntrenar={conDondeEntrenar} secciones={filas} texto={texto("entorno")} />

      <footer className={s.cierre}>
        <p>
          <strong>{plan.sanitario.texto.replace(/^Esto/, "Si has perdido la regla, tienes fracturas por estrés o pierdes peso sin buscarlo, esto")}</strong>
        </p>
        <p className={s.fuente}>
          Referencias: {referenciasDeLasReglas().join(" · ")}. Fuentes de la carrera: {[...new Set(Object.values(fuentes))].slice(0, 6).join(" · ") || "web oficial"}.
        </p>
        {entrenador ? (
          <p className={s.firma} data-firma>
            Lo he revisado y aprobado yo. Si algo no te cuadra, escríbeme antes de la carrera. <strong>{entrenador}</strong>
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
