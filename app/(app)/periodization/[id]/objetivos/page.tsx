import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";

import { requireUser } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { fetchPeriodizationById } from "@/lib/periodization/queries";
import { SetBreadcrumbLabel } from "@/components/layout/set-breadcrumb-label";
import { BlockObjectiveEditor } from "@/components/periodization/block-objective-editor";
import { SeasonBriefCard } from "@/components/periodization/season-brief-card";
import { PeriodObjectivePending } from "@/components/periodization/period-objective-pending";
import { ComposeMesocycleTrigger } from "@/components/periodization/compose-mesocycle-trigger";
import { WeeklyPatternGrid } from "@/components/periodization/weekly-pattern-grid";
import type { BlockDisciplineIntent } from "@/lib/periodization/discipline-intent";
import {
  fetchBlockDisciplineIntents,
  fetchMesocyclesForModePicker,
  type MesocycleModeOption,
} from "@/app/(app)/periodization/[id]/mesocycle-mode-actions";
import { fetchPeriodizationInverse } from "@/app/(app)/periodization/[id]/foto-actions";
import { fetchDayPreferences } from "@/app/(app)/periodization/[id]/day-preferences-actions";

/**
 * Paso "Objetivos de los bloques" (G7 Fase 1, docs/specs/intencion-mesociclo/plan.md).
 *
 * Vive DENTRO del plan, ANTES de la Foto: el coach fija a mano, por cada
 * mesociclo, el MODO (base/calidad/descarga/afinamiento) + una FRASE de
 * objetivo libre. Server Component: carga el plan + los mesociclos ordenados
 * (con modo/limitador/objetivo/fase/fechas) y los pinta en
 * <BlockObjectiveEditor> (Client).
 *
 * SIN copiloto acompañante (decisión 2026-08-09 — revierte la de G7 Fase 1,
 * cuyo docblock decía "el copiloto aquí solo acompaña, el conductor es Fase
 * 2"; esa Fase 2 nunca llegó a construirse y, mientras tanto, el panel
 * acompañante quedó sin ninguna función propia en ESTA pantalla). Motivo:
 * esta pantalla ya tiene su PROPIA superficie de IA arriba —
 * <SeasonBriefCard> ("Cuéntame la temporada")—, que traduce el relato del
 * coach a una propuesta sobre los bloques de abajo. Un segundo copiloto
 * genérico debajo competía con ella por la misma tarea: dos sitios distintos
 * para pedir lo mismo. El detalle del plan (`[id]/page.tsx`) SÍ conserva su
 * copiloto — esa pantalla no tiene un equivalente a SeasonBriefCard.
 */
interface BlockObjectivesPageProps {
  params: Promise<{ id: string }>;
}

/**
 * Huella de los datos PERSISTIDOS que siembran el borrador de
 * <BlockObjectiveEditor> (modo/limitador/frase/disciplinas por bloque). Va en
 * el `key` del editor: cuando aceptar una propuesta de "Cuéntame la temporada"
 * (SeasonBriefCard → saveBlockIntents → router.refresh()) trae valores nuevos
 * de BD, el editor se REMONTA y arranca de lo recién guardado — su estado de
 * borrador es interno y no se resincroniza con props tras montar (a propósito,
 * ver block-objective-editor.tsx). Con los mismos datos la huella no cambia y
 * no se remonta nada (los guardados del propio editor no refrescan la ruta).
 */
function blockEditorFingerprint(
  mesocycles: MesocycleModeOption[],
  intents: Record<string, BlockDisciplineIntent[]>,
): string {
  return JSON.stringify(
    mesocycles.map((m) => [
      m.id,
      m.coach_block_mode,
      m.coach_limiter_discipline,
      m.coach_block_objective,
      (intents[m.id] ?? []).map((d) => [
        d.disciplineCode,
        d.qualityEmphasis,
        d.qualityBand,
        d.intentText,
      ]),
    ]),
  );
}

