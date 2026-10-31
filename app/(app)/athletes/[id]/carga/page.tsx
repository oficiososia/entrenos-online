import { requireCoachPage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getAthleteThresholds } from "@/lib/actividades/metrics-sql";
import { fitPowerDurationModel } from "@/lib/actividades/power-duration";
import { fetchAthleteZonas, fetchPicosDeTodosLosPeriodos } from "@/lib/carga/coach-queries";
import { ZonesAggregateChart } from "@/components/carga/zones-aggregate-chart";
import { PicosDeLaCarga } from "@/components/carga/picos-de-la-carga";
import { SelectorPeriodoCurva } from "@/components/carga/selector-periodo-curva";
import { SelectorPeriodoPicos } from "@/components/carga/selector-periodo-picos";
import { BarrasSemanales } from "@/components/carga/barras-semanales";
import { barrasSemanales, periodoDeLasBarras } from "@/lib/carga/barras-semanales";
import { leerPeriodosDePicos } from "@/lib/carga/periodo-picos";
import { ConmutadorDeAgrupacion, TablaVolumenes } from "@/components/carga/tabla-volumenes";
import { conservarAlComparar, leerAgrupacion } from "@/lib/carga/volumenes";
import { leerVolumenes } from "@/lib/carga/volumenes-queries";
import { leerPeriodosDeLesion } from "@/lib/athletes/lesiones/lesiones-queries";
import { PowerDurationCurve } from "@/components/carga/power-duration-curve";
import { leerPeriodoCurva, rangoDelPreset, textoDelPeriodo } from "@/lib/carga/periodo-curva";

/**
 * `/athletes/[id]/carga` — la pestaña Carga de la ficha (la cabecera y las
 * pestañas son de `../layout.tsx`).
 *
 * EL PERIODO de la pestaña vive en la URL (`?curva=…`, el nombre se quedó de
 * cuando lo seguía la curva): lo siguen la tabla de volúmenes y el tiempo en
 * zonas. Los PICOS (potencia de bici y ritmo de carrera) tienen los suyos
 * (`?picos=…&picosvs=…`): por defecto el mejor histórico y sin comparar, como
 * pidió el entrenador el 20-oct. El modelo Monod-Scherrer no sigue a ninguno:
 * es el estado de forma de AHORA y se compara con su FTP actual, así que se
 * ajusta siempre sobre los últimos 90 días. Las barras por semana miran
 * siempre el último año (y lo planificado que viene).
 */
export default async function CargaDelAtletaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireCoachPage();
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const toIso = new Date().toISOString().slice(0, 10);
  const base = `/athletes/${id}/carga`;

  const periodoCurva = leerPeriodoCurva(sp, toIso);
  const agrupacion = leerAgrupacion(sp, periodoCurva);
  const rangoModelo = rangoDelPreset("90d", toIso);
  const periodosPicos = leerPeriodosDePicos(sp, toIso);

  const [zonas, picos, thresholds, volumenes, volumenesDelAnio, lesiones] = await Promise.all([
    // El tiempo en zonas sigue al periodo de la pestaña, como la tabla de volúmenes.
    fetchAthleteZonas(supabase, id, { desde: periodoCurva.desde, hasta: periodoCurva.hasta }),
    // UNA lectura para las curvas de picos de TODOS los periodos del selector
    // (cambiar de periodo no vuelve al servidor) y para el modelo.
    fetchPicosDeTodosLosPeriodos(supabase, id, toIso, rangoModelo),
    getAthleteThresholds(supabase, id),
    leerVolumenes(supabase, id, periodoCurva, agrupacion, toIso),
    // Las barras por semana: la MISMA tabla de volúmenes, por semanas, del último año.
    leerVolumenes(supabase, id, periodoDeLasBarras(toIso), "semanas", toIso),
    // Los tramos de sus lesiones: una marca en las semanas que tocan.
    leerPeriodosDeLesion(supabase, id, toIso),
  ]);
  const pdcModel = picos.ok ? fitPowerDurationModel(picos.modelo.puntos) : null;

  return (
    <div className="flex flex-col gap-4">
      <SelectorPeriodoCurva base={base} periodo={periodoCurva} hoy={toIso} conservarAlComparar={conservarAlComparar(sp)} />

      <Card>
        <CardHeader>
          <CardTitle>Volúmenes</CardTitle>
          <CardAction>
            <ConmutadorDeAgrupacion base={base} periodo={periodoCurva} agrupacion={agrupacion} />
          </CardAction>
        </CardHeader>
        <CardContent>
          {!lesiones.ok ? (
            <p role="alert" className="mb-2 text-xs text-destructive">
              {lesiones.error}
            </p>
          ) : null}
          <TablaVolumenes lectura={volumenes} lesiones={lesiones.ok ? lesiones.periodos : undefined} />
        </CardContent>
      </Card>

      {/* Las barras por semana del último año (la «Distance by Week» de TrainingPeaks). */}
      <Card>
        <CardContent>
          {volumenesDelAnio.ok ? (
            <BarrasSemanales datos={barrasSemanales(volumenesDelAnio.tabla, toIso)} />
          ) : (
            <p role="alert" className="text-sm text-destructive">
              No se pudieron leer las sesiones del año: {volumenesDelAnio.error}
            </p>
          )}
        </CardContent>
      </Card>

      {!zonas.ok ? (
        <p role="alert" className="text-sm text-destructive">
          No se pudo leer el tiempo en zonas: {zonas.error}
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {[
            { titulo: "Tiempo en zonas · FC", datos: zonas.fc, metrica: "hr" as const },
            { titulo: "Tiempo en zonas · potencia bici", datos: zonas.potencia, metrica: "power" as const },
          ].map((t) => (
            <Card key={t.metrica}>
              <CardHeader>
                <CardTitle>
                  {t.titulo} · {textoDelPeriodo(periodoCurva, null)}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {t.datos.activitiesIncluded === 0 ? (
                  <p className="text-sm text-muted-foreground">Sin sesiones con zonas en este periodo.</p>
                ) : (
                  <ZonesAggregateChart data={t.datos} metric={t.metrica} />
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* LOS PICOS: sus propios periodos, todos ya calculados: cambiar de periodo es al momento. */}
      {picos.ok ? (
        <PicosDeLaCarga base={base} sp={sp} hoy={toIso} porPeriodo={picos.porPeriodo} />
      ) : (
        <>
          <SelectorPeriodoPicos base={base} sp={sp} periodos={periodosPicos} />
          <p role="alert" className="text-sm text-destructive">
            No se pudieron leer las sesiones: {picos.error}
          </p>
        </>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Modelo de potencia (Monod-Scherrer, 90 días)</CardTitle>
        </CardHeader>
        <CardContent>
          {picos.ok ? (
            <PowerDurationCurve mmp={picos.modelo.puntos} model={pdcModel} currentFtp={thresholds.ftpWatts} />
          ) : (
            <p role="alert" className="text-sm text-destructive">
              No se pudieron leer las salidas: {picos.error}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
