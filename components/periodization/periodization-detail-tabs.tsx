"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";

/**
 * Cambiar de pestaña DESDE DENTRO de una pestaña (el conmutador «Vista semanas
 * / Hoja completa», conmutador-de-vista.tsx) por el mismo camino que un click
 * en la barra, con parámetros extra en la URL (`semana`). `null` fuera de las
 * pestañas del plan.
 */
const CambiarPestanaContext = React.createContext<
  ((value: string, extra?: Record<string, string | null>) => void) | null
>(null);

export function useCambiarPestana() {
  return React.useContext(CambiarPestanaContext);
}

/** Pestañas válidas — deben calzar 1:1 con los `value` de los TabsTrigger de abajo. */
const TAB_VALUES = [
  "resumen",
  "foto",
  "calendario",
  "progresiones",
  "porValidar",
  "cumplimiento",
] as const;
type TabValue = (typeof TAB_VALUES)[number];
const DEFAULT_TAB: TabValue = "resumen";

function isTabValue(value: string | null): value is TabValue {
  return !!value && (TAB_VALUES as readonly string[]).includes(value);
}

/**
 * Contador de una pestaña. Extraído del badge inline que ya tenía "Por
 * validar" para que el de "Foto" (avisos del motor) sea idéntico por
 * construcción y no una copia que derive. `warn` es la variante ámbar: un
 * aviso no es una cola de trabajo, y en la misma barra tienen que distinguirse.
 * Nada que contar → no se renderiza (ni un 0 ni un hueco).
 */
function TabCountBadge({
  count,
  tone = "primary",
}: {
  count?: number;
  tone?: "primary" | "warn";
}) {
  if (!count) return null;
  return (
    <span
      className={
        tone === "warn"
          ? "inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500/20 px-1 font-mono text-xs font-medium tabular-nums text-amber-700 dark:text-amber-300"
          : "inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 font-mono text-xs font-medium tabular-nums text-primary-foreground"
      }
      aria-hidden="true"
    >
      {count}
    </span>
  );
}

interface PeriodizationDetailTabsProps {
  /** Hero de metodología (PeriodizationEditTrigger) + grid de 4 KPIs. */
  resumen: React.ReactNode;
  /** Sección de la foto del plan (PeriodizationFotoView) o hint si es null. */
  foto: React.ReactNode;
  /**
   * Nº de avisos activos del motor (`plan_warnings`), para el badge de la
   * pestaña Foto. El BLOQUE de avisos ya no vive dentro de esta pestaña —
   * subió a nivel de página, bajo la cabecera sticky, para ser visible desde
   * cualquiera de las SEIS. Lo que queda aquí es la señal de que el motor
   * tiene algo que decir sobre la foto, en el mismo idioma que
   * `porValidarCount`.
   */
  avisosCount?: number;
  /** Wizard de fases IA + (si hay mesos) sugerencias, propuestas, timeline y totales. */
  calendario: React.ReactNode;
  /**
   * Nº de propuestas de IA PENDIENTES del plan (las que pinta
   * `PeriodizationProposalsPanel`, dentro de esta misma pestaña).
   *
   * POR QUÉ EXISTE: generar una semana con IA no escribe nada en el
   * calendario — deja propuestas en `pending` que hay que aceptar, y ese
   * panel vive AQUÍ, en Calendario. Sin este badge, el coach que generó
   * desde otra pestaña no tiene ni una señal de que le espera trabajo: el
   * único aviso era un toast que se desvanece. Mismo idioma que
   * `porValidarCount` (cola de trabajo → tono primario), no `avisosCount`
   * (aviso → ámbar).
   */
  propuestasCount?: number;
  /**
   * LA PROGRESIÓN a lo largo del plan (`TrayectoriaDelPlanView`): la escalera
   * de cada celda con el peldaño que le toca cada semana. Pestaña propia y no
   * un bloque dentro de Calendario porque no se mira mientras se coloca un día:
   * se mira para juzgar el plan entero.
   */
  progresiones: React.ReactNode;
  /** Nº de celdas de Z3+ con UN solo peldaño, para el badge de la pestaña. */
  progresionesAvisoCount?: number;
  /**
   * Cola de validación del coach (Obj6, docs/specs/gaps-ui-objetivos.md · F3
   * de docs/specs/planificacion-3-capas/arquitectura.md): entrenos GENERADOS
   * (adaptados de una zona adyacente) pendientes de aceptar/editar/descartar.
   */
  porValidar: React.ReactNode;
  /** Conteo de entrenos generados pendientes, para el badge de la pestaña. */
  porValidarCount?: number;
  /** Cumplimiento de metodología o hint si no aplica. */
  cumplimiento: React.ReactNode;
  /**
   * El mapa de temporada del plan (`/periodization/[id]/temporada`). No es una
   * pestaña sino otra página: va como enlace al final de la barra.
   */
  temporadaHref?: string;
}