export default async function BlockObjectivesPage({ params }: BlockObjectivesPageProps) {
  await requireUser();
  const { id } = await params;

  const [periodization, mesocycles, disciplineIntents, inverseActive, dayPreferences] =
    await Promise.all([
      fetchPeriodizationById(id),
      fetchMesocyclesForModePicker(id),
      // Fase 2a: devuelve {} (no lanza) si la migración 20260722120000 aún no
      // está aplicada — la pantalla sigue funcionando como en Fase 1.
      fetchBlockDisciplineIntents(id),
      fetchPeriodizationInverse(id),
      // F1 autoría-directa-entrenador: patrón semanal (larga/calidad por
      // disciplina). [] si la migración 20260731120000 aún no está aplicada.
      fetchDayPreferences(id),
    ]);

  if (!periodization) {
    notFound();
  }

  /**
   * El último bloque del plan por fecha de fin: da la fase y el modo de
   * referencia para «componer un bloque nuevo», y su `end_date` marca dónde
   * arrancaría el siguiente. `fetchMesocyclesForModePicker` ya los devuelve
   * ordenados, pero no damos por hecho el orden: se calcula el máximo.
   */
  const ultimoBloque = mesocycles.reduce<MesocycleModeOption | null>(
    (max, m) => (max == null || m.end_date > max.end_date ? m : max),
    null,
  );

  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 px-6 py-6">
      {/* Migaja del segmento propio: el [id] intermedio ya lo resuelve
          `app/(app)/periodization/[id]/layout.tsx` con el nombre del plan;
          aquí solo se relabeliza ESTE segmento ("objetivos" crudo →
          "Objetivos de los bloques"). */}
      <SetBreadcrumbLabel label="Objetivos de los bloques" />

      {/* Las DOS direcciones del recorrido, no solo la de vuelta. La salida
          hacia adelante vivía únicamente al fondo de la barra pegajosa del
          editor de bloques ("Guardar y continuar a la Foto"), que no aparece
          hasta haber bajado por el brief, el patrón semanal y N tarjetas de
          bloque: quien no llegaba hasta allí no tenía forma de seguir. Este
          enlace NAVEGA sin guardar (igual que "Volver al plan", su hermano de
          siempre); el que guarda y continúa sigue siendo el de la barra. */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="ghost"
          size="sm"
          render={<Link href={`/periodization/${periodization.id}`} />}
          className="-ml-2"
        >
          <ArrowLeft aria-hidden="true" />
          Volver al plan
        </Button>
        <Button
          variant="ghost"
          size="sm"
          render={<Link href={`/periodization/${periodization.id}?tab=foto`} />}
        >
          Ir a la Foto del plan
          <ArrowRight aria-hidden="true" />
        </Button>
      </div>

      {/* Cabecera COMPACTA (rediseño 2026-08-03, skill ui-ux-pro-max): una
          línea de qué es el paso; el párrafo largo que explicaba las dos
          partes de cada tarjeta pasó a ser ayuda plegada opt-in — la
          explicación no puede ocupar más pantalla que los controles. */}
      <header className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Objetivos de los bloques
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Antes de la foto: fija el <strong className="font-medium text-foreground">patrón
          semanal</strong> (qué días van la larga y la calidad) y, por cada bloque, su{" "}
          <strong className="font-medium text-foreground">modo</strong> y la{" "}
          <strong className="font-medium text-foreground">intención de cada disciplina</strong>.
          Se aplican todos los bloques juntos.
        </p>
        <details className="group/pagehelp max-w-2xl">
          <summary className="cursor-pointer list-none text-xs font-medium text-muted-foreground outline-none transition-colors [&::-webkit-details-marker]:hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">
            <span aria-hidden="true" className="mr-1 inline-block transition-transform group-open/pagehelp:rotate-90">
              ›
            </span>
            ¿Cómo funciona este paso?
          </summary>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Cada bloque va en dos partes:{" "}
            <strong className="font-medium text-foreground">todo el bloque</strong> (modo
            —base, calidad, descarga o afinamiento—, punto débil y frase de objetivo) y{" "}
            <strong className="font-medium text-foreground">cada disciplina</strong> (cuáles
            trabajan —natación, bici, carrera y fuerza— y con qué énfasis). El modo mueve el
            reparto de zona de ese bloque; las frases solo describen la intención. Nada cambia
            hasta que guardes.
          </p>
        </details>
      </header>

      {/* El aviso PEDÍA una acción sin dar el camino ("asigna una metodología
          (desde el plan)"): ahora lleva al sitio exacto donde se asigna — la
          pestaña Resumen del plan, cuya tarjeta de metodología abre el diálogo
          con el selector. */}
      {!periodization.methodology_id ? (
        <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-snug text-amber-700 dark:text-amber-300">
          Este plan no tiene metodología asignada. Puedes fijar objetivos
          igualmente, pero para que estos objetivos y modos se apliquen al plan{" "}
          <Link
            href={`/periodization/${periodization.id}?tab=resumen`}
            className="font-medium underline underline-offset-2 hover:no-underline"
          >
            asígnale una metodología
          </Link>
          .
        </p>
      ) : null}

      {/* "Cuéntame la temporada" (autoría-directa-entrenador): el coach RELATA
          la temporada en lenguaje natural (texto o voz) y la IA la traduce a
          una PROPUESTA sobre los bloques de abajo — diff actual → propuesto,
          nunca escribe sin aceptar, y al aceptar guarda vía saveBlockIntents
          (la misma action del editor). Vive ARRIBA del paso porque es el
          atajo de entrada: contar una vez en vez de rellenar N tarjetas. Es
          la ÚNICA superficie de IA de esta pantalla (ver docblock del módulo:
          el copiloto acompañante genérico se quitó porque duplicaba esto). */}
      {/* Propuestas de objetivo de periodo que se quedaron sin responder en el
          chat. Van ARRIBA del todo porque es trabajo pendiente del coach, no
          una función más: hasta hoy esas filas existían en la base
          (status='proposed') y ninguna pantalla las miraba — la única forma de
          aceptarlas era encontrar la card en el hilo del copiloto. */}
      <PeriodObjectivePending periodizationId={periodization.id} />

      <SeasonBriefCard periodizationId={periodization.id} inverseActive={inverseActive} />

      {/* Patrón semanal (F1 autoría-directa-entrenador): declara CUÁNDO
          —qué día— va la larga y la calidad de cada disciplina, antes de
          fijar el QUÉ de cada bloque de abajo. Vive aquí (configuración del
          plan que se toca una vez, no dentro del calendario) para que el
          scheduler la obedezca en el próximo Rellenar/Regenerar. */}
      <section
        aria-labelledby="weekly-pattern-heading"
        className="flex flex-col gap-3 rounded-md border border-border bg-card p-4"
      >
        <div className="flex flex-col gap-1">
          <h2 id="weekly-pattern-heading" className="text-sm font-semibold text-foreground">
            Patrón semanal
          </h2>
          <p className="text-xs text-muted-foreground">
            Fija el día de la <strong className="font-medium text-foreground">larga</strong> y los
            días —hasta 3— de la{" "}
            <strong className="font-medium text-foreground">calidad</strong> de cada disciplina
            (p.ej. &ldquo;la larga de bici el domingo, la calidad de carrera martes y
            jueves&rdquo;). Los días que marques se respetan. Si alguno no cabe —el atleta no
            entrena ese día, ya hay otra sesión dura, o dos calidades quedan pegadas— te avisa.
          </p>
        </div>
        <WeeklyPatternGrid periodizationId={periodization.id} initialPreferences={dayPreferences} />
      </section>

      <BlockObjectiveEditor
        // Remonta SOLO cuando cambian los datos persistidos que siembran su
        // borrador (p. ej. al aceptar una propuesta de la caja de arriba).
        key={blockEditorFingerprint(mesocycles, disciplineIntents)}
        periodizationId={periodization.id}
        mesocycles={mesocycles}
        disciplineIntents={disciplineIntents}
        inverseActive={inverseActive}
      />

      {/* Componer un bloque ENTERO desde un brief (nº de semanas + carácter +
          distancia): el motor propone la ondulación de carga y el reparto por
          zona de cada semana. Va DESPUÉS de la lista de bloques porque eso es
          justo lo que hace — añade uno al final del plan. Hasta hoy este motor
          solo se alcanzaba pidiéndoselo al copiloto. Toma como referencia el
          ÚLTIMO bloque (su fase y su modo) y arranca el lunes siguiente al fin
          del plan. */}
      {ultimoBloque ? (
        <section
          aria-labelledby="componer-bloque"
          className="flex flex-col gap-3 rounded-md border border-border bg-card p-4"
        >
          <div className="flex flex-col gap-1">
            <h2 id="componer-bloque" className="text-sm font-semibold text-foreground">
              ¿Te falta un bloque?
            </h2>
            <p className="text-xs text-muted-foreground">
              Dices cuántas semanas y con qué carácter, y el motor te propone el bloque
              entero: qué semana carga, cuál impacta y cuál descarga, y el % por zona de
              cada una. Lo ves antes de crear nada.
            </p>
          </div>
          <div>
            <ComposeMesocycleTrigger
              periodizationId={periodization.id}
              phaseCode={ultimoBloque.phase_code ?? null}
              phaseName={ultimoBloque.phase_name}
              modoDeReferencia={ultimoBloque.coach_block_mode}
              finDelPlan={ultimoBloque.end_date}
            />
          </div>
        </section>
      ) : null}
    </div>
  );
}
