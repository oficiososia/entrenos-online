import type {
  PmcCoverage,
  PmcCurrentSeries,
  PmcDayRow,
  PmcRangeOutput,
  PmcSeriesKey,
} from "@/app/(app)/athletes/[id]/pmc-actions";
import { formatNumber } from "@/lib/format";
import { MIN_DIAS_CON_CARGA_PARA_VEREDICTO } from "@/lib/planning/pmc";

/**
 * PMC por disciplina — cuatro series (global, natación, ciclismo, carrera).
 *
 * Para un triatleta la pregunta no es «¿estoy cansado?» sino «¿DE QUÉ?». Una
 * sola curva agregada no la contesta: 300 TSS de bici y 300 de carrera dan el
 * mismo punto y piden decisiones opuestas.
 *
 * REGLA DURA de esta pantalla: una disciplina sin materia prima NO se dibuja.
 * CTL=0/ATL=0 dan TSB=0, y un TSB=0 pintado junto a los demás se lee como
 * «fresco, puede cargar» cuando lo cierto es «no tengo ni idea, nadie ha
 * medido». Por eso cada serie declara su cobertura y las vacías salen como
 * hueco de medición, sin número y sin línea.
 */

const ETIQUETA: Record<PmcSeriesKey, string> = {
  global: "Global",
  nat: "Natación",
  cic: "Ciclismo",
  car: "Carrera",
};

/** discipline_id de `disciplines`: 1=nat, 2=cic, 3=car; null = global. */
const DISCIPLINE_ID: Record<PmcSeriesKey, number | null> = {
  global: null,
  nat: 1,
  cic: 2,
  car: 3,
};

/**
 * Mínimo de días con carga para que una curva EWMA signifique algo. Por debajo
 * de esto la serie existe pero es una anécdota: se muestra el aviso y el dato
 * crudo, nunca un veredicto de frescura.
 *
 * Esto era un `const` local con el 7 dentro. Desde 2026-09-21 el MISMO criterio
 * decide si el último punto de esta curva —que es lo que se escribe en
 * `athletes.current_ctl`— puede ANCLAR la proyección de un plan
 * (`resolveStartCtl`), así que el número se mudó a `lib/planning/pmc.ts` y aquí
 * se importa: dos copias del mismo umbral en dos ficheros es exactamente el
 * diccionario suelto que este repo no admite.
 */
const MIN_DIAS_PARA_VEREDICTO = MIN_DIAS_CON_CARGA_PARA_VEREDICTO;

/**
 * Un decimal, y con COMA. Esto escribía `.toFixed(1)` — punto inglés— y por eso
 * la pestaña ponía «15.8» a sesenta píxeles del «15,8» que la tarjeta ATP de
 * arriba escribe con coma. Nueve cifras en esta pantalla, medidas.
 * `formatNumber` es la fuente única (`lib/format.ts`); su nota explica por qué
 * los cuatro dígitos no llevan punto de millar y por qué eso NO se "arregla".
 */
function fmt(n: number): string {
  return formatNumber(n, 1);
}

/** Veredicto de frescura. Solo se llama con cobertura suficiente. */
function veredictoTsb(tsb: number): { texto: string; clase: string } {
  if (tsb > 15) return { texto: "Muy fresco", clase: "text-emerald-600" };
  if (tsb > 5) return { texto: "Fresco", clase: "text-emerald-600" };
  if (tsb >= -10) return { texto: "En carga", clase: "text-foreground" };
  if (tsb >= -25) return { texto: "Fatigado", clase: "text-amber-600" };
  return { texto: "Muy fatigado", clase: "text-red-600" };
}