/**
 * Client Component que organiza el contenido principal de la pantalla de
 * detalle de periodización en SEIS pestañas (Resumen · Foto · Calendario ·
 * Progresiones · Por validar · Cumplimiento — el orden y los `value` son los
 * de `TAB_VALUES`, arriba). Recibe cada bloque ya renderizado en el Server
 * Component como ReactNode, evitando prop drilling de datos server.
 *
 * La cabecera sticky y el copiloto viven FUERA de este componente.
 */
export function PeriodizationDetailTabs({
  resumen,
  foto,
  avisosCount,
  calendario,
  propuestasCount,
  progresiones,
  progresionesAvisoCount,
  porValidar,
  porValidarCount,
  cumplimiento,
  temporadaHref,
}: PeriodizationDetailTabsProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // FIX C (Review 2.0, P2): la pestaña activa vivía SOLO en el estado no
  // controlado de <Tabs defaultValue="resumen">, así que cualquier re-render
  // que perdiera el estado del cliente (p.ej. el router.refresh() que dispara
  // el quick-add del calendario al asignar un entreno) hacía que la página
  // "volviera" a Resumen. Ahora la pestaña vive en la URL (?tab=…), que
  // sobrevive al refresh porque es la MISMA URL antes y después. Resumen
  // sigue siendo el default: ausente el param (o con un valor desconocido),
  // cae a "resumen" — los enlaces existentes a /periodization/[id] sin
  // querystring no cambian de comportamiento.
  const tabParam = searchParams.get("tab");
  const tabDeLaUrl: TabValue = isTabValue(tabParam) ? tabParam : DEFAULT_TAB;

  /**
   * LA PESTAÑA ELEGIDA AQUÍ manda sobre una URL que vuelve atrás sola. Medido
   * en pantalla (12-oct-2026): si al cambiar de pestaña hay una server action
   * en vuelo (la Foto lanza varias al montarse), Next, al resolverla, reescribe
   * la URL con la que había al lanzarla — y la pestaña «saltaba» de vuelta.
   * Se recuerda qué se eligió y desde qué URL: si la URL vuelve a la de antes,
   * se sigue enseñando la elegida; si llega OTRA (un enlace), manda la URL.
   */
  const [elegida, setElegida] = React.useState<{ valor: TabValue; antes: TabValue } | null>(null);
  const activeTab: TabValue =
    elegida && (tabDeLaUrl === elegida.valor || tabDeLaUrl === elegida.antes) ? elegida.valor : tabDeLaUrl;

  function handleTabChange(value: string, extra?: Record<string, string | null>) {
    if (isTabValue(value)) setElegida({ valor: value, antes: activeTab });
    const params = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(extra ?? {})) {
      if (v == null) params.delete(k);
      else params.set(k, v);
    }
    // Mantenemos la URL limpia cuando se vuelve al default, en vez de
    // acumular "?tab=resumen" — así el link "de toda la vida" a la página
    // sigue siendo indistinguible de "hacer click en Resumen".
    if (!value || value === DEFAULT_TAB) {
      params.delete("tab");
    } else {
      params.set("tab", value);
    }
    const query = params.toString();
    // API nativa de historial, NO router.replace(): Next la integra con el
    // App Router (sincroniza useSearchParams sin recargar — ver
    // node_modules/next/dist/docs/01-app/01-getting-started/
    // 04-linking-and-navigating.md § "Native History API"). router.replace()
    // habría refetcheado el payload RSC completo de esta página (pesada: ~12
    // queries en paralelo, con historial de statement_timeout 57014) en CADA
    // click de pestaña; replaceState es shallow e instantáneo. `replaceState`
    // (no `pushState`): cambiar de pestaña no debe apilar historial — "atrás"
    // debe salir de la página, no deshacer clicks de tab. Tampoco toca el
    // scroll. (El scroll DENTRO de la pestaña tras el router.refresh() del
    // quick-add no se restaura a su valor exacto — conservar la pestaña es la
    // mejora central pedida; restaurar el offset exacto exigiría persistirlo
    // por pestaña y no lo hace este fix.)
    window.history.replaceState(null, "", query ? `${pathname}?${query}` : pathname);
  }

  return (
    <CambiarPestanaContext.Provider value={handleTabChange}>
    <Tabs value={activeTab} onValueChange={(v) => handleTabChange(String(v))} className="w-full">
      {/* En móvil las seis pestañas no caben: se desplazan ellas, no la página. */}
      {/* En iPad el área táctil ampliada de cada pestaña (44 px, ui/tabs) se
          recortaba contra este contenedor de desplazamiento (medido: 33 px de
          alto). `py-2` le deja sitio y `-my-2` lo compensa: el aspecto no cambia. */}
      <div className="flex max-w-full items-center overflow-x-auto pointer-coarse:-my-2 pointer-coarse:py-2">
      <TabsList>
        <TabsTrigger value="resumen">Resumen</TabsTrigger>
        <TabsTrigger value="foto" className="gap-1.5">
          Foto
          <TabCountBadge count={avisosCount} tone="warn" />
        </TabsTrigger>
        {/* «Semanas»: la vista de semanas (filas = semanas, columnas = días).
            El `value` sigue siendo "calendario" para no romper los enlaces
            (`?tab=calendario`) que ya existen. */}
        <TabsTrigger value="calendario" className="gap-1.5">
          Semanas
          <TabCountBadge count={propuestasCount} />
        </TabsTrigger>
        <TabsTrigger value="progresiones" className="gap-1.5">
          Progresiones
          <TabCountBadge count={progresionesAvisoCount} tone="warn" />
        </TabsTrigger>
        <TabsTrigger value="porValidar" className="gap-1.5">
          Por validar
          <TabCountBadge count={porValidarCount} />
        </TabsTrigger>
        <TabsTrigger value="cumplimiento">Cumplimiento</TabsTrigger>
      </TabsList>
      {temporadaHref ? (
        <Link
          href={temporadaHref}
          className="touch-target ml-1 inline-flex min-h-8 shrink-0 items-center rounded-md px-1.5 py-0.5 text-sm font-medium whitespace-nowrap text-foreground/60 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 focus-visible:outline-ring dark:text-muted-foreground dark:hover:text-foreground"
        >
          Temporada
        </Link>
      ) : null}
      </div>

      {/* `gap-8` (y no el `gap-6` de las demás): el Resumen está organizado en
          secciones separadas por aire —ésa es su jerarquía, en vez de meter
          cada dato en una caja—, y la metodología del pie es una sección más.
          Con gap-6 el hueco entre secciones internas (gap-8) sería MAYOR que el
          hueco hasta la última, y el agrupamiento se leería al revés. */}
      <TabsContent value="resumen" className="flex flex-col gap-8 pt-2">
        {resumen}
      </TabsContent>

      <TabsContent value="foto" className="flex flex-col gap-6 pt-2">
        {foto}
      </TabsContent>

      <TabsContent value="calendario" className="flex flex-col gap-6 pt-2">
        {calendario}
      </TabsContent>

      <TabsContent value="progresiones" className="flex flex-col gap-6 pt-2">
        {progresiones}
      </TabsContent>

      <TabsContent value="porValidar" className="flex flex-col gap-6 pt-2">
        {porValidar}
      </TabsContent>

      <TabsContent value="cumplimiento" className="flex flex-col gap-6 pt-2">
        {cumplimiento}
      </TabsContent>
    </Tabs>
    </CambiarPestanaContext.Provider>
  );
}
