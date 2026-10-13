import { AlertTriangle, ChevronDown } from "lucide-react";

/**
 * Banda de avisos del motor de periodización (plan_warnings): honestidad
 * visible — ventana insuficiente, datos asumidos, sin evento… El motor los
 * persiste en cada generación de la foto (lib/periodization/plan-warnings.ts);
 * aquí solo se pintan. Sin avisos no se renderiza nada.
 *
 * VIVE A NIVEL DE PÁGINA, no dentro de una pestaña. Antes se pintaba dentro de
 * "Foto", así que un aviso de ventana insuficiente o de CTL desconocido era
 * invisible desde Resumen, Calendario o Cumplimiento — justo las pestañas donde
 * el coach toma las decisiones que ese aviso condiciona. Ahora cuelga bajo la
 * cabecera sticky y la pestaña Foto conserva sólo el contador.
 *
 * SIN SEVERIDAD, A PROPÓSITO: la tabla `plan_warnings` tiene exactamente
 * `code`, `message` y `created_at` (20260711130000_plan_warnings.sql) — no hay
 * ningún campo de gravedad. Inventar uno aquí (clasificando por código "a ojo")
 * sería fabricar un dato que el motor no emite y que el coach leería como
 * medido. Lo que SÍ existe es el `code`, que el propio esquema declara estable
 * "para dedupe y estilado por tipo": de ahí sale el TÍTULO de cada aviso.
 */

export interface PlanWarningRow {
  code: string;
  message: string;
}

/**
 * Título corto por código de aviso. Los códigos son los que emite
 * `lib/periodization/plan-warnings.ts` (ver el jsdoc de `PlanWarning.code`).
 * Un código desconocido cae a `null` y el aviso se pinta sólo con su mensaje —
 * nunca se inventa un título a partir del texto.
 */
const WARNING_TITLES: Record<string, string> = {
  sin_evento: "Sin evento objetivo",
  ventana_insuficiente: "Ventana de preparación corta",
  sin_taper_train_through: "Sin puesta a punto",
  volumen_fuera_de_banda: "Volumen fuera de banda",
  horas_asumidas: "Horas semanales asumidas",
  dias_asumidos: "Días entrenables asumidos",
  nivel_asumido: "Nivel del atleta asumido",
  limitador_sin_efecto: "Limitador sin efecto",
  dial_fuera_doctrina: "Diales fuera de doctrina",
  z5_fuera_doctrina: "Intensidad fuera de doctrina",
  contenido_generado: "Contenido generado por validar",
  calendario_ajustado: "Calendario ajustado",
  ctl_desconocido: "CTL de partida desconocido",
  brecha_nivel: "Brecha de nivel en la biblioteca",
  capa3_fallida: "Calendario de sesiones no generado",
  restriccion_ficha_no_disponible: "Ficha del atleta no disponible",
  dia_no_disponible_clonado: "Día no disponible tras clonar",
  // Clonar a otro atleta / instanciar una plantilla dejó partes por el camino.
  // Hermano de `capa3_fallida`: el plan existe, pero no entero — y antes esto
  // solo vivía en un `console.error` mientras el diálogo pintaba verde.
  copia_incompleta: "Copia incompleta",
  dias_disponibles_cambiados: "Días disponibles cambiados",
  // HORIZONTE (R2 · paso 3): la única entrada de esta lista que NO avisa de una
  // degradación, sino de algo que la app HIZO sola al abrir el plan
  // (lib/periodization/materializacion-automatica.ts). Está aquí, y no en un
  // sitio propio, porque este es el bloque que el coach ya lee.
  semanas_materializadas: "Entrenos puestos automáticamente",
  // REPARTO DEL GIMNASIO — uno por cada escalón del orden de cesión
  // (doctrina del entrenador 2026-08-16, lib/periodization/reparto-gimnasio.ts).
  // El título dice QUÉ cedió; el mensaje, cuánto y por qué.
  gym_comparte_dia: "El gimnasio comparte día",
  gym_recortado: "Gimnasio recortado",
  volumen_recortado: "Horas de resistencia recortadas",
  frecuencia_recortada: "Frecuencia de resistencia recortada",
  // J3 · «el plan no respira»: la doctrina impone ≥2 días de descanso por
  // semana aunque el atleta ofrezca los 7 (seedPlanVolumeCore →
  // trainingDaysCappedWarning, lib/periodization/plan-warnings.ts).
  dias_entreno_recortados: "Días de entreno recortados",
};

/** A partir de cuántos avisos el bloque arranca plegado. */
const COLLAPSE_FROM = 2;

function WarningItems({ warnings }: { warnings: PlanWarningRow[] }) {
  return (
    <ul className="flex flex-col gap-1.5">
      {warnings.map((w, i) => {
        const title = WARNING_TITLES[w.code] ?? null;
        return (
          // key estable pero defensivo ante duplicados de `code`: el motor ya
          // hace upsert por (periodization_id, code) (plan-warnings.ts), pero
          // el índice evita una key de React duplicada si algo se cuela.
          <li key={`${w.code}-${i}`} className="flex gap-2">
            <span
              className="mt-[7px] size-1.5 shrink-0 rounded-full bg-amber-500/70"
              aria-hidden="true"
            />
            <p className="text-sm leading-snug text-muted-foreground">
              {title ? (
                <span className="font-medium text-foreground">{title}. </span>
              ) : null}
              {w.message}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

function HeaderContent({ count }: { count: number }) {
  return (
    <>
      <AlertTriangle
        className="size-4 shrink-0 text-amber-600 dark:text-amber-400"
        aria-hidden="true"
      />
      <span className="text-sm font-medium text-foreground">
        Avisos del motor de planificación
      </span>
      <span className="font-mono text-xs tabular-nums text-muted-foreground">
        {count}
      </span>
    </>
  );
}

export function PlanWarnings({ warnings }: { warnings: PlanWarningRow[] }) {
  if (!warnings || warnings.length === 0) return null;

  const wrapperCls =
    // `scroll-mt` = alto de la cabecera sticky del plan (+ la barrita móvil
    // en el teléfono): sin él, el ancla #plan-avisos (KPI "Avisos" de la
    // cabina) deja el bloque escondido justo debajo de lo que va fijo.
    "scroll-mt-32 rounded-md border border-amber-300/60 bg-amber-50/70 px-3 py-2 dark:border-amber-700/50 dark:bg-amber-950/25";

  // Con uno o dos avisos, plegarlos cuesta más de lo que ahorra: se ven enteros.
  if (warnings.length <= COLLAPSE_FROM) {
    return (
      <section id="plan-avisos" aria-label="Avisos del plan" className={wrapperCls}>
        <div className="mb-1.5 flex items-center gap-2">
          <HeaderContent count={warnings.length} />
        </div>
        <WarningItems warnings={warnings} />
      </section>
    );
  }

  // Mismo patrón que el <details> del panel de diales (coach-dials-panel.tsx):
  // arranca PLEGADO — con seis o siete avisos, la banda desplazaba la pantalla
  // entera hacia abajo en todas las pestañas.
  return (
    <section id="plan-avisos" aria-label="Avisos del plan" className={wrapperCls}>
      <details className="group/warnings">
        <summary className="flex cursor-pointer list-none items-center gap-2 pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden">
          <HeaderContent count={warnings.length} />
          <ChevronDown
            className="size-3.5 shrink-0 text-muted-foreground transition-transform group-open/warnings:rotate-180"
            aria-hidden="true"
          />
        </summary>
        <div className="mt-1.5">
          <WarningItems warnings={warnings} />
        </div>
      </details>
    </section>
  );
}
