import Link from "next/link";

import type { DatosProyeccionAtp } from "@/lib/planning/fetch-proyeccion-atp";
import type { AvisoProyeccion } from "@/lib/planning/proyeccion-atp";
import type { MicrocycleType } from "@/lib/planning/peak-weeks";
import { formatNumber } from "@/lib/format";

/**
 * Proyección ATP — lo que el entrenador pregunta cada vez que monta un plan:
 * «está en CTL 15, la carrera es en 16 semanas y quiere llegar a 60. ¿Cuánto
 * tiene que entrenar por semana, y esa rampa es segura?».
 *
 * REGLA DURA de esta tarjeta, la misma que `pmc-por-disciplina.tsx`: sin
 * materia prima NO se pinta un número. Un CTL de partida que no existe, un
 * evento que no está o una consulta que falló son tres huecos DISTINTOS y cada
 * uno se dice con su nombre. Un número inventado con cara de medido es el
 * defecto que este repo lleva un mes pagando.
 *
 * Y toda cifra viaja con su PROCEDENCIA: el CTL objetivo se enseña marcado
 * como «lo has fijado tú» o «default de doctrina», nunca a secas.
 */

/**
 * EL CAMINO AL CAMPO «CTL objetivo», escrito una vez y usado en los tres sitios
 * que lo prometen.
 *
 * ── LA AVERÍA QUE CIERRA (2026-09-21) ───────────────────────────────────────
 * Decía «Periodizaciones → Próximos eventos», y el primer tramo nombra una
 * pantalla que EXISTE y que NO es esta: `/periodization` se titula, en su `h1`,
 * «Periodizaciones», y allí no hay ninguna tarjeta «Próximos eventos» (hay
 * «Nueva periodización», «Comparar atletas» y «Plantillas»). El coach que lee
 * el texto —en vez de pulsar el enlace— acaba en la pantalla equivocada
 * buscando una tarjeta que no está.
 *
 * Es la avería de «pestaña Carga» otra vez: el nombre existe, pero designa
 * OTRO sitio. Por eso el enlace funcionando no basta como prueba, y por eso el
 * guardián `tests/e2e/devtest-textos-que-prometen.spec.ts` no la cazaba:
 * andaba la miga PULSÁNDOLA, así que medía el `href`, nunca las palabras.
 *
 * El camino verificado pulsando es: Atletas → [ficha del atleta] → pestaña
 * «Periodizaciones» → tarjeta «Próximos eventos» → «Añadir evento» (o
 * «Editar») → campo «CTL objetivo». La miga arranca ahora en «Atletas», que
 * es la pantalla de la que CUELGA el destino (`/athletes/<id>?tab=…`), no una
 * pantalla distinta con el mismo nombre.
 */
const RUTA_EVENTOS = "Atletas → Periodizaciones → Próximos eventos";

/** Etiqueta y color de cada tipo de semana. */
const MICROCICLO: Record<
  MicrocycleType,
  { corta: string; larga: string; clase: string }
> = {
  CARGA: {
    corta: "C",
    larga: "Carga",
    clase: "bg-primary/15 text-foreground border-primary/30",
  },
  IMPACTO: {
    corta: "I",
    larga: "Impacto",
    clase: "bg-primary/40 text-foreground border-primary/60 font-semibold",
  },
  REC: {
    corta: "R",
    larga: "Descarga",
    clase: "bg-muted text-muted-foreground border-border",
  },
  RECU: {
    corta: "R",
    larga: "Descarga",
    clase: "bg-muted text-muted-foreground border-border",
  },
  AJUSTE: {
    corta: "A",
    larga: "Ajuste",
    clase: "bg-muted text-muted-foreground border-border",
  },
};

const GRAVEDAD: Record<AvisoProyeccion["gravedad"], string> = {
  critico:
    "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-400",
  aviso:
    "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-500",
  info: "border-border bg-muted/40 text-muted-foreground",
};

const REGIMEN: Record<string, { texto: string; clase: string }> = {
  rampa: {
    texto: "Plan de construcción",
    clase: "bg-primary/15 text-foreground border-primary/30",
  },
  sostener: {
    texto: "Plan de sostenimiento",
    clase: "bg-muted text-muted-foreground border-border",
  },
  mantenimiento: {
    texto: "Plan de mantenimiento",
    clase: "bg-muted text-muted-foreground border-border",
  },
};

