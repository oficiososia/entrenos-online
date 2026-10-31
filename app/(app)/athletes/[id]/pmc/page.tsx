import { requireCoachPage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getAthletePmcCompleto } from "@/lib/actividades/metrics-sql";
import { CTL_WARMUP_DAYS } from "@/lib/actividades/metrics";
import { PmcChart } from "@/components/carga/pmc-chart";
import { PmcCompeticiones } from "@/components/carga/pmc-competiciones";
import { leerCargaAlrededorDeCarreras } from "@/lib/carreras/carga-alrededor-queries";
import { PmcPorDisciplina } from "@/components/athletes/pmc-por-disciplina";
import { PmcTssPanel } from "@/components/athletes/pmc-tss-panel";
import { ProyeccionAtpCard } from "@/components/athletes/proyeccion-atp-card";
import { anclaDe, formaDeHoyDeLaSerie } from "@/lib/periodization/ctl-de-hoy";
import { leerPrevisionDelPmc } from "@/lib/periodization/prevision-del-pmc-queries";
import { pmcRangoDelCompleto } from "@/lib/planning/pmc-rango";
import { fetchProyeccionAtp } from "@/lib/planning/fetch-proyeccion-atp";
import { fetchAssignmentsParaTss } from "@/app/(app)/athletes/[id]/pmc-actions";
import { shiftIso } from "@/lib/periodization/utils";
import { leerPeriodosDeLesion } from "@/lib/athletes/lesiones/lesiones-queries";

/** Días de plan que proyecta hacia delante «Global con proyección». */
const PROYECCION_DIAS = 60;

/**
 * `/athletes/[id]/pmc` — la pestaña PMC de la ficha (la cabecera y las
 * pestañas son de `../layout.tsx`).
 *
 * Dos vistas que NO son la misma y por eso conviven: «Carga por disciplina»
 * contesta «¿cansado DE QUÉ?» con cuatro series independientes, y «Global con
 * proyección» proyecta a futuro contra el plan. Las dos salen del MISMO cálculo
 * al vuelo (`getAthletePmcCompleto`, `lib/actividades/metrics-sql.ts`: misma
 * carga, misma EWMA, mismo arranque), así que su CTL de hoy es el mismo número
 * —y el mismo que ven el motor y la app del atleta—.
 *
 * Arriba, «Qué pide su próxima carrera» (el ATP de TrainingPeaks): va aquí y
 * no en el alta de plan porque es el único sitio donde el CTL de partida se ve
 * junto a la serie que lo sostiene. El cálculo vive puro en
 * `lib/planning/proyeccion-atp.ts`.
 */
export default async function PmcDelAtletaPage({ params }: { params: Promise<{ id: string }> }) {
  await requireCoachPage();
  const { id } = await params;
  const supabase = await createClient();
  const toIso = new Date().toISOString().slice(0, 10);
  // El PMC por disciplina mira 90 días: CTL tiene tau=42 d y con 8 semanas
  // la serie todavía está calentando.
  const pmcFromIso = shiftIso(toIso, -90);

  // EL PMC, UNA vez para toda la pestaña: las series, la previsión, su ancla y
  // la proyección ATP salen de este cálculo. `null` = la carga no se pudo
  // leer: cada panel lo dice.
  const pmcCompletoPromise = getAthletePmcCompleto(supabase, id);

  const [pmc, pmcPorDisciplina, assignmentsTss, proyeccionAtp, cargaDeCarreras, lesiones] = await Promise.all([
    // Se pintan `CTL_WARMUP_DAYS` días; el cálculo arranca siempre en
    // `PMC_ARRANQUE_DIAS` (ver `lib/actividades/metrics.ts`), pinte lo que pinte.
    // La previsión proyecta con la carga del plan —la misma de la Foto y el
    // mapa— y lo puesto en cualquier plan después (`leerPrevisionDelPmc`).
    pmcCompletoPromise.then((pmcCompleto) =>
      leerPrevisionDelPmc(supabase, id, {
        pmc: pmcCompleto,
        hoy: toIso,
        diasReales: CTL_WARMUP_DAYS,
        diasPrevistos: PROYECCION_DIAS,
      }),
    ),
    pmcCompletoPromise.then((pmcCompleto) => (pmcCompleto ? pmcRangoDelCompleto(pmcCompleto, pmcFromIso, toIso) : null)),
    fetchAssignmentsParaTss({ athleteId: id, fromDate: pmcFromIso, toDate: toIso }),
    // El CTL de partida, de la misma serie y con la misma compuerta. Una
    // lectura fallida es un error dicho, no un «sin CTL».
    pmcCompletoPromise.then((pmcCompleto) => {
      const hoy = formaDeHoyDeLaSerie(pmcCompleto);
      return hoy.estado === "error"
        ? ({ estado: "error", mensaje: hoy.mensaje } as const)
        : fetchProyeccionAtp(supabase, id, toIso, anclaDe(hoy)?.ctl ?? null);
    }),
    // Sus carreras sobre la curva y la carga de cada periodo: la MISMA serie
    // del PMC (si alguna carrera es más vieja que lo que calienta el arranque
    // único, la serie arranca antes).
    pmcCompletoPromise.then((pmcCompleto) => leerCargaAlrededorDeCarreras(supabase, id, toIso, pmcCompleto)),
    // Los tramos de sus lesiones por etapa: una banda sobre la curva.
    leerPeriodosDeLesion(supabase, id, toIso),
  ]);
  const periodosDeLesion = lesiones.ok ? lesiones.periodos : [];

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Qué pide su próxima carrera</CardTitle>
        </CardHeader>
        <CardContent>
          <ProyeccionAtpCard datos={proyeccionAtp} athleteId={id} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Carga por disciplina</CardTitle>
        </CardHeader>
        <CardContent>
          <PmcPorDisciplina pmc={pmcPorDisciplina} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Global con proyección</CardTitle>
        </CardHeader>
        <CardContent>
          {/* Lo que la previsión no pudo leer, dicho: nunca una línea vacía ni otra carga en silencio. */}
          {pmc.estado === "error" ? (
            <p role="alert" className="mb-2 text-sm text-destructive">
              Previsión no disponible: {pmc.mensaje}
            </p>
          ) : pmc.estado === "sin_ancla" ? (
            <p className="mb-2 text-sm text-muted-foreground">Sin previsión: CTL de partida desconocido.</p>
          ) : null}
          {pmc.avisos.length > 0 ? (
            <p role="alert" className="mb-2 text-sm text-amber-700 dark:text-amber-400">
              Previsión a medias: {pmc.avisos.join(" · ")}
            </p>
          ) : null}
          {!lesiones.ok ? (
            <p role="alert" className="mb-2 text-sm text-destructive">
              {lesiones.error}
            </p>
          ) : null}
          <PmcChart points={pmc.historical} forecast={pmc.forecast} variant="full" lesiones={periodosDeLesion} />
        </CardContent>
      </Card>

      {!cargaDeCarreras.ok ? (
        <p role="alert" className="text-sm text-destructive">
          No se pudieron leer las carreras y su carga: {cargaDeCarreras.error}
        </p>
      ) : cargaDeCarreras.periodos.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Carreras</CardTitle>
          </CardHeader>
          <CardContent>
            <PmcCompeticiones puntos={cargaDeCarreras.puntos} periodos={cargaDeCarreras.periodos} lesiones={periodosDeLesion} />
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>TSS real</CardTitle>
        </CardHeader>
        <CardContent>
          <PmcTssPanel fromDate={pmcFromIso} toDate={toIso} assignments={assignmentsTss} />
        </CardContent>
      </Card>
    </div>
  );
}
