"use client";

/**
 * Launcher del alta de periodización.
 *
 * Punto de entrada por defecto de la página de periodización: el botón
 * "Nueva periodización" NAVEGA a la ruta a pantalla completa
 * `/periodization/nueva` (superficie conversacional: voz + copiloto + lienzo
 * vivo). Debajo, un enlace discreto "Prefiero el formulario" abre el diálogo
 * clásico (NewPeriodizationDialog), que sigue existiendo intacto para los otros
 * puntos de entrada (perfil de atleta, command palette).
 *
 * TERCERA VÍA (L1 plantillas, diseno-plantilla-adaptador.md): "Desde
 * plantilla" — un ancla a la sección #plantillas de esta misma página, donde
 * viven los botones Aplicar. Solo aparece si el coach TIENE plantillas
 * (`templatesCount > 0`); con la tabla sin desplegar el server pasa 0 y la vía
 * no existe (fail-soft).
 *
 * CUARTA VÍA (no es creación, es lectura): "Comparar atletas" enlaza a
 * `/periodization/comparar` (Fase 7 — varianza multi-atleta, antes sin NINGÚN
 * punto de entrada salvo escribir la URL a mano). Vive en la MISMA fila
 * secundaria que "Desde plantilla"/"Prefiero el formulario" — mismo peso
 * visual (outline, sm), separada por un divisor para no leerse como una
 * cuarta forma de crear. Necesita ≥2 periodizaciones para comparar algo (la
 * propia página de comparar exige seleccionar 2+); con 0 o 1, el botón se
 * queda VISIBLE pero deshabilitado con el motivo en `title` — ocultarlo lo
 * volvería a hacer indescubrible, y un link habilitado que aterriza en
 * "No hay periodizaciones todavía" es peor que ninguno.
 *
 * Ver docs/specs/alta-conversacional-periodizacion/spec.md §9 (convivencia, no
 * sustitución).
 */

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { GitCompare, LayoutTemplate, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { NewPeriodizationDialog } from "@/components/periodization/new-periodization-dialog";
import {
  readDraftHandoff,
  type PeriodizationDraftHandoff,
} from "@/components/periodization/draft-handoff";
import type { MethodologyListItem } from "@/lib/methodologies/queries";

interface AthleteLite {
  id: string;
  first_name: string;
  last_name: string;
}

interface TrainingPhaseLite {
  id: number | string;
  code: string;
  name: string;
}

interface NewPeriodizationLauncherProps {
  athletes: AthleteLite[];
  /** Atletas `is_test` a ocultar del selector. Vacío = mostrarlos todos. */
  testAthleteIds?: string[];
  methodologies?: MethodologyListItem[];
  trainingPhases?: TrainingPhaseLite[];
  /** Si viene, el atleta se bloquea a este id en ambas superficies. */
  defaultAthleteId?: string;
  /**
   * Nº de plantillas del coach (L1). >0 pinta la vía "Desde plantilla"
   * (ancla a #plantillas). Los llamantes que no lo pasan (perfil de atleta)
   * se comportan exactamente como antes.
   */
  templatesCount?: number;
  /**
   * Nº de periodizaciones visibles del coach (mismo criterio de filtro que la
   * lista, ya excluye atletas de prueba salvo toggle). Controla si "Comparar
   * atletas" navega o se deshabilita — ver comentario de cabecera. Los
   * llamantes que no lo pasan se comportan como 0 (botón deshabilitado).
   */
  comparableCount?: number;
}

/** Comparar exige elegir 2+ periodizaciones (periodization-compare-picker.tsx). */
const MIN_COMPARABLE = 2;

export function NewPeriodizationLauncher({
  athletes,
  testAthleteIds = [],
  methodologies = [],
  trainingPhases = [],
  defaultAthleteId,
  templatesCount = 0,
  comparableCount = 0,
}: NewPeriodizationLauncherProps) {
  // El botón primario navega a la superficie conversacional a pantalla
  // completa. Si hay atleta preseleccionado, lo pasamos por query param para
  // bloquearlo en el lienzo.
  const href = defaultAthleteId
    ? `/periodization/nueva?athlete=${encodeURIComponent(defaultAthleteId)}`
    : "/periodization/nueva";

  // El escape hatch de la superficie conversacional ("Prefiero el formulario")
  // navega a /periodization?form=1; en ese caso abrimos el diálogo clásico.
  const searchParams = useSearchParams();
  const autoOpenForm = searchParams.get("form") === "1";

  // ...y recogemos el borrador que dejó la superficie conversacional para
  // sembrarlo, en vez de abrir el formulario en blanco (que era perder todo lo
  // que el entrenador ya había dicho). sessionStorage no existe en el render del
  // servidor, así que se lee en un efecto: hasta que la lectura termina NO
  // abrimos el diálogo (si no, se vería un instante vacío antes de sembrarse), y
  // el `key` fuerza el remontaje para que el formulario tome los valores en sus
  // inicializadores de estado.
  const [handoff, setHandoff] = React.useState<{
    done: boolean;
    value?: PeriodizationDraftHandoff;
  }>({ done: false });

  // `readDraftHandoff` CONSUME (borra) el borrador: es de un solo uso. En
  // desarrollo React Strict Mode invoca los efectos DOS veces al montar; sin
  // este guard, la primera pasada leía y borraba el borrador y la segunda ya no
  // encontraba nada, así que `value` acababa en undefined y el diálogo se abría
  // vacío (o no se abría) — justo el fallo del escape "Prefiero el formulario".
  // El ref garantiza una única lectura por montaje, en dev y en prod.
  const consumedRef = React.useRef(false);
  React.useEffect(() => {
    // Lectura de un solo uso al montar (sessionStorage solo existe en cliente).
    if (consumedRef.current) return;
    consumedRef.current = true;
    setHandoff({
      done: true,
      value: autoOpenForm ? (readDraftHandoff() ?? undefined) : undefined,
    });
  }, [autoOpenForm]);

  return (
    <div className="flex flex-col items-end gap-1">
      <Button render={<Link href={href} />}>
        <Plus aria-hidden="true" />
        Nueva periodización
      </Button>

      <div className="flex items-center gap-1">
        {/* Tercera vía: aplicar una plantilla existente (ancla a la sección
            #plantillas de esta página). Solo si hay plantillas — con la tabla
            sin desplegar el server pasa 0 y esto no se pinta. */}
        {templatesCount > 0 ? (
          <Button variant="outline" size="sm" render={<Link href="#plantillas" />}>
            <LayoutTemplate aria-hidden="true" />
            Desde plantilla
          </Button>
        ) : null}

        {/* Escape hatch discreto hacia el formulario clásico. El diálogo se
            controla por su propio trigger interno. La `key` cambia en cuanto
            resolvemos el traspaso (haya borrador o no), forzando el remontaje
            para que el diálogo lea `autoOpen`/`initialValues` en sus
            inicializadores de estado. Antes dependía de `value`, así que con
            `?form=1` pero sin borrador nunca remontaba y no llegaba a abrirse. */}
        <NewPeriodizationDialog
          key={handoff.done ? "resolved" : "pending"}
          athletes={athletes}
          testAthleteIds={testAthleteIds}
          methodologies={methodologies}
          trainingPhases={trainingPhases}
          defaultAthleteId={defaultAthleteId}
          triggerLabel="Prefiero el formulario"
          triggerVariant="outline"
          triggerSize="sm"
          autoOpen={autoOpenForm && handoff.done}
          initialValues={handoff.value}
        />

        {/* Divisor: separa las vías de CREACIÓN (arriba) de "Comparar
            atletas", que es lectura, no creación — mismo idioma visual que
            el separador de LibraryTopbar entre grupos de acciones. */}
        <div className="mx-0.5 h-4 w-px shrink-0 bg-border" aria-hidden="true" />

        {/* Cuarta vía: comparar. Visible SIEMPRE (no se oculta con pocos
            planes — si no, vuelve a ser indescubrible); deshabilitada con el
            motivo en `title` hasta tener 2+ periodizaciones, igual que
            "Confirmar" en family-migration-client.tsx deshabilita con motivo
            en vez de desaparecer. */}
        {comparableCount >= MIN_COMPARABLE ? (
          <Button
            variant="outline"
            size="sm"
            render={<Link href="/periodization/comparar" />}
          >
            <GitCompare aria-hidden="true" />
            Comparar atletas
          </Button>
        ) : (
          <Button
            variant="outline"
            size="sm"
            disabled
            title="Crea al menos 2 periodizaciones para comparar atletas entre sí"
          >
            <GitCompare aria-hidden="true" />
            Comparar atletas
          </Button>
        )}
      </div>
    </div>
  );
}