/**
 * Un número en castellano. Era un `.toFixed(dec).replace(".", ",")` a mano —
 * uno de los catorce que `formatNumber` (`lib/format.ts`) vino a recoger. La
 * salida no cambia; lo que cambia es que ya no hay un segundo criterio de coma
 * decimal viviendo en un componente.
 */
function num(n: number, dec = 1): string {
  return formatNumber(n, dec);
}

/** Hueco: se dice qué falta y dónde se pone, nunca un cero disfrazado. */
function Hueco({
  titulo,
  children,
}: {
  titulo: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-md border border-dashed border-border bg-muted/30 p-6">
      <p className="text-sm font-medium text-foreground">{titulo}</p>
      <div className="mt-1 text-sm text-muted-foreground">{children}</div>
    </div>
  );
}

function Cifra({
  etiqueta,
  valor,
  pie,
  acento,
}: {
  etiqueta: string;
  valor: string;
  pie?: React.ReactNode;
  acento?: boolean;
}) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{etiqueta}</p>
      <p
        className={
          acento
            ? "text-2xl font-semibold tabular-nums text-foreground"
            : "text-lg font-semibold tabular-nums text-foreground"
        }
      >
        {valor}
      </p>
      {pie ? (
        <p className="mt-0.5 text-xs text-muted-foreground">{pie}</p>
      ) : null}
    </div>
  );
}

