"use client";

/**
 * PASO 3 · PASADA EN SECO — qué traería cada atleta, con cifras, y el botón de
 * importar detrás de la casilla de consentimiento.
 *
 * ## Qué dice y qué no
 *
 * Al pulsar el botón se crean los atletas nuevos, se GUARDAN las sesiones
 * hechas de los ficheros como actividades (la tercera fuente) y los días
 * planificados van al corpus con sus temporadas: «N días planificados → corpus
 * · K temporadas». Cifras, no párrafos que expliquen la pantalla. Cada tarjeta
 * enseña, además de lo que trae el fichero, el CRUCE con lo que el atleta ya
 * tiene: cuántas sesiones se funden con intervals.icu (no cuentan dos
 * veces), cuántas entran solas y cuántas de estas tendrán TSS con los umbrales
 * de hoy, con el porqué de las que no. Un atleta sin umbrales (nuevo, o sin
 * ninguno) los tendrá al terminar —se calculan de su histórico—: la cuenta usa
 * esos previstos (`conPrevistos`), no «sin carga».
 *
 * Los ficheros de entreno (.FIT) de cada atleta van en su tarjeta (o en una
 * suya si no trae CSV): cuántos casan con su sesión, de cuántos se guardará la
 * potencia para la curva (y cuántos de esos ya la tienen por
 * intervals.icu), cuántos ya estaban y cuántos no casan (`pasada-entrenos.ts`).
 *
 * El botón dice las cifras: «Crear N atletas e importar M sesiones» / «Importar
 * M sesiones» / «Importar P días planificados» / «Importar la potencia de Q
 * sesiones» / «Crear N atletas».
 *
 * Cada tarjeta lleva además las sesiones DUPLICADAS (la misma en dos filas:
 * entra una) y una tabla de COMPETICIONES probables (`competiciones.ts`): las de
 * confianza alta se guardan solas al importar; las demás, solo con su casilla
 * marcada; las que ya tenía ese día, no.
 *
 * Las cifras las calcula `pasadaEnSeco` (lib/importacion-tp); aquí solo se
 * pintan. El texto de la casilla es el de `consentimiento.ts`.
 */

import * as React from "react";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { CONSENTIMIENTO_TEXTO } from "@/lib/importacion-tp/consentimiento";
import type { CruceDeAtleta, TssFrenteATp } from "@/lib/importacion-tp/cruce";
import type { EntrenosDeAtleta, RecorridosDeAtleta } from "@/lib/importacion-tp/pasada-entrenos";
import type { TipoDeCompeticion } from "@/lib/importacion-tp/competiciones";
import {
  claveDeCompeticion,
  type CompeticionEnLaPasada,
  type PasadaEnSeco,
  type TarjetaDeAtleta,
} from "@/lib/importacion-tp/pasada-en-seco";
import { Cartel, Etiqueta, Paso } from "./bloques";
import { etiquetaDelBoton, fechaCorta, planificadasAlCorpus, plural, rangoCorto } from "./formato";

export interface NombreDeAtleta {
  nombre: string;
  /** true = es una línea nueva del paso 1 (se creará); false = ya está en tu lista. */
  nueva: boolean;
}

