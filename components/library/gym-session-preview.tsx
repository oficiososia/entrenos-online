"use client";

/**
 * gym-session-preview.tsx — «La sesión que sale».
 *
 * NO ESCRIBE NADA. Es `buildStrengthSession` compuesto en vivo para que el
 * entrenador vea lo que se va a prescribir ANTES de prescribirlo. El motor
 * existe desde 2026-08-07 y hasta hoy no se veía en ninguna pantalla: su único
 * llamante está en periodización, y el botón que prescribe sigue estando allí.
 *
 * A la derecha, el reparto: `lib/periodization/doctrina-gimnasio.ts` son 434
 * líneas con sus citas de las que hoy solo asoman DOS etiquetas de aviso en
 * `/periodization/[id]`. Aquí se leen enteras, con su procedencia — y lo que
 * está marcado como PROPUESTA se dice que lo es. Los valores los calibra él;
 * esta pantalla los expone, no los elige.
 */

import * as React from "react";
import { AlertTriangle, Info } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  STRENGTH_PATTERN_LABELS,
  STRENGTH_PHASE_LABELS,
  type StrengthPattern,
  type StrengthPhase,
} from "@/lib/strength/catalog";
import { type VistaGimnasio } from "@/lib/strength/gym-screen";
import {
  GYM_MINIMO_POR_FASE,
  GYM_SESIONES_POR_FASE,
  GYM_TOPE_ABSOLUTO,
  GYM_TOPE_POR_HORAS,
  INTENSIDAD_MINIMA_PCT_1RM,
  RECORTE_HORAS_MAX,
  RECORTE_HORAS_MIN,
  SEPARACION_MINIMA_H,
  SEPARACION_PREFERIDA_H,
  ZONA_MAX_COMPARTIBLE_CON_FUERZA,
  sesionesDeGymPorSemana,
  topeGymPorHoras,
} from "@/lib/periodization/doctrina-gimnasio";
import type { PlanPhase } from "@/lib/periodization/discipline-volume";
import type { Contado, GymAtletas } from "@/app/(app)/library/gym-catalog-actions";

const FASE_PLAN_LABEL: Record<PlanPhase, string> = {
  base: "Base",
  build: "Construcción",
  peak: "Pico",
  taper: "Afinamiento",
  maintenance: "Mantenimiento",
  transition: "Transición",
};