export function ProyeccionAtpCard({
  datos,
  athleteId,
}: {
  datos: DatosProyeccionAtp;
  athleteId: string;
}) {
  if (datos.estado === "error") {
    // «La consulta falló» NO se pinta como «no hay datos».
    return (
      <Hueco titulo="No se ha podido leer la proyección">
        La consulta a la base falló: {datos.mensaje}. No es que este atleta no
        tenga datos — es que no se han podido leer. Vuelve a cargar la página.
      </Hueco>
    );
  }

  if (datos.estado === "sin_ctl") {
    return (
      <Hueco titulo="Sin CTL de partida">
        Toda esta cuenta arranca del CTL de hoy y este atleta no lo tiene
        calculado. Constrúyelo más abajo, en «Recálculo y TSS real», con el
        botón «Recalcular PMC».
      </Hueco>
    );
  }

  const perfil = `/athletes/${athleteId}?tab=periodization`;

  if (datos.estado === "ctl_no_sostiene") {
    return (
      <Hueco titulo="Su CTL no sostiene una proyección">
        Hay un CTL registrado ({num(datos.ctl_actual)}) y hay carrera (
        <span className="font-medium text-foreground">{datos.evento.nombre}</span>
        , {datos.evento.fecha}), pero la cuenta se
        desploma: todo lo de esta tarjeta es proporcional al CTL de partida, y
        con ese número el objetivo y la carga semanal redondean a cero. No es
        que no tenga que entrenar — es que ese CTL describe el hueco de
        medición, no al atleta. Recomponlo más abajo, en «Recálculo y TSS
        real», corrigiendo el TSS de sus sesiones y pulsando «Recalcular PMC».
      </Hueco>
    );
  }

  if (datos.estado === "sin_evento") {
    return (
      <Hueco titulo="Sin evento al que apuntar">
        Su forma de hoy es{" "}
        <span className="font-medium text-foreground tabular-nums">
          {num(datos.ctl_actual)}
        </span>{" "}
        de CTL, pero no hay ninguna carrera futura en su ficha: sin fecha no hay
        semanas, y sin semanas no hay rampa que calcular. Añádela en la ficha
        del atleta:{" "}
        <Link href={perfil} className="font-medium text-foreground underline">
          {RUTA_EVENTOS}
        </Link>
        .
      </Hueco>
    );
  }

  if (datos.estado === "evento_pasado") {
    return (
      <Hueco titulo="Su última carrera ya pasó">
        {/* El nombre del evento va en NEGRITA, no entre «…»: en esta app las
            comillas angulares son la convención para nombrar un CONTROL, y
            usarlas para un dato de la base convierte el nombre del evento del
            entrenador en una promesa de sitio. El guardián de textos lo cazó
            en cuanto todos los eventos pasaron a estar en el pasado y esta
            rama se volvió la normal. La cabecera de esta misma tarjeta ya lo
            escribía así. */}
        El evento más reciente de su ficha es{" "}
        <span className="font-medium text-foreground">{datos.evento.nombre}</span>{" "}
        del {datos.evento.fecha}. Añade el siguiente en la ficha del atleta:{" "}
        <Link href={perfil} className="font-medium text-foreground underline">
          {RUTA_EVENTOS}
        </Link>{" "}
        y esta tarjeta proyecta el plan hasta él.
      </Hueco>
    );
  }

  const { evento, semanas, ctl_actual, proyeccion: p } = datos;
  const regimen = REGIMEN[p.regimen] ?? REGIMEN.rampa!;
  const delCoach = p.objetivo_procedencia === "coach";

  return (
    <div className="flex flex-col gap-5">
      {/* Encabezado: a qué evento apunta esto y cuánto queda. */}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm text-foreground">
          Hacia <span className="font-medium">{evento.nombre}</span>{" "}
          <span className="text-muted-foreground">
            ({evento.fecha} · prioridad {evento.prioridad}
            {evento.distancia_cruda ? ` · ${evento.distancia_cruda}` : ""})
          </span>
        </p>
        <span
          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs ${regimen.clase}`}
        >
          {regimen.texto}
        </span>
      </div>

      {/* Las cuatro cifras. */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Cifra
          etiqueta="Tiene que entrenar"
          valor={`${p.tss_semanal} TSS`}
          pie={`por semana · ${p.tss_diario} TSS/día`}
          acento
        />
        {/*
          El pie NOMBRA LA PROCEDENCIA a propósito, y ahora dice la verdad
          entera. Este comentario decía antes que la divergencia con «Global
          con proyección» (10,6 contra 15,8 el mismo día y el mismo atleta) era
          «dos motores con ventanas de calentamiento distintas» y la daba por
          buena. No lo era: **no eran dos preguntas, era una con dos
          calentamientos** — y el tercero, el roster del dashboard, ponía 7,0.
          Medido el 2026-08-30 sobre este mismo atleta: 42 d → 7,0 · 60 d →
          10,6 · 90 d → 15,4 · 180 d → 19,9, y de ahí ya no se mueve. Las tres
          se quedaban cortas.

          Lo que queda, y por qué son DOS cifras y no una:
            · Los recálculos EN VIVO (este panel de abajo y el roster) usan ya
              la misma ventana, `CTL_WARMUP_DAYS` — ver su nota en
              `lib/strava/metrics.ts`. Dan el mismo número.
            · ESTA cifra es otra cosa y por eso puede diferir: es
              `athletes.current_ctl`, o sea el PMC GUARDADO —lo que persiste
              `recomputePmc`— y es el único que suma las correcciones a mano
              del entrenador al TSS de Strava. Es también el que lee el motor,
              así que es el que tiene que proyectar el plan.
          ── EL ARRANQUE EN FRÍO DE ESTA CIFRA, CERRADO (2026-09-11) ─────────
          Esto quedó pendiente «de decidir con el entrenador, porque cambiarla
          cambia lo que se ESCRIBE en la tabla». Se ha cerrado, y en contra de
          esperar: el arranque NO es un parámetro de doctrina que él calibre,
          es la convergencia numérica de una EWMA. El CTL no tiene ventana —el
          42 es su tau—, así que un arranque corto no da otra respuesta, da la
          misma mal. Verificado con el `computePMC` REAL sobre carga constante
          (`scripts/_tmp-verif-ctl.ts`): 42 d → 63,7% del valor · 60 d → 76,3%
          · 90 d → 88,7% · 180 d → 98,7%, que es el `1 − e^(−n/42)` de libro.

          `recomputePmc` sigue PERSISTIENDO el mismo rango de 90 días
          (`DEFAULT_LOOKBACK_DAYS`) — no escribe ni un día más—, pero ahora
          CALIENTA la EWMA desde `CTL_WARMUP_DAYS` antes. Son dos rangos porque
          son dos preguntas: cuánto se calcula y cuánto se guarda.

          Lo que el entrenador sí tiene que saber: nada se recalcula solo. Las
          filas que ya están guardadas no se mueven hasta que él pulse
          «Recalcular PMC»; a partir de ahí esta cifra sube (~15,8 → ~19,9 en
          el atleta medido) y con ella la rampa que el motor pide, que hasta
          hoy se calculaba desde un CTL un 11% bajo.
        */}
        <Cifra
          etiqueta="Forma de hoy"
          valor={num(ctl_actual)}
          pie="del PMC guardado (serie global), no recalculado aquí"
        />
        <Cifra
          etiqueta="Llega a"
          valor={String(p.ctl_objetivo)}
          pie={
            delCoach ? (
              <>de los {num(evento.target_ctl ?? 0)} que pides</>
            ) : (
              <span className="text-amber-700 dark:text-amber-500">
                default +10%, no lo has fijado tú
              </span>
            )
          }
        />
        <Cifra
          etiqueta={p.dentro_del_cap ? "Rampa segura" : "Rampa EXCEDIDA"}
          valor={`${num(p.rampa_pedida ?? p.rampa_aplicada, 2)} / sem`}
          pie={
            p.dentro_del_cap ? (
              <>techo {num(p.cap, 2)} CTL/sem</>
            ) : (
              <span className="text-red-700 dark:text-red-400">
                se pasa {num(p.exceso ?? 0, 2)} del techo {num(p.cap, 2)}
              </span>
            )
          }
        />
      </div>

      {/* Reparto de semanas. */}
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm font-medium text-foreground">
            {semanas} {semanas === 1 ? "semana" : "semanas"} hasta la carrera
          </p>
          <p className="text-xs text-muted-foreground">
            {p.semanas_carga} de carga ({p.semanas_rec} de descarga dentro) ·{" "}
            {p.semanas_descarga} de afinamiento final
          </p>
        </div>

        {p.microciclos.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1">
            {p.microciclos.map((m, i) => {
              const meta = MICROCICLO[m] ?? MICROCICLO.CARGA;
              return (
                <span
                  key={`${m}-${i}`}
                  title={`Semana ${i + 1}: ${meta.larga}`}
                  className={`inline-flex h-7 min-w-7 items-center justify-center rounded border px-1.5 font-mono text-xs ${meta.clase}`}
                >
                  {meta.corta}
                </span>
              );
            })}
            {Array.from({ length: p.semanas_descarga }).map((_, i) => (
              <span
                key={`taper-${i}`}
                title={`Afinamiento, semana ${i + 1}`}
                className="inline-flex h-7 min-w-7 items-center justify-center rounded border border-dashed border-border bg-background px-1.5 font-mono text-xs text-muted-foreground"
              >
                T
              </span>
            ))}
          </div>
        ) : null}

        <p className="mt-1.5 text-[11px] text-muted-foreground">
          C carga · I impacto · R descarga · T afinamiento
        </p>
      </div>

      {/* Ventana del evento. */}
      <div className="rounded-lg border border-border p-4">
        <p className="text-sm font-medium text-foreground">
          La ventana de la carrera
        </p>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <p className="text-xs text-muted-foreground">Afinamiento</p>
            <p className="text-base font-semibold tabular-nums">
              {p.ventana.taper_days} días
            </p>
            {p.ventana.volume_reduction > 0 ? (
              <p className="text-xs text-muted-foreground">
                al {Math.round(p.ventana.volume_reduction * 100)}% del volumen
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                sin recorte (se compite entrenando)
              </p>
            )}
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Recuperación después</p>
            <p className="text-base font-semibold tabular-nums">
              {p.ventana.recovery_days} días
            </p>
            <p className="text-xs text-muted-foreground">sin cargas duras</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">
              Frescura el día de la carrera
            </p>
            {p.ventana.target_tsb ? (
              <>
                <p className="text-base font-semibold tabular-nums">
                  TSB {p.ventana.target_tsb.min} a {p.ventana.target_tsb.max}
                </p>
                {evento.tsb_objetivo_dia_a != null ? (
                  <p className="text-xs text-muted-foreground">
                    tu objetivo: {num(evento.tsb_objetivo_dia_a, 0)}
                  </p>
                ) : null}
              </>
            ) : (
              <p className="text-base font-semibold text-muted-foreground">
                sin objetivo
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Avisos. */}
      {p.avisos.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {p.avisos.map((a) => (
            <li
              key={a.clave}
              className={`rounded-md border px-3 py-2 text-sm ${GRAVEDAD[a.gravedad]}`}
            >
              {a.texto}
              {a.clave === "sin_objetivo" ? (
                <>
                  {" "}
                  {/* El «Ponlo en» va FUERA del enlace: dentro, el rótulo del
                      enlace deja de ser una miga de pan limpia y pasa a ser
                      una frase, que es justo lo que confunde al que lo lee (y
                      lo que hacía que el tramo raíz fuese «Ponlo en
                      Periodizaciones»). El enlace nombra el CAMINO y nada más. */}
                  Ponlo en la ficha del atleta:{" "}
                  <Link href={perfil} className="font-medium underline">
                    {RUTA_EVENTOS}
                  </Link>
                  .
                </>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