export interface PasoPasadaProps {
  pasada: PasadaEnSeco;
  nombres: ReadonlyMap<string, NombreDeAtleta>;
  /** Atletas nuevos que se crearán. */
  nuevas: number;
  /** Líneas que ya existían (no se tocan). */
  existen: number;
  /** Grupos nuevos que se crearán. */
  gruposNuevos: number;
  /** Sesiones hechas nuevas que se guardarán (suma de las tarjetas). */
  sesionesNuevas: number;
  /** Días planificados nuevos que irán al corpus (suma de las tarjetas). */
  planificadasNuevas: number;
  /** Temporadas del corpus que recibirán esos días (sumadas entre atletas). */
  temporadasNuevas: number;
  consentimiento: boolean;
  onConsentimiento: (declarado: boolean) => void;
  /** Por qué el botón está apagado, o null si se puede pulsar. */
  motivoApagado: string | null;
  creando: boolean;
  onCrear: () => void;
  /** La lectura de lo que ya tienen los atletas que existen (el cruce). */
  lectura: { cargando: boolean; error: string | null; onReintentar: () => void };
  /** Los ficheros de entreno de cada atleta que los trae (`null` = comprobando lo que ya tiene). */
  entrenos?: ReadonlyMap<string, EntrenosDeAtleta | null>;
  /** Sesiones a las que se guardará la potencia de su fichero (suma de los atletas). */
  potenciasNuevas?: number;
  /** Sesiones con potencia ya guardada a las que sus ficheros les completarán algo (suma de los atletas). */
  potenciasACompletar?: number;
  /** ZIP con ficheros de entreno y sin atleta: no entran. */
  entrenosSinAtleta?: ReadonlyArray<{ nombre: string; ficheros: number }>;
  /** Los recorridos (trazas resumidas) de los ficheros de cada atleta (`null` = comprobando lo que ya tiene). */
  recorridos?: ReadonlyMap<string, RecorridosDeAtleta | null>;
  /** Recorridos que se guardarán (suma de los atletas; 0 si la base aún no puede guardarlos). */
  recorridosNuevos?: number;
  /** La base aún no puede guardar recorridos (falta la migración 20261119120000). */
  recorridosSinMigracion?: boolean;
  /** Competiciones que se guardarán (las seguras + las marcadas, sin las que ya estaban). */
  competicionesNuevas?: number;
  /** Las competiciones no seguras que el entrenador ha marcado (`claveDeCompeticion`). */
  competicionesMarcadas?: ReadonlySet<string>;
  onMarcarCompeticion?: (clave: string, marcada: boolean) => void;
}

const SIN_MARCAR: ReadonlySet<string> = new Set();

const SIN_ENTRENOS: ReadonlyMap<string, EntrenosDeAtleta | null> = new Map();

