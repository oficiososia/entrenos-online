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
 * tiene: cuántas sesiones se funden con Strava o intervals.icu (no cuentan dos
 * veces), cuántas entran solas y cuántas de estas tendrán TSS con los umbrales
 * de hoy, con el porqué de las que no. Para un atleta que aún no existe no hay
 * umbrales: «sin carga hasta que tenga umbrales».
 *
 * El botón dice las cifras: «Crear N atletas e importar M sesiones» / «Importar
 * M sesiones» / «Importar P días planificados» / «Crear N atletas».
 *
 * Las cifras las calcula `pasadaEnSeco` (lib/importacion-tp); aquí solo se
 * pintan. El texto de la casilla es el de `consentimiento.ts`.
 */

import * as React from "react";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { CONSENTIMIENTO_TEXTO } from "@/lib/importacion-tp/consentimiento";
import type { CruceDeAtleta, TssFrenteATp } from "@/lib/importacion-tp/cruce";
import type { PasadaEnSeco, TarjetaDeAtleta } from "@/lib/importacion-tp/pasada-en-seco";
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
}

export function PasoPasada(p: PasoPasadaProps) {
  const hayFicheros = p.pasada.atletas.length > 0;
  return (
    <Paso
      id="paso-pasada"
      numero={3}
      titulo="Pasada en seco"
      ayuda="Nada se escribe hasta que pulses el botón de importar."
    >
      <div className="flex flex-col gap-3 rounded-lg border border-border p-3" data-testid="panel-de-crear">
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
          ) : hayFicheros && !p.lectura.cargando && p.planificadasNuevas === 0 ? (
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
        </p>

        {p.lectura.cargando ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status" data-testid="leyendo-lo-que-tienen">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Comprobando lo que ya tienen tus atletas en Strava, intervals.icu y TrainingPeaks…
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
            {p.creando ? "Importando…" : etiquetaDelBoton(p.nuevas, p.sesionesNuevas, p.planificadasNuevas)}
          </Button>
          <p id="motivo-de-crear" className="text-sm text-muted-foreground" data-testid="motivo-de-crear">
            {p.motivoApagado ?? "Podrás deshacerlo."}
          </p>
        </div>
      </div>

      {p.pasada.sinAsignar.length > 0 ? (
        <Cartel tono="aviso" titulo="Ficheros sin atleta: no entran" role="status" testId="sin-asignar">
          <ul className="mt-1 list-disc pl-5">
            {p.pasada.sinAsignar.map((f, i) => (
              <li key={`${f.nombre}-${i}`} className="break-all">
                {f.nombre} ({plural(f.filas, "fila", "filas")})
              </li>
            ))}
          </ul>
          <p className="mt-1">Elige su atleta en el paso 2.</p>
        </Cartel>
      ) : null}

      {p.pasada.atletas.length > 0 ? (
        <ul className="flex flex-col gap-3" data-testid="tarjetas-de-atletas">
          {p.pasada.atletas.map((t) => (
            <li key={t.atletaRef}>
              <Tarjeta t={t} quien={p.nombres.get(t.atletaRef)} />
            </li>
          ))}
        </ul>
      ) : null}
    </Paso>
  );
}

function Tarjeta({ t, quien }: { t: TarjetaDeAtleta; quien: NombreDeAtleta | undefined }) {
  return (
    <article
      aria-label={quien?.nombre ?? t.atletaRef}
      data-testid="tarjeta-de-atleta"
      className="flex flex-col gap-3 rounded-lg border border-border p-3"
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

      {t.cruce ? (
        <Cruce c={t.cruce} />
      ) : quien && !quien.nueva ? (
        <p className="text-sm text-muted-foreground" data-testid="cruce-pendiente">
          Comprobando lo que ya tiene en Strava, intervals.icu y TrainingPeaks…
        </p>
      ) : null}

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

/** El cruce de un atleta: qué se funde, qué entra solo, qué tendrá TSS y por qué lo que no. */
function Cruce({ c }: { c: CruceDeAtleta }) {
  return (
    <div className="flex flex-col gap-2 rounded-md bg-muted/40 p-3" data-testid="cruce">
      <p className="text-sm font-medium">Qué pasará con las sesiones nuevas</p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <Cifra titulo="Se funden con Strava / intervals.icu" valor={c.fundidas} nota="no cuentan dos veces" />
        <Cifra titulo="Entran solas" valor={c.solas} nota="su fuente es TrainingPeaks" />
      </dl>

      {c.solas > 0 ? (
        c.sinUmbrales ? (
          <p className="text-sm text-muted-foreground" data-testid="sin-carga">
            Sin carga hasta que tenga umbrales: este atleta aún no existe, así que sus {plural(c.solas, "sesión entra", "sesiones entran")} sin TSS.
            Cuando tenga FC umbral, FTP o ritmo umbral, se calcula.
          </p>
        ) : (
          <div className="text-sm" data-testid="carga-del-cruce">
            <p>
              Con los umbrales de hoy, <strong className="font-medium">{c.conTss.toLocaleString("es-ES")}</strong> de las{" "}
              {c.solas.toLocaleString("es-ES")} que entran solas tendrán TSS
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
          </div>
        )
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
