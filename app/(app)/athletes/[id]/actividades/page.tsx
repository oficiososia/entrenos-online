import { requireCoachPage } from "@/lib/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  fetchAssignmentsByIds,
  fetchAthleteAssignmentsRange,
  fetchAthleteRecentActivities,
} from "@/lib/carga/coach-queries";
import { ActivitiesTable } from "@/components/carga/activities-table";
import { computeVerdict, type Verdict } from "@/lib/actividades/match";
import { sportToDiscipline } from "@/lib/actividades/discipline";
import { shiftIso } from "@/lib/periodization/utils";
import type { WorkoutStructure } from "@/lib/workouts/structure";
import type { DisciplineCode } from "@/lib/workouts/stringify";

/**
 * `/athletes/[id]/actividades` — la pestaña Actividades de la ficha (la
 * cabecera y las pestañas son de `../layout.tsx`): sus últimas 30, con la
 * sesión del plan con que se emparejó cada una y su veredicto.
 */
export default async function ActividadesDelAtletaPage({ params }: { params: Promise<{ id: string }> }) {
  await requireCoachPage();
  const { id } = await params;
  const toIso = new Date().toISOString().slice(0, 10);
  // Las sesiones del plan de las últimas 8 semanas: de ellas sale el veredicto.
  const fromIso = shiftIso(toIso, -8 * 7);

  const [assignments, { recentActivities, assignmentsMap }] = await Promise.all([
    fetchAthleteAssignmentsRange(id, fromIso, toIso),
    // Las últimas 30 y, encadenadas a ellas, las sesiones del plan con que se emparejaron.
    fetchAthleteRecentActivities(id, 30).then(async (recentActivities) => ({
      recentActivities,
      assignmentsMap: await fetchAssignmentsByIds(
        Array.from(new Set(recentActivities.map((a) => a.matched_assignment_id).filter((x): x is string => !!x))),
      ),
    })),
  ]);

  const assignmentsById: Record<string, { title: string; scheduled_date: string }> = {};
  for (const [k, v] of assignmentsMap.entries()) assignmentsById[k] = v;

  const planByAssignmentId = new Map<string, { structure: WorkoutStructure | null; discipline: DisciplineCode | null }>();
  for (const a of assignments) planByAssignmentId.set(a.id, { structure: a.structure, discipline: a.discipline_code });

  const verdicts: Record<string, Verdict | null> = {};
  for (const a of recentActivities) {
    const plan = a.matched_assignment_id ? planByAssignmentId.get(a.matched_assignment_id) : undefined;
    verdicts[a.id] = plan
      ? computeVerdict({
          expectedStructure: plan.structure,
          expectedDiscipline: plan.discipline,
          actualDiscipline: sportToDiscipline(a.sport_type),
          hrZoneBuckets: a.hr_zone_buckets ?? null,
          actualMovingTime: a.moving_time_s,
        })
      : null;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Últimas 30 actividades</CardTitle>
      </CardHeader>
      <CardContent>
        <ActivitiesTable
          athleteId={id}
          activities={recentActivities}
          assignmentsById={assignmentsById}
          verdicts={verdicts}
        />
      </CardContent>
    </Card>
  );
}