export function PasoPasada(p: PasoPasadaProps) {
  const hayFicheros = p.pasada.atletas.length > 0;
  const entrenos = p.entrenos ?? SIN_ENTRENOS;
  const potenciasNuevas = p.potenciasNuevas ?? 0;
  const potenciasACompletar = p.potenciasACompletar ?? 0;
  const entrenosSinAtleta = p.entrenosSinAtleta ?? [];
  const competicionesNuevas = p.competicionesNuevas ?? 0;
  const recorridosNuevos = p.recorridosNuevos ?? 0;
  const recorridosDe = (ref: string) => (p.recorridos?.has(ref) ? { r: p.recorridos.get(ref) ?? null, sinMigracion: p.recorridosSinMigracion === true } : null);
  const conTarjeta = new Set(p.pasada.atletas.map((t) => t.atletaRef));
  const soloEntrenos = [...entrenos.keys()].filter((ref) => !conTarjeta.has(ref));
  return (
    <Paso
      id="paso-pasada"
      numero={3}
      titulo="Pasada en seco"
      ayuda="Nada se escribe hasta que pulses el botón de importar."
    >
      <div className="flex flex-col gap-3 rounded-lg border border-border/70 p-3" data-testid="panel-de-crear">
        <p className="text-sm" data-testid="resumen-de-crear">
          {p.nuevas > 0 ? (
            <>
              Se crearán <strong className="font-medium">{plural(p.nuevas, "atleta nuevo", "atletas nuevos")}</strong>
              {p.gruposNuevos > 0 ? <> y {plural(p.gruposNuevos, "grupo nuevo", "grupos nuevos")}</> : null}.
            </>
          ) : (
            "No hay atletas nuevos que crear."
          )}
          {p.existen > 0 ? (
            <span className="text-muted-foreground">
              {" "}
              {plural(p.existen, "línea ya está", "líneas ya están")} en tu lista y no se toca.
            </span>
          ) : null}{" "}
          {p.sesionesNuevas > 0 ? (
            <>
              Se guardarán <strong className="font-medium">{plural(p.sesionesNuevas, "sesión hecha", "sesiones hechas")}</strong>
              , sin repetir lo que ya está.
            </>
          ) : hayFicheros && !p.lectura.cargando && p.planificadasNuevas === 0 && potenciasNuevas === 0 && potenciasACompletar === 0 && recorridosNuevos === 0 ? (
            <span className="text-muted-foreground">No hay sesiones nuevas que guardar: lo de tus ficheros ya estaba.</span>
          ) : null}
          {p.planificadasNuevas > 0 ? (
            <>
              {" "}
              <strong className="font-medium" data-testid="planificadas-al-corpus">
                {planificadasAlCorpus(p.planificadasNuevas, p.temporadasNuevas)}
              </strong>
              .
            </>
          ) : null}
          {potenciasNuevas > 0 ? (
            <>
              {" "}
              Se guardará{" "}
              <strong className="font-medium" data-testid="potencias-nuevas">
                la potencia de {plural(potenciasNuevas, "sesión", "sesiones")}
              </strong>{" "}
              para la curva.
            </>
          ) : null}
          {potenciasACompletar > 0 ? (
            <>
              {" "}
              Se completarán{" "}
              <strong className="font-medium" data-testid="potencias-a-completar">
                {plural(potenciasACompletar, "sesión", "sesiones")}
              </strong>{" "}
              que ya tenían su potencia (NP, ritmo o más duración).
            </>
          ) : null}
          {recorridosNuevos > 0 ? (
            <>
              {" "}
              Se guardarán{" "}
              <strong className="font-medium" data-testid="recorridos-nuevos">
                {plural(recorridosNuevos, "recorrido (GPS)", "recorridos (GPS)")}
              </strong>{" "}
              de bici y carrera al aire libre.
            </>
          ) : null}
          {competicionesNuevas > 0 ? (
            <>
              {" "}
              Se guardarán{" "}
              <strong className="font-medium" data-testid="competiciones-nuevas">
                {plural(competicionesNuevas, "competición", "competiciones")}
              </strong>{" "}
              en sus carreras (prioridad C).
            </>
          ) : null}
        </p>

        {p.lectura.cargando ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status" data-testid="leyendo-lo-que-tienen">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Comprobando lo que ya tienen tus atletas en intervals.icu y TrainingPeaks…
          </p>
        ) : null}
        {p.lectura.error ? (
          <Cartel tono="error" titulo="No he podido comprobar lo que ya tienen tus atletas" role="alert" testId="error-del-cruce">
            <p>{p.lectura.error}</p>
            <p className="mt-1">
              Sin eso no puedo decirte qué sesiones se funden con las que ya tienen, así que no te dejo importar todavía.
            </p>
            <Button type="button" variant="outline" className="mt-2 min-h-11 px-4 text-sm" onClick={p.lectura.onReintentar}>
              Reintentar
            </Button>
          </Cartel>
        ) : null}

        <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-5 shrink-0"
            checked={p.consentimiento}
            onChange={(e) => p.onConsentimiento(e.target.checked)}
            data-testid="casilla-consentimiento"
          />
          <span>{CONSENTIMIENTO_TEXTO}</span>
        </label>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            className="min-h-11 px-5 text-base"
            disabled={p.motivoApagado !== null || p.creando}
            aria-describedby="motivo-de-crear"
            data-testid="boton-crear"
            onClick={p.onCrear}
          >
            {p.creando ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            {p.creando
              ? "Importando…"
              : etiquetaDelBoton(p.nuevas, p.sesionesNuevas, p.planificadasNuevas, potenciasNuevas + potenciasACompletar, competicionesNuevas, recorridosNuevos)}
          </Button>
          <p id="motivo-de-crear" className="text-sm text-muted-foreground" data-testid="motivo-de-crear">
            {p.motivoApagado ?? "Podrás deshacerlo."}
          </p>
        </div>
      </div>

      {p.pasada.sinAsignar.length > 0 || entrenosSinAtleta.length > 0 ? (
        <Cartel tono="aviso" titulo="Ficheros sin atleta: no entran" role="status" testId="sin-asignar">
          <ul className="mt-1 list-disc pl-5">
            {p.pasada.sinAsignar.map((f, i) => (
              <li key={`${f.nombre}-${i}`} className="break-all">
                {f.nombre} ({plural(f.filas, "fila", "filas")})
              </li>
            ))}
            {entrenosSinAtleta.map((f, i) => (
              <li key={`entrenos-${f.nombre}-${i}`} className="break-all">
                {f.nombre} ({plural(f.ficheros, "fichero de entreno", "ficheros de entreno")})
              </li>
            ))}
          </ul>
          <p className="mt-1">Elige su atleta en el paso 2.</p>
        </Cartel>
      ) : null}

      {p.pasada.atletas.length > 0 || soloEntrenos.length > 0 ? (
        <ul className="flex flex-col gap-3" data-testid="tarjetas-de-atletas">
          {p.pasada.atletas.map((t) => (
            <li key={t.atletaRef}>
              <Tarjeta
                t={t}
                quien={p.nombres.get(t.atletaRef)}
                entrenos={entrenos.has(t.atletaRef) ? <Entrenos e={entrenos.get(t.atletaRef) ?? null} recorridos={recorridosDe(t.atletaRef)} /> : null}
                competiciones={
                  t.competiciones.length > 0 ? (
                    <Competiciones
                      atletaRef={t.atletaRef}
                      lista={t.competiciones}
                      marcadas={p.competicionesMarcadas ?? SIN_MARCAR}
                      onMarcar={p.onMarcarCompeticion}
                      apagadas={p.creando}
                    />
                  ) : null
                }
              />
            </li>
          ))}
          {soloEntrenos.map((ref) => (
            <li key={ref}>
              <TarjetaDeEntrenos quien={p.nombres.get(ref)} e={entrenos.get(ref) ?? null} recorridos={recorridosDe(ref)} />
            </li>
          ))}
        </ul>
      ) : null}
    </Paso>
  );
}