/** Sparkline CTL (forma) vs ATL (fatiga). */
function Sparkline({ rows }: { rows: PmcDayRow[] }) {
  if (rows.length < 2) return null;
  const W = 260;
  const H = 56;
  const pad = 3;
  const max = Math.max(
    1,
    ...rows.map((r) => Math.max(r.ctl, r.atl)),
  );
  const x = (i: number) => pad + (i * (W - pad * 2)) / (rows.length - 1);
  const y = (v: number) => H - pad - (v / max) * (H - pad * 2);
  const path = (pick: (r: PmcDayRow) => number) =>
    rows.map((r, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(pick(r))}`).join(" ");

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="mt-3 h-14 w-full text-muted-foreground"
      preserveAspectRatio="none"
      role="img"
      aria-label="Evolución de forma (CTL) y fatiga (ATL)"
    >
      <path d={path((r) => r.ctl)} fill="none" stroke="var(--primary)" strokeWidth="1.75" />
      <path
        d={path((r) => r.atl)}
        fill="none"
        stroke="#ef4444"
        strokeWidth="1.25"
        strokeDasharray="3 2"
      />
    </svg>
  );
}

function TarjetaSerie({
  serie,
  current,
  cobertura,
  rows,
}: {
  serie: PmcSeriesKey;
  current: PmcCurrentSeries;
  cobertura: PmcCoverage;
  rows: PmcDayRow[];
}) {
  const sinDatos = cobertura.dias_con_carga === 0;
  const escaso =
    !sinDatos && cobertura.dias_con_carga < MIN_DIAS_PARA_VEREDICTO;

  return (
    <div className="rounded-lg border border-border p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="text-sm font-semibold">{ETIQUETA[serie]}</h4>
        <span className="text-xs text-muted-foreground">
          {cobertura.dias_con_carga}/{cobertura.dias_rango} días con carga
        </span>
      </div>

      {sinDatos ? (
        /* Hueco de medición: ni cifras ni curva. Un 0 aquí mentiría. */
        <div className="mt-3 rounded-md border border-dashed border-border bg-muted/30 p-3">
          <p className="text-sm font-medium text-muted-foreground">
            Sin datos en el rango
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            No hay ninguna sesión medida ni corregida de{" "}
            {ETIQUETA[serie].toLowerCase()}. No se muestra forma ni frescura:
            no es que esté descansado, es que no está medido.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div>
              <p className="text-xs text-muted-foreground">Forma (CTL)</p>
              <p className="text-lg font-semibold tabular-nums">
                {fmt(current.ctl)}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Fatiga (ATL)</p>
              <p className="text-lg font-semibold tabular-nums">
                {fmt(current.atl)}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Frescura (TSB)</p>
              <p className="text-lg font-semibold tabular-nums">
                {fmt(current.tsb)}
              </p>
            </div>
          </div>

          {escaso ? (
            <p className="mt-2 rounded-md bg-amber-500/10 px-2 py-1.5 text-xs text-amber-700 dark:text-amber-500">
              Solo {cobertura.dias_con_carga}{" "}
              {cobertura.dias_con_carga === 1 ? "día" : "días"} con carga en{" "}
              {cobertura.dias_rango}: la curva existe pero no sostiene un
              veredicto de frescura.
              {cobertura.ultimo_dia_con_carga
                ? ` Último: ${cobertura.ultimo_dia_con_carga}.`
                : ""}
            </p>
          ) : (
            <p className="mt-2 text-xs">
              <span className={veredictoTsb(current.tsb).clase}>
                {veredictoTsb(current.tsb).texto}
              </span>
              <span className="text-muted-foreground">
                {" "}
                {/* Entero, así que no hay coma decimal en juego — pero un
                    acumulado de cinco cifras necesita el punto de millar
                    («21.556»), y de cuatro NO lo lleva a propósito («1490»):
                    es el `minimumGroupingDigits` de es-ES. Ver `formatNumber`. */}
                · {formatNumber(cobertura.tss_total)} TSS acumulados
              </span>
            </p>
          )}

          <Sparkline rows={rows} />
        </>
      )}
    </div>
  );
}

export function PmcPorDisciplina({ pmc }: { pmc: PmcRangeOutput | null }) {
  if (!pmc || pmc.days.length === 0) {
    return (
      <div className="rounded-md border border-border bg-muted/30 p-6 text-center text-sm text-muted-foreground">
        Todavía no se ha calculado el PMC por disciplina de este atleta. Pulsa
        «Recalcular» para construirlo desde las actividades sincronizadas y las
        correcciones de TSS.
      </div>
    );
  }

  const orden: PmcSeriesKey[] = ["global", "nat", "cic", "car"];
  const porSerie = new Map<PmcSeriesKey, PmcDayRow[]>();
  for (const k of orden) porSerie.set(k, []);
  for (const row of pmc.days) {
    const key = orden.find((k) => DISCIPLINE_ID[k] === row.discipline_id);
    if (key) porSerie.get(key)!.push(row);
  }

  const vacias = orden.filter(
    (k) => k !== "global" && pmc.coverage[k].dias_con_carga === 0,
  );

  // Fecha del ÚLTIMO snapshot guardado: es la que fecha las cifras de arriba.
  // `pmc.days` viene ordenado ASC por `snapshot_date` desde `fetchPmcRange`.
  const ultimoSnapshot = pmc.days[pmc.days.length - 1]?.date ?? null;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {orden.map((k) => (
          <TarjetaSerie
            key={k}
            serie={k}
            current={pmc.current[k]}
            cobertura={pmc.coverage[k]}
            rows={porSerie.get(k) ?? []}
          />
        ))}
      </div>

      {vacias.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {vacias.length === 1 ? "Falta" : "Faltan"}{" "}
          {vacias.map((k) => ETIQUETA[k].toLowerCase()).join(" y ")} por medir.
          La serie global solo suma lo que hay, así que léela como carga
          parcial, no como la carga total del atleta.
        </p>
      )}

      {/* PROCEDENCIA. Estas cifras NO se recalculan al abrir la pantalla: son
          el último snapshot guardado en `athlete_performance_history`. Sin
          decirlo, un CTL de hace tres semanas se lee como el de hoy — y encima
          no cuadra con el que «Global con proyección» recalcula en vivo ahí
          abajo. Que cada panel diga qué está contestando es la diferencia
          entre dos cifras distintas y dos cifras sospechosas. */}
      <p className="text-xs text-muted-foreground">
        Forma (CTL) y fatiga (ATL) son medias exponenciales de τ=42 d y τ=7 d.
        El gimnasio no entra en el PMC.
        {ultimoSnapshot ? (
          <>
            {" "}
            Cifras del <strong className="font-medium">PMC guardado</strong> a{" "}
            {ultimoSnapshot} — incluyen las correcciones a mano del entrenador.
            Para refrescarlas, «Recalcular PMC» ahí abajo.
          </>
        ) : null}
      </p>
    </div>
  );
}
