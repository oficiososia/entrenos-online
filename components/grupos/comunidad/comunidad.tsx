"use client";

/**
 * comunidad.tsx — LA PESTAÑA «Comunidad» de la ficha del grupo (spec
 * `docs/specs/grupo-social/PLAN.md` §Lo que ve el entrenador): el tablón,
 * la meta común, los rankings de la semana, el feed con su moderación y
 * quién comparte. Cada sección pinta su propio estado (pendiente de activar
 * o error) sin tumbar a las demás.
 *
 * Los datos llegan del servidor (`leerComunidad`, desde
 * `app/(app)/athletes/grupos/[id]/page.tsx`, en streaming); las escrituras
 * son las actions de `app/(app)/athletes/grupos/comunidad-actions.ts`.
 */

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ComunidadLeida, Seccion } from "@/lib/grupo-social/comunidad-queries";
import type { MetasDelGrupo } from "@/lib/grupo-social/metas-mes-queries";

import { Consentimientos } from "./consentimientos";
import { EstadoDeSeccion } from "./estado-de-seccion";
import { Feed } from "./feed";
import { MetasDelMes } from "./metas-del-mes";
import { MetaDeLaSemana, TablaDeRankings } from "./meta-y-rankings";
import { Tablon } from "./tablon";

export function Comunidad({ groupId, datos, metas }: { groupId: string; datos: ComunidadLeida; metas?: Seccion<MetasDelGrupo> }) {
  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Tablón</CardTitle>
        </CardHeader>
        <CardContent>
          {datos.tablon.estado === "ok" ? (
            <Tablon groupId={groupId} inicial={datos.tablon.datos} />
          ) : (
            <EstadoDeSeccion seccion={datos.tablon} />
          )}
        </CardContent>
      </Card>

      <div className="flex min-w-0 flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Meta de la semana</CardTitle>
          </CardHeader>
          <CardContent>
            {datos.meta.estado === "ok" ? (
              <MetaDeLaSemana groupId={groupId} meta={datos.meta.datos} fijada={datos.metaFijada} />
            ) : (
              <EstadoDeSeccion seccion={datos.meta} />
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Rankings de la semana</CardTitle>
          </CardHeader>
          <CardContent>
            {datos.rankings.estado === "ok" ? (
              <TablaDeRankings filas={datos.rankings.datos} />
            ) : (
              <EstadoDeSeccion seccion={datos.rankings} />
            )}
          </CardContent>
        </Card>
      </div>

      {metas ? (
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Metas del mes</CardTitle>
          </CardHeader>
          <CardContent>
            <MetasDelMes groupId={groupId} metas={metas} />
          </CardContent>
        </Card>
      ) : null}

      <Card className="xl:col-span-2">
        <CardHeader>
          <CardTitle>Feed del grupo</CardTitle>
        </CardHeader>
        <CardContent>
          {datos.feed.estado === "ok" ? (
            <Feed groupId={groupId} inicial={datos.feed.datos} />
          ) : (
            <EstadoDeSeccion seccion={datos.feed} />
          )}
        </CardContent>
      </Card>

      <Card className="xl:col-span-2">
        <CardHeader>
          <CardTitle>Quién comparte</CardTitle>
        </CardHeader>
        <CardContent>
          {datos.consentimientos.estado === "ok" ? (
            <Consentimientos filas={datos.consentimientos.datos} />
          ) : (
            <EstadoDeSeccion seccion={datos.consentimientos} />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