function Tarjeta({
  t,
  quien,
  entrenos,
  competiciones,
}: {
  t: TarjetaDeAtleta;
  quien: NombreDeAtleta | undefined;
  entrenos: React.ReactNode;
  competiciones: React.ReactNode;
}) {
  return (
    <article
      aria-label={quien?.nombre ?? t.atletaRef}
      data-testid="tarjeta-de-atleta"
      className="flex flex-col gap-3 rounded-lg border border-border/70 p-3"
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="text-base font-medium">{quien?.nombre ?? "Atleta sin nombre"}</h3>
        {quien ? (
          <Etiqueta tono={quien.nueva ? "ok" : "neutro"}>{quien.nueva ? "Se creará" : "Ya está en tu lista"}</Etiqueta>
        ) : null}
        <span className="text-xs text-muted-foreground">
          {plural(t.ficheros.length, "fichero", "ficheros")}
          {t.rango ? ` · ${rangoCorto(t.rango)}` : ""}
        </span>
      </header>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
        <Cifra titulo="Sesiones hechas" valor={t.hechasQueEntran} nota={t.hechasYaEstaban > 0 ? `${t.hechasYaEstaban} ya estaban` : undefined} />
        <Cifra
          titulo="Días planificados"
          valor={t.planificadasQueEntran}
          nota={t.planificadasYaEstaban > 0 ? `${t.planificadasYaEstaban} ya estaban` : undefined}
        />
        <Cifra titulo="Repetidas entre ZIP" valor={t.repetidasEntreZip} nota="se descartan" />
        <Cifra titulo="Filas distintas" valor={t.filasUnicas} nota={`de ${t.filasLeidas.toLocaleString("es-ES")} leídas`} />
      </dl>

      {t.duplicadas.length > 0 ? (
        <p className="text-sm" data-testid="duplicadas">
          <span className="font-medium">
            {plural(t.duplicadas.length, "sesión duplicada", "sesiones duplicadas")} (mismo día, deporte, duración y distancia):
          </span>{" "}
          <span className="text-muted-foreground">
            entra una de cada par · {t.duplicadas.map((d) => `${fechaCorta(d.dia)} (${d.tipo})`).join(" · ")}
          </span>
        </p>
      ) : null}

      {t.cruce ? (
        <Cruce c={t.cruce} />
      ) : quien && !quien.nueva ? (
        <p className="text-sm text-muted-foreground" data-testid="cruce-pendiente">
          Comprobando lo que ya tiene en intervals.icu y TrainingPeaks…
        </p>
      ) : null}

      {entrenos}

      {competiciones}

      {t.temporadas.length > 0 ? (
        <ul className="flex flex-col gap-0.5 text-sm" aria-label="Temporadas">
          {t.temporadas.map((s) => (
            <li key={s.inicio} className="flex flex-wrap gap-x-2 text-muted-foreground">
              <span className="font-medium text-foreground">Temporada {s.etiqueta}</span>
              <span>
                ({fechaCorta(s.inicio)} – {fechaCorta(s.fin)}):
              </span>
              <span>
                {plural(s.hechas, "hecha", "hechas")} · {plural(s.planificadas, "planificada", "planificadas")}
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      <ul className="flex flex-col gap-0.5 text-xs text-muted-foreground">
        {t.ficheros.map((f, i) => (
          <li key={`${f.nombre}-${i}`} className="break-all">
            {f.nombre}: {plural(f.filas, "fila", "filas")}
            {f.repetidas > 0 ? `, ${f.repetidas.toLocaleString("es-ES")} repetidas` : ""}
          </li>
        ))}
      </ul>
      {t.dayOff > 0 || t.sinDia > 0 || t.sinContenido > 0 ? (
        <p className="text-xs text-muted-foreground">
          {[
            t.dayOff > 0 ? `${plural(t.dayOff, "día libre", "días libres")} (no son sesiones)` : null,
            t.sinDia > 0 ? `${plural(t.sinDia, "fila sin fecha legible", "filas sin fecha legible")}` : null,
            t.sinContenido > 0 ? `${plural(t.sinContenido, "fila", "filas")} con solo un título` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      ) : null}
    </article>
  );
}

const NOMBRE_DE_PRUEBA: Readonly<Record<TipoDeCompeticion, string>> = {
  triatlon: "Triatlón",
  duatlon: "Duatlón",
  carrera_a_pie: "Carrera a pie",
};

const NOMBRE_DE_SENAL: Readonly<Record<CompeticionEnLaPasada["senales"][number], string>> = {
  cadena_multideporte: "cadena",
  carrera_rapida_sin_plan: "rápida sin plan",
};

function duracion(min: number): string {
  return min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}` : `${min} min`;
}

/** Las competiciones probables de un atleta: una fila cada una, con su casilla. */
function Competiciones({
  atletaRef,
  lista,
  marcadas,
  onMarcar,
  apagadas,
}: {
  atletaRef: string;
  lista: readonly CompeticionEnLaPasada[];
  marcadas: ReadonlySet<string>;
  onMarcar?: (clave: string, marcada: boolean) => void;
  apagadas: boolean;
}) {
  const solas = lista.filter((c) => c.entraSola && !c.yaEstaba).length;
  return (
    <div className="flex flex-col gap-2 rounded-md bg-muted/40 p-3" data-testid="competiciones">
      <p className="text-sm font-medium">
        {plural(lista.length, "competición probable", "competiciones probables")}{" "}
        <span className="font-normal text-muted-foreground">· {plural(solas, "entra sola", "entran solas")}</span>
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="py-1 pr-3 font-normal">Día</th>
              <th className="py-1 pr-3 font-normal">Prueba</th>
              <th className="py-1 pr-3 font-normal">Tramos</th>
              <th className="py-1 pr-3 font-normal">Duración</th>
              <th className="py-1 pr-3 font-normal">Señal</th>
              <th className="py-1 pr-3 font-normal">Confianza</th>
              <th className="py-1 font-normal">Guardar</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((c) => {
              const clave = claveDeCompeticion(atletaRef, c.dia);
              return (
                <tr key={c.dia} className="border-t border-border" data-testid="competicion" data-confianza={c.confianza}>
                  <td className="py-1 pr-3 whitespace-nowrap">{fechaCorta(c.dia)}</td>
                  <td className="py-1 pr-3">{NOMBRE_DE_PRUEBA[c.tipo]}</td>
                  <td className="py-1 pr-3 font-mono">{c.tramos}</td>
                  <td className="py-1 pr-3 whitespace-nowrap">{duracion(c.duracionMin)}</td>
                  <td className="py-1 pr-3">{c.senales.map((s) => NOMBRE_DE_SENAL[s]).join(" + ")}</td>
                  <td className="py-1 pr-3">{c.confianza}</td>
                  <td className="py-1">
                    {c.yaEstaba ? (
                      <span className="text-muted-foreground">ya estaba</span>
                    ) : c.entraSola ? (
                      <span>sola</span>
                    ) : (
                      <label className="inline-flex min-h-11 cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          className="size-5"
                          checked={marcadas.has(clave)}
                          disabled={apagadas || !onMarcar}
                          onChange={(e) => onMarcar?.(clave, e.target.checked)}
                          aria-label={`Guardar la competición del ${fechaCorta(c.dia)}`}
                          data-testid="casilla-competicion"
                        />
                      </label>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** La tarjeta de un atleta que solo trae ficheros de entreno (ningún CSV de resumen). */
function TarjetaDeEntrenos({ quien, e, recorridos }: { quien: NombreDeAtleta | undefined; e: EntrenosDeAtleta | null; recorridos: RecorridosEnLaTarjeta | null }) {
  return (
    <article
      aria-label={quien?.nombre ?? "Atleta sin nombre"}
      data-testid="tarjeta-de-atleta"
      className="flex flex-col gap-3 rounded-lg border border-border/70 p-3"
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="text-base font-medium">{quien?.nombre ?? "Atleta sin nombre"}</h3>
        {quien ? (
          <Etiqueta tono={quien.nueva ? "ok" : "neutro"}>{quien.nueva ? "Se creará" : "Ya está en tu lista"}</Etiqueta>
        ) : null}
      </header>
      <Entrenos e={e} recorridos={recorridos} />
    </article>
  );
}

/** Los recorridos de un atleta tal como los pinta su tarjeta. */
interface RecorridosEnLaTarjeta {
  r: RecorridosDeAtleta | null;
  sinMigracion: boolean;
}

/**
 * UNA línea: qué pasará con los recorridos (GPS) de sus ficheros. Solo bici y
 * carrera al aire libre (decisión R4); lo que es 0 no se nombra.
 */
function Recorridos({ r, sinMigracion }: RecorridosEnLaTarjeta) {
  if (!r) return null;
  const partes = [
    sinMigracion ? `${r.nuevos.toLocaleString("es-ES")} no se guardarán (falta la migración 23 en la base)` : plural(r.nuevos, "nuevo", "nuevos"),
    r.yaEstaban > 0 ? plural(r.yaEstaban, "ya guardado", "ya guardados") : null,
    r.interior > 0 ? `${r.interior.toLocaleString("es-ES")} en interior` : null,
    r.sinGps > 0 ? `${r.sinGps.toLocaleString("es-ES")} sin GPS` : null,
    r.multideporte > 0 ? `${r.multideporte.toLocaleString("es-ES")} multideporte` : null,
    r.sinCasar > 0 ? `${r.sinCasar.toLocaleString("es-ES")} sin sesión` : null,
  ].filter(Boolean);
  return (
    <p className="text-sm tabular-nums" data-testid="recorridos">
      <span className="font-medium">Recorridos (GPS) · bici y carrera al aire libre:</span>{" "}
      <span className="text-muted-foreground">{partes.join(" · ")}</span>
    </p>
  );
}

/** Los ficheros de entreno de un atleta: qué casa, qué potencia se guarda, qué no. */
function Entrenos({ e, recorridos }: { e: EntrenosDeAtleta | null; recorridos: RecorridosEnLaTarjeta | null }) {
  if (!e) {
    return (
      <p className="text-sm text-muted-foreground" data-testid="entrenos-pendiente">
        Comprobando con qué sesiones casan sus ficheros de entreno…
      </p>
    );
  }
  const aparte = [
    e.sinPotencia > 0 ? plural(e.sinPotencia, "casa sin potencia (nada que guardar)", "casan sin potencia (nada que guardar)") : null,
    e.repetidos > 0 ? `${plural(e.repetidos, "repetido entre ZIP", "repetidos entre ZIP")}: se descartan` : null,
  ].filter(Boolean);
  return (
    <div className="flex flex-col gap-2 rounded-md bg-muted/40 p-3" data-testid="entrenos">
      <p className="text-sm font-medium">
        Ficheros de entreno → curva de potencia{" "}
        <span className="font-normal text-muted-foreground">({plural(e.ficheros, "fichero", "ficheros")})</span>
      </p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
        <Cifra titulo="Casan con su sesión" valor={e.casan} />
        <Cifra
          titulo="Potencia nueva"
          valor={e.aGuardar}
          nota={e.conPotenciaViva > 0 ? `${e.conPotenciaViva.toLocaleString("es-ES")} ya con intervals.icu` : undefined}
        />
        {e.aCompletar > 0 ? <Cifra titulo="Se completarán" valor={e.aCompletar} nota="ya tenían su potencia" /> : null}
        <Cifra titulo="Potencia ya guardada" valor={e.yaEstaban} />
        <Cifra titulo="Sin sesión con que casar" valor={e.sinCasar} nota={e.sinCasar > 0 ? "no se guardan" : undefined} />
      </dl>
      {aparte.length > 0 ? <p className="text-xs text-muted-foreground">{aparte.join(" · ")}</p> : null}
      {recorridos ? <Recorridos {...recorridos} /> : null}
    </div>
  );
}

/** El cruce de un atleta: qué se funde, qué entra solo, qué tendrá TSS y por qué lo que no. */
function Cruce({ c }: { c: CruceDeAtleta }) {
  return (
    <div className="flex flex-col gap-2 rounded-md bg-muted/40 p-3" data-testid="cruce">
      <p className="text-sm font-medium">Qué pasará con las sesiones nuevas</p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <Cifra titulo="Se funden con intervals.icu" valor={c.fundidas} nota="no cuentan dos veces" />
        <Cifra titulo="Entran solas" valor={c.solas} nota="su fuente es TrainingPeaks" />
      </dl>

      {c.solas > 0 ? (
        <div className="text-sm" data-testid="carga-del-cruce">
          <p>
            {c.conPrevistos
              ? `Con los umbrales que se calcularán de su histórico al terminar (${plural(c.temporadasPrevistas, "temporada", "temporadas")}), `
              : "Con los umbrales de hoy, "}
            <strong className="font-medium">{c.conTss.toLocaleString("es-ES")}</strong> de las {c.solas.toLocaleString("es-ES")} que entran
            solas tendrán TSS
            {c.sinTss.length > 0 ? " y estas no:" : "."}
          </p>
          {c.sinTss.length > 0 ? (
            <ul className="mt-0.5 list-disc pl-5 text-muted-foreground">
              {c.sinTss.map((m) => (
                <li key={m.motivo}>
                  {m.motivo}: {plural(m.n, "sesión", "sesiones")}
                </li>
              ))}
            </ul>
          ) : null}
          {c.conPrevistos ? (
            <p className="mt-0.5 text-xs text-muted-foreground" data-testid="carga-prevista">
              Previsión por lo bajo: la potencia de los ficheros de entreno y de intervals.icu mejora el FTP al calcular.
            </p>
          ) : null}
        </div>
      ) : null}

      {c.porDisciplina.length > 0 ? (
        <div className="text-sm" data-testid="tss-frente-a-tp">
          <p className="text-muted-foreground">Nuestro TSS frente al de TrainingPeaks (solo para mirar: no entra en la carga):</p>
          <ul className="mt-0.5 flex flex-col gap-0.5">
            {c.porDisciplina.map((d) => (
              <li key={d.disciplina}>
                <span className="font-medium">{NOMBRE_DE_DISCIPLINA[d.disciplina]}</span>
                {" · "}
                {plural(d.sesiones, "sesión", "sesiones")}
                {" · "}
                nuestro {numero(d.nuestro)}
                {" · "}TP {numero(d.tp)}
                {diferencia(d)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

const NOMBRE_DE_DISCIPLINA: Record<TssFrenteATp["disciplina"], string> = {
  natacion: "Natación",
  ciclismo: "Bici",
  carrera: "Carrera",
  otras: "Otras",
};

const numero = (n: number) => n.toLocaleString("es-ES", { maximumFractionDigits: 0 });
const PORCENTAJE = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1, signDisplay: "exceptZero" });

function diferencia(d: TssFrenteATp): string {
  if (d.tp <= 0) return "";
  return ` (${PORCENTAJE.format(((d.nuestro - d.tp) / d.tp) * 100)} %)`;
}

function Cifra({ titulo, valor, nota }: { titulo: string; valor: number; nota?: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs text-muted-foreground">{titulo}</dt>
      <dd className="font-mono text-lg tabular-nums">{valor.toLocaleString("es-ES")}</dd>
      {nota ? <dd className="text-xs text-muted-foreground">{nota}</dd> : null}
    </div>
  );
}
