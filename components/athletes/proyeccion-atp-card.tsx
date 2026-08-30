import Link from "next/link";

import type { DatosProyeccionAtp } from "@/lib/planning/fetch-proyeccion-atp";
import type { AvisoProyeccion } from "@/lib/planning/proyeccion-atp";
import type { MicrocycleType } from "@/lib/planning/peak-weeks";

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

function num(n: number, dec = 1): string {
  return (Math.round(n * 10 ** dec) / 10 ** dec)
    .toFixed(dec)
    .replace(".", ",");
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

  if (datos.estado === "sin_evento") {
    return (
      <Hueco titulo="Sin evento al que apuntar">
        Su forma de hoy es{" "}
        <span className="font-medium text-foreground tabular-nums">
          {num(datos.ctl_actual)}
        </span>{" "}
        de CTL, pero no hay ninguna carrera futura en su ficha: sin fecha no hay
        semanas, y sin semanas no hay rampa que calcular. Añádela en{" "}
        <Link href={perfil} className="font-medium text-foreground underline">
          Periodizaciones → Próximos eventos
        </Link>
        .
      </Hueco>
    );
  }

  if (datos.estado === "evento_pasado") {
    return (
      <Hueco titulo="Su última carrera ya pasó">
        El evento más reciente de su ficha es «{datos.evento.nombre}» del{" "}
        {datos.evento.fecha}. Añade el siguiente en{" "}
        <Link href={perfil} className="font-medium text-foreground underline">
          Periodizaciones → Próximos eventos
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
          El pie NOMBRA la serie a propósito. Justo debajo, en esta misma
          pestaña, la tarjeta «Global con proyección» dice «CTL actual 10.6»
          para este mismo atleta y este mismo día. No se contradicen: son dos
          motores con ventanas de calentamiento distintas —esta serie arranca
          90 días atrás (`fetchPmcRange`) y aquella 60
          (`getAthletePmcForecast(…, 60, 60)`)—, y una EWMA de tau 42 días que
          arranca de cero con 60 días de margen todavía va subiendo. El número
          que proyecta el plan es ESTE, porque es el que `recomputePmc`
          persiste en `athletes.current_ctl` y el que lee el motor.
        */}
        <Cifra
          etiqueta="Forma de hoy"
          valor={num(ctl_actual)}
          pie="CTL de la serie global de 90 días"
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
                  <Link href={perfil} className="font-medium underline">
                    Ponlo en Periodizaciones → Próximos eventos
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