export function GymSessionPreview({
  vista,
  phase,
  atletas,
}: {
  vista: VistaGimnasio;
  phase: StrengthPhase;
  atletas: Contado<GymAtletas>;
}) {
  const [fasePlan, setFasePlan] = React.useState<PlanPhase>("base");
  const [horas, setHoras] = React.useState(8);

  const patronDeItem = new Map<string, StrengthPattern>();
  for (const g of vista.grupos) {
    for (const f of g.filas) patronDeItem.set(f.ex.code, g.pattern as StrengthPattern);
  }

  const principal = vista.sesion.find((i) => i.principal);
  const masPesados = vista.grupos
    .flatMap((g) => g.filas)
    .filter((f) => f.masPesadoQueElPrincipal);

  const porFase = GYM_SESIONES_POR_FASE[fasePlan];
  const porHoras = topeGymPorHoras(horas);
  const resultado = sesionesDeGymPorSemana({
    horasSemanales: horas,
    fase: fasePlan,
    incluyeGym: true,
  });
  const suelo = GYM_MINIMO_POR_FASE[fasePlan];

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
      {/* ── LA SESIÓN ────────────────────────────────────────────────── */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h3 className="text-sm font-medium">
            {STRENGTH_PHASE_LABELS[phase]} ·{" "}
            {vista.sesion.length === 1 ? "1 ejercicio" : `${vista.sesion.length} ejercicios`}
          </h3>
          <span className="text-xs text-muted-foreground">
            {vista.patronesDeLaFase
              .map((p) => STRENGTH_PATTERN_LABELS[p].toLowerCase())
              .join(" · ")}
            , en este orden
          </span>
          <Badge variant="outline" className="ml-auto">
            Solo lectura
          </Badge>
        </div>

        {vista.sesion.length === 0 ? (
          <p className="rounded-lg border border-amber-500/45 bg-amber-500/[0.07] p-4 text-sm leading-relaxed">
            Con este material la sesión sale <span className="font-medium">vacía</span>: ninguno de
            los patrones que pide {STRENGTH_PHASE_LABELS[phase].toLowerCase()} tiene un ejercicio
            elegible. No es un fallo de lectura — el catálogo está ahí y el filtro de material lo
            deja fuera entero.
          </p>
        ) : (
          <ol className="flex flex-col divide-y rounded-lg border">
            {vista.sesion.map((item) => {
              const pat = patronDeItem.get(item.exerciseCode);
              const fila = vista.grupos
                .flatMap((g) => g.filas)
                .find((f) => f.ex.code === item.exerciseCode);
              const pesaMas = fila?.masPesadoQueElPrincipal === true;
              return (
                <li key={item.exerciseCode} className="flex items-start gap-3 px-3 py-2.5">
                  <span className="mt-0.5 w-5 shrink-0 text-center text-xs tabular-nums text-muted-foreground">
                    {item.ord}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{item.name}</span>
                      {item.principal ? <Badge>Principal</Badge> : null}
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                      {pat != null ? STRENGTH_PATTERN_LABELS[pat].toLowerCase() : "—"} ·{" "}
                      {item.regimen !== "carga"
                        ? `va por ${item.regimen}, no lleva %`
                        : vista.peldano.pct1rm === item.pct1rm
                          ? "toma la escalera medida del entrenador"
                          : vista.bandaAccesorios != null && item.pct1rm === vista.bandaAccesorios.max
                            ? `toma la banda doctrinal de la fase (${vista.bandaAccesorios.min}-${vista.bandaAccesorios.max} %), por arriba`
                            : "dosis de la fase"}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <span className="font-mono text-xs tabular-nums">
                        {fila?.dosis?.texto ?? "—"}
                      </span>
                      {pesaMas ? (
                        <span
                          className="inline-flex size-4 items-center justify-center rounded-full bg-amber-500 text-[10px] font-bold text-black"
                          title="Más pesado que el principal"
                          aria-label="Más pesado que el principal"
                        >
                          !
                        </span>
                      ) : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}

        {vista.sesion.length > 0 ? (
          <div className="rounded-lg border bg-muted/30 px-3 py-2.5">
            <p className="text-xs text-muted-foreground">Así la escribiría él</p>
            <p className="mt-1 font-mono text-sm tabular-nums">{vista.titulo}</p>
            <p className="mt-0.5 text-sm leading-relaxed">{vista.descripcion}</p>
          </div>
        ) : null}

        {vista.patronesSinLlenar.length > 0 ? (
          <p className="text-xs leading-relaxed text-amber-600 dark:text-amber-400">
            Esta fase pide {vista.patronesDeLaFase.length} patrones y solo llena{" "}
            {vista.sesion.length}: falta{" "}
            {vista.patronesSinLlenar
              .map((p) => STRENGTH_PATTERN_LABELS[p].toLowerCase())
              .join(", ")}
            . Hoy la sesión sale corta sin decirlo.
          </p>
        ) : null}

        <p className="text-xs leading-relaxed text-muted-foreground">
          La sesión siguiente de la semana rota el principal: no se hace sentadilla pesada dos días
          seguidos. Cambia «sesión de la semana» arriba para verla.
        </p>

        {/* El choque de las dos fuentes de %1RM */}
        {masPesados.length > 0 && principal?.pct1rm != null ? (
          <div className="rounded-lg border border-amber-500/45 bg-amber-500/[0.07] p-4">
            <div className="mb-1.5 flex items-center gap-2 text-sm font-medium text-amber-600 dark:text-amber-400">
              <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
              El accesorio sale más pesado que el principal
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">
              El principal toma la <span className="text-foreground">escalera medida</span> (
              {vista.peldano.pct1rm} % esta semana) y el accesorio toma el{" "}
              <span className="text-foreground">techo de la banda doctrinal</span> de la fase (
              {vista.bandaAccesorios?.max} %). Aquí sale{" "}
              {masPesados.map((f) => `${f.ex.name} al ${f.dosis?.pct1rm} %`).join(", ")} detrás de{" "}
              {principal.name} al {principal.pct1rm} %.
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              Ninguna de las dos fuentes está mal por separado. Lo que nadie ha decidido es qué pasa
              cuando se ven en la misma sesión —{" "}
              <span className="text-foreground">es una decisión suya</span>, no un fallo que se
              arregle aquí.
            </p>
          </div>
        ) : null}

        {/* El suelo de intensidad que se calcula, se enseña y no se aplica */}
        {vista.peldano.pct1rm < INTENSIDAD_MINIMA_PCT_1RM ? (
          <div className="rounded-lg border p-4">
            <div className="mb-1.5 flex items-center gap-2 text-sm font-medium">
              <Info className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              Este peldaño va por debajo del suelo de intensidad
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">
              La doctrina fija el suelo en{" "}
              <span className="text-foreground">{INTENSIDAD_MINIMA_PCT_1RM} % de 1RM</span>{" "}
              (Llanos-Lagos 2024: entre 40 y 79 % no hay efecto significativo), y el aviso del plan
              lo dice como absoluto: «no bajes la carga». Pero la escalera medida arranca en{" "}
              {vista.peldano.pct1rm} % — esta semana prescribe por debajo del suelo que ella misma
              enuncia.
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              Puede ser deliberado (rampa de adaptación) y no está escrito en ningún sitio.{" "}
              <span className="text-foreground">Es una pregunta para él</span>: ¿la rampa es la
              excepción, o el suelo hay que revisarlo?
            </p>
          </div>
        ) : null}

        <p className="text-xs leading-relaxed text-muted-foreground">
          <span className="text-foreground">Ningún kilo.</span> El <code>%1RM</code> es un
          porcentaje de un 1RM que la app no guarda en ninguna parte: no hay tabla, ni columna, ni
          pantalla donde medirlo. Mientras no la haya, aquí solo se muestra el porcentaje.
        </p>
      </section>

      {/* ── EL REPARTO ───────────────────────────────────────────────── */}
      <section className="flex flex-col gap-4">
        <div className="rounded-lg border p-4">
          <h3 className="mb-1 text-sm font-medium">Cuántos días de gimnasio</h3>
          <p className="mb-3 text-xs leading-relaxed text-muted-foreground">
            Dos diales, y manda el más bajo. Nunca más de {GYM_TOPE_ABSOLUTO}, nunca menos de{" "}
            {suelo} mientras el atleta haga gimnasio.
          </p>

          <div className="flex flex-col gap-2">
            <label className="flex items-center justify-between gap-2 text-xs">
              <span className="text-muted-foreground">Por la fase del plan</span>
              <span className="flex items-center gap-2">
                <select
                  value={fasePlan}
                  onChange={(e) => setFasePlan(e.target.value as PlanPhase)}
                  className="h-7 rounded-md border bg-background px-2 text-xs"
                >
                  {(Object.keys(FASE_PLAN_LABEL) as PlanPhase[]).map((f) => (
                    <option key={f} value={f}>
                      {FASE_PLAN_LABEL[f]}
                    </option>
                  ))}
                </select>
                <span className="w-6 text-right text-sm font-medium tabular-nums">{porFase}</span>
              </span>
            </label>

            <label className="flex items-center justify-between gap-2 text-xs">
              <span className="text-muted-foreground">Por las horas semanales</span>
              <span className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={30}
                  step={0.5}
                  value={horas}
                  onChange={(e) => setHoras(Number(e.target.value))}
                  className="h-7 w-20 rounded-md border bg-background px-2 text-xs tabular-nums"
                  aria-label="Horas semanales del atleta"
                />
                <span className="w-6 text-right text-sm font-medium tabular-nums">{porHoras}</span>
              </span>
            </label>

            <div className="mt-1 flex items-center justify-between border-t pt-2 text-sm">
              <span className="text-muted-foreground">Esta semana, entonces</span>
              <span className="text-lg font-semibold tabular-nums">{resultado}</span>
            </div>
          </div>

          <p className="mt-3 rounded-md border border-amber-500/40 bg-amber-500/[0.07] p-2.5 text-[11px] leading-relaxed text-muted-foreground">
            <span className="text-amber-600 dark:text-amber-400">Sin confirmar por él.</span> Los
            cortes de horas —
            {GYM_TOPE_POR_HORAS.filter((e) => e.horasMin > 0)
              .map((e) => `${e.horasMin} h → ${e.sesiones} días`)
              .join(", ")}
            , por debajo {GYM_TOPE_POR_HORAS[GYM_TOPE_POR_HORAS.length - 1]!.sesiones}— están
            marcados en el código como <code>[PROPUESTA]</code>. Salieron de su «con poco tiempo, 2
            sesiones ya dan beneficio» más el coste en tiempo de una sesión, no de ningún ensayo.
            Para cambiarlos hay un solo sitio: <code>GYM_TOPE_POR_HORAS</code> en{" "}
            <code>lib/periodization/doctrina-gimnasio.ts</code>.
          </p>
        </div>

        <div className="rounded-lg border p-4">
          <h3 className="mb-1 text-sm font-medium">Si no caben, quién cede</h3>
          <p className="mb-2.5 text-xs leading-relaxed text-muted-foreground">
            En este orden, y no en otro. La frecuencia de resistencia es lo último que se toca.
          </p>
          <ol className="flex flex-col gap-2 text-xs leading-relaxed">
            <li className="flex gap-2">
              <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] tabular-nums">
                1
              </span>
              <span className="text-muted-foreground">
                <span className="text-foreground">La fuerza comparte día</span> con una sesión
                suave, hasta Z{ZONA_MAX_COMPARTIBLE_CON_FUERZA}, separadas {SEPARACION_MINIMA_H} h
                como mínimo y {SEPARACION_PREFERIDA_H} mejor. La resistencia va primero.
              </span>
            </li>
            <li className="flex gap-2">
              <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] tabular-nums">
                2
              </span>
              <span className="text-muted-foreground">
                <span className="text-foreground">Se recorta el gimnasio</span> hasta {suelo} día,
                repartiendo el volumen que falta en las que quedan. No se baja la carga.
              </span>
            </li>
            <li className="flex gap-2">
              <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] tabular-nums">
                3
              </span>
              <span className="text-muted-foreground">
                <span className="text-foreground">Se recortan horas</span> de resistencia, entre un{" "}
                {Math.round(RECORTE_HORAS_MIN * 100)} % y un {Math.round(RECORTE_HORAS_MAX * 100)} %,
                sin tocar la intensidad.
              </span>
            </li>
            <li className="flex gap-2">
              <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] tabular-nums">
                4
              </span>
              <span className="text-muted-foreground">
                <span className="text-foreground">Solo entonces</span> baja la frecuencia de
                resistencia, y con aviso.
              </span>
            </li>
          </ol>
        </div>

        <div className="rounded-lg border p-4">
          <h3 className="mb-1.5 text-sm font-medium">Lo que la app no sabe de tus atletas</h3>
          {atletas.ok ? (
            <>
              <p className="text-xs leading-relaxed text-muted-foreground">
                De <span className="text-foreground tabular-nums">{atletas.valor.total}</span>{" "}
                atletas,{" "}
                <span className="text-foreground tabular-nums">{atletas.valor.conGimnasio}</span>{" "}
                {atletas.valor.conGimnasio === 1 ? "tiene" : "tienen"} el gimnasio activado y{" "}
                <span className="text-foreground tabular-nums">
                  {atletas.valor.conMaterialDeclarado}
                </span>{" "}
                {atletas.valor.conMaterialDeclarado === 1 ? "tiene" : "tienen"} material declarado.
                El peso corporal lo sabe de{" "}
                <span className="text-foreground tabular-nums">{atletas.valor.conPeso}</span>.
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                Cuando no hay material declarado el motor{" "}
                <span className="text-foreground">asume gimnasio completo</span> y prescribe barra y
                sentadilla trasera — a gente de la que no sabe si tiene barra. Es una decisión
                documentada (no vaciar de golpe las asignaciones existentes), pero nadie la ve.
              </p>
            </>
          ) : (
            <p className="rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-xs leading-relaxed text-destructive">
              No se ha podido leer la lista de atletas. {atletas.motivo} No es que no haya ninguno:
              es que no lo sabemos.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
