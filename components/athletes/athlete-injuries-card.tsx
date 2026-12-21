"use client";

/**
 * Card «Lesiones» de la ficha del atleta: cada lesión con sus ETAPAS (aguda →
 * controlada → vuelta → alta, con fechas previstas), lo que no puede hacer en
 * la etapa en la que está, su plan de gestión (tejido, «cómo la llevamos»,
 * escalera de vuelta) y las carreras que caen dentro, cada una con su
 * decisión. Gestión de lesiones L1 (docs/specs/gestion-de-lesiones/
 * propuesta.md §3, aprobado el 22-oct-2026).
 *
 * El alta trae una PLANTILLA de etapas por tejido (punto de partida que él
 * retoca). «Pasa · Una semana más · Atrás» es el único gesto que mueve la
 * etapa; nunca se pasa sola. iPad táctil: todo se toca (pointer-coarse:h-11),
 * nada depende del hover. El coach nunca ve un código crudo: los chips llevan
 * su etiqueta.
 *
 * FAIL-SOFT: con `available = false` (migración sin aplicar) la card se pinta
 * como pista en vez de romper la página del atleta.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, HeartPulse, Loader2, Pencil, Plus, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";

import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { cargaDeLaEtapa, cargaEnLaFecha } from "@/lib/athletes/lesiones/carga-por-etapa";
import {
  BODY_ZONES,
  BODY_ZONE_LABEL,
  COACH_RESTRICTION_ALIASES,
  DISCIPLINE_LABEL,
  EVITAR_MAX_LEN,
  INJURY_SEVERITIES,
  INJURY_SEVERITY_LABEL,
  INJURY_SIDES,
  INJURY_SIDE_LABEL,
  RESTRICTION_DISCIPLINES,
  compileRestrictions,
  isHardRestriction,
  isValidRestrictionCode,
  ladoConcordado,
  restrictionLabel,
  type AthleteInjuryRow,
  type BodyZone,
  type InjurySeverity,
  type InjurySide,
  type RestrictionDiscipline,
} from "@/lib/athletes/injuries";
import {
  DECISIONES_DE_CARRERA,
  DECISION_DE_CARRERA_LABEL,
  ETAPAS,
  ETAPA_LABEL,
  GESTOS_DE_ETAPA,
  GESTO_LABEL,
  INICIOS,
  INICIO_LABEL,
  OBJETIVOS_DE_GESTION,
  OBJETIVO_LABEL,
  TEJIDOS,
  TEJIDO_LABEL,
  carreraDentroDeLaLesion,
  etapaActual,
  plantillaConFechas,
  plantillaDeEtapas,
  tocaPreguntarSiPasa,
  umbralDeDolor,
  type DecisionDeCarrera,
  type Etapa,
  type GestoDeEtapa,
  type Inicio,
  type ObjetivoDeGestion,
  type MaterialParaPlantilla,
  type Tejido,
} from "@/lib/athletes/lesiones/etapas";
import type { ContextoDeLaFichaDeLesiones } from "@/lib/athletes/lesiones/lesiones-queries";
import {
  createAthleteInjury,
  decidirCarreraDeLaLesionAction,
  deleteAthleteInjury,
  pasarDeEtapaAction,
  resolveAthleteInjury,
  updateAthleteInjury,
  type EtapaInput,
} from "@/app/(app)/athletes/[id]/injuries-actions";
import { todayIso } from "@/lib/periodization/utils";

interface AthleteInjuriesCardProps {
  athleteId: string;
  injuries: AthleteInjuryRow[];
  /** `false` = la tabla `athlete_injuries` todavía no existe en esta BD. */
  available: boolean;
  /**
   * `true` = la lectura FALLÓ de verdad (timeout, conexión, RLS). Distinto de
   * `available: false`, que es «aún no desplegado» y es fail-soft deliberado.
   */
  readError?: boolean;
  /** Sus carreras, lo decidido con cada una y sus familias (para la escalera de vuelta). */
  contexto?: ContextoDeLaFichaDeLesiones | null;
  /** Hoy, del servidor (para no discrepar entre servidor y navegador). */
  hoy?: string;
  /** Su material (`equipment_profile`): la plantilla de la clavícula lee si tiene rodillo. */
  material?: MaterialParaPlantilla | null;
}

const ETAPA_CLASS: Record<Etapa, string> = {
  aguda: "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300",
  controlada: "border-orange-500/40 bg-orange-500/10 text-orange-700 dark:text-orange-300",
  vuelta: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
  alta: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
};

const MONTHS_SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

function fechaCorta(iso: string | null): string {
  if (!iso) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return `${Number(m[3])} ${MONTHS_SHORT[Number(m[2]) - 1]}`;
}

const TOQUE = "pointer-coarse:h-11 pointer-coarse:px-3";

/** Un grupo de chips de una sola elección (o ninguna, si `vacio`). */
function Chips<T extends string>({
  opciones,
  valor,
  etiqueta,
  onChange,
  vacio,
  disabled,
  aria,
}: {
  opciones: readonly T[];
  valor: T | null;
  etiqueta: (v: T) => string;
  onChange: (v: T | null) => void;
  vacio?: string;
  disabled?: boolean;
  aria: string;
}) {
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={aria}>
      {vacio ? (
        <button
          type="button"
          role="radio"
          aria-checked={valor == null}
          disabled={disabled}
          onClick={() => onChange(null)}
          className={cn(
            "inline-flex h-8 items-center rounded-md border px-2.5 text-xs font-medium",
            TOQUE,
            valor == null ? "border-foreground/30 bg-foreground text-background" : "border-border bg-background text-muted-foreground",
          )}
        >
          {vacio}
        </button>
      ) : null}
      {opciones.map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={valor === o}
          disabled={disabled}
          onClick={() => onChange(o)}
          className={cn(
            "inline-flex h-8 items-center rounded-md border px-2.5 text-xs font-medium",
            TOQUE,
            valor === o ? "border-foreground/30 bg-foreground text-background" : "border-border bg-background text-muted-foreground",
          )}
        >
          {etiqueta(o)}
        </button>
      ))}
    </div>
  );
}

export function AthleteInjuriesCard({ athleteId, injuries, available, readError = false, contexto = null, hoy, material = null }: AthleteInjuriesCardProps) {
  const [openForm, setOpenForm] = React.useState<{ mode: "create" } | { mode: "edit"; injury: AthleteInjuryRow } | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [, startTransition] = React.useTransition();
  const router = useRouter();
  const dia = hoy ?? todayIso();

  if (!available) {
    return (
      <div className="flex flex-col items-center gap-2 py-8 text-center">
        <HeartPulse className="size-6 text-muted-foreground" aria-hidden />
        <p className="text-sm font-medium text-foreground">Las lesiones todavía no están disponibles.</p>
        <p className="max-w-md text-xs text-muted-foreground">Falta la migración de la ficha deportiva.</p>
      </div>
    );
  }

  // ANTES que cualquier resumen: si la lectura falló, callar el número.
  if (readError) {
    return (
      <div role="alert" className="flex flex-col items-center gap-2 py-8 text-center">
        <TriangleAlert className="size-6 text-amber-600 dark:text-amber-400" aria-hidden />
        <p className="text-sm font-medium text-foreground">No se pudieron leer las lesiones de este atleta.</p>
        <p className="max-w-md text-xs text-muted-foreground">
          Esto <strong>no</strong> significa que no tenga ninguna — la consulta falló. Vuelve a cargar la página; si sigue igual,
          revísalo antes de planificarle.
        </p>
      </div>
    );
  }

  const vigentes = injuries.filter((i) => i.status !== "historica");
  const historicas = injuries.filter((i) => i.status === "historica");

  function correr(
    id: string,
    fn: () => Promise<{ ok: boolean; error?: string }>,
    ok: string | { titulo: string; detalle: string },
  ) {
    setBusyId(id);
    startTransition(async () => {
      const r = await fn();
      setBusyId(null);
      if (!r.ok) toast.error(r.error ?? "No se pudo.");
      else {
        if (typeof ok === "string") toast.success(ok);
        else toast.success(ok.titulo, { description: ok.detalle });
        // La tarjeta lee de la página: se pide ya, sin esperar a la siguiente acción.
        router.refresh();
      }
    });
  }

  function handleDelete(injury: AthleteInjuryRow) {
    const nombre = injury.title || BODY_ZONE_LABEL[injury.body_zone];
    if (!window.confirm(`¿Borrar la lesión "${nombre}"? No se puede deshacer.`)) return;
    correr(injury.id, () => deleteAthleteInjury(injury.id, athleteId), "Lesión borrada");
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Sin ninguna, el estado vacío de abajo lo dice UNA vez (antes salía
            «Sin lesiones activas» aquí y «Sin lesiones registradas» debajo). */}
        {injuries.length > 0 ? (
          <div className="flex items-center gap-2">
            {vigentes.length > 0 ? <TriangleAlert className="size-4 text-red-500" aria-hidden /> : <HeartPulse className="size-4 text-muted-foreground" aria-hidden />}
            <span className="text-sm font-medium text-foreground">
              {vigentes.length > 0 ? `${vigentes.length} ${vigentes.length === 1 ? "lesión activa" : "lesiones activas"}` : "Sin lesiones activas"}
              {historicas.length > 0 ? <span className="text-muted-foreground"> · {historicas.length} en el historial</span> : null}
            </span>
          </div>
        ) : null}
        <Button variant="outline" size="sm" className={cn(TOQUE, "ml-auto")} onClick={() => setOpenForm({ mode: "create" })} data-ayuda="lesion-anadir">
          <Plus aria-hidden="true" />
          Añadir lesión
        </Button>
      </div>

      {injuries.length === 0 ? (
        <div className="mt-2 flex flex-col items-center gap-1 px-3 py-3 text-center">
          <HeartPulse className="size-5 text-muted-foreground" aria-hidden />
          <p className="text-sm font-medium text-foreground">Sin lesiones registradas.</p>
        </div>
      ) : (
        <div className="mt-2 flex flex-col gap-2">
          {vigentes.map((i) => (
            <InjuryRow
              key={i.id}
              injury={i}
              hoy={dia}
              athleteId={athleteId}
              contexto={contexto}
              busy={busyId === i.id}
              onEdit={() => setOpenForm({ mode: "edit", injury: i })}
              onAlta={() => correr(i.id, () => resolveAthleteInjury(i.id, athleteId, dia), { titulo: "Alta dada", detalle: "La lesión pasa al historial." })}
              onGesto={(g) => correr(i.id, () => pasarDeEtapaAction(i.id, athleteId, g), GESTO_LABEL[g])}
              onDelete={() => handleDelete(i)}
            />
          ))}
          {historicas.length > 0 ? (
            <>
              <p className="mt-2 text-xs font-medium text-muted-foreground">Historial</p>
              {historicas.map((i) => (
                <InjuryRow
                  key={i.id}
                  injury={i}
                  hoy={dia}
                  athleteId={athleteId}
                  contexto={null}
                  busy={busyId === i.id}
                  onEdit={() => setOpenForm({ mode: "edit", injury: i })}
                  onDelete={() => handleDelete(i)}
                  faded
                />
              ))}
            </>
          ) : null}
        </div>
      )}

      <InjuryDialog athleteId={athleteId} hoy={dia} familias={contexto?.familias ?? []} material={material} state={openForm} onClose={() => setOpenForm(null)} />
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Una lesión                                                                  */
/* -------------------------------------------------------------------------- */

interface InjuryRowProps {
  injury: AthleteInjuryRow;
  hoy: string;
  athleteId: string;
  contexto: ContextoDeLaFichaDeLesiones | null;
  busy: boolean;
  onEdit: () => void;
  onAlta?: () => void;
  onGesto?: (g: GestoDeEtapa) => void;
  onDelete: () => void;
  faded?: boolean;
}

function InjuryRow({ injury, hoy, athleteId, contexto, busy, onEdit, onAlta, onGesto, onDelete, faded }: InjuryRowProps) {
  const zona = BODY_ZONE_LABEL[injury.body_zone] ?? injury.body_zone;
  const lado = injury.side ? ` · ${ladoConcordado(injury.body_zone, injury.side)}` : "";
  const etapas = injury.etapas ?? [];
  const actual = etapaActual({ etapas, etapa_actual_id: injury.etapa_actual_id ?? null });
  const codes = actual?.restrictions ?? [];
  const soloAviso = new Set(actual?.solo_aviso ?? []);
  const preguntar = !faded && tocaPreguntarSiPasa({ etapas, etapa_actual_id: injury.etapa_actual_id ?? null }, hoy);
  const umbral = actual ? umbralDeDolor(injury.tejido ?? null, actual.umbral_dolor) : null;
  const familia = actual?.vuelta_family_id ? contexto?.familias.find((f) => f.id === actual.vuelta_family_id)?.nombre : null;
  // La carga de la etapa HOY (carga-por-etapa.ts): lo que baja aunque no haya restricciones escritas.
  const carga = !faded ? cargaEnLaFecha(injury, hoy, hoy) : null;

  return (
    <div className={cn("flex flex-col gap-2 rounded-xl bg-card shadow-tarjeta p-3", faded && "opacity-70")} data-lesion={injury.id}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            {actual ? (
              <Badge variant="outline" className={ETAPA_CLASS[actual.etapa]}>
                {ETAPA_LABEL[actual.etapa]}
              </Badge>
            ) : null}
            <span className="text-sm font-medium text-foreground">
              {zona}
              {lado}
            </span>
            {injury.severity ? <span className="text-xs text-muted-foreground">({INJURY_SEVERITY_LABEL[injury.severity].toLowerCase()})</span> : null}
            {injury.tejido ? <span className="text-xs text-muted-foreground">· {TEJIDO_LABEL[injury.tejido]}</span> : null}
          </div>
          {injury.title ? <span className="text-xs text-foreground">{injury.title}</span> : null}
          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
            {injury.started_on ? `desde ${fechaCorta(injury.started_on)}` : "sin fecha de inicio"}
            {injury.resolved_on ? ` · alta ${fechaCorta(injury.resolved_on)}` : injury.alta_prevista ? ` · alta prevista ${fechaCorta(injury.alta_prevista)}` : ""}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {onAlta ? (
            <Button type="button" variant="ghost" size="sm" className={TOQUE} onClick={onAlta} disabled={busy}>
              <CircleCheck className="size-3.5" aria-hidden />
              Dar el alta
            </Button>
          ) : null}
          <Button type="button" variant="ghost" size="sm" className={TOQUE} onClick={onEdit} disabled={busy} aria-label="Editar">
            <Pencil className="size-3.5" aria-hidden />
          </Button>
          <Button type="button" variant="ghost" size="sm" className={cn(TOQUE, "text-destructive hover:text-destructive")} onClick={onDelete} disabled={busy} aria-label="Borrar">
            {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Trash2 className="size-3.5" aria-hidden />}
          </Button>
        </div>
      </div>

      {/* Las etapas, en orden, con su fecha prevista; la actual resaltada. */}
      {etapas.length > 0 ? (
        <ol className="flex flex-wrap gap-1.5" aria-label="Etapas">
          {etapas.map((s) => (
            <li
              key={s.id}
              aria-current={actual?.id === s.id ? "step" : undefined}
              className={cn(
                "rounded-md border px-2 py-1 text-[11px] tabular-nums",
                actual?.id === s.id ? cn(ETAPA_CLASS[s.etapa], "font-semibold") : "border-dashed border-border text-muted-foreground",
              )}
            >
              {ETAPA_LABEL[s.etapa]} · {fechaCorta(s.inicio_real ?? s.inicio_previsto)}
              {s.fin_real ?? s.fin_previsto ? `–${fechaCorta(s.fin_real ?? s.fin_previsto)}` : ""}
            </li>
          ))}
        </ol>
      ) : null}

      {carga ? (
        <div className="flex flex-wrap items-center gap-1.5" data-carga-de-la-etapa>
          {carga.disciplinas.map((d) => (
            <Badge key={d} variant="outline" className="border-amber-500/40 bg-amber-500/10 font-normal text-amber-800 dark:text-amber-200">
              {DISCIPLINE_LABEL[d]} {carga.factor <= 0 ? "no" : `${Math.round(carga.factor * 100)} %`}
              {carga.topeZona ? ` · ≤${carga.topeZona}` : ""}
              {carga.factor > 0 && carga.numeros.semanasHasta100 != null ? ` · sem ${carga.semana + 1}/${carga.numeros.semanasHasta100}` : ""}
            </Badge>
          ))}
        </div>
      ) : null}

      {codes.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {codes.map((code) => (
            <Badge
              key={code}
              variant="outline"
              className={cn(
                "font-normal",
                !soloAviso.has(code) && isHardRestriction(code)
                  ? "border-red-500/30 bg-red-500/5 text-red-600 dark:text-red-400"
                  : "border-border bg-muted/50 text-muted-foreground",
              )}
            >
              {restrictionLabel(code)}
              {soloAviso.has(code) ? " · aviso" : ""}
            </Badge>
          ))}
        </div>
      ) : actual && actual.etapa !== "alta" && !carga ? (
        <span className="text-[11px] text-muted-foreground">Sin restricciones en esta etapa: no cambia el plan.</span>
      ) : null}

      {!faded ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          <span className={cn(!injury.objetivo_gestion && "font-medium text-amber-700 dark:text-amber-300")}>
            {injury.objetivo_gestion ? OBJETIVO_LABEL[injury.objetivo_gestion] : "Sin plan de gestión"}
          </span>
          {umbral != null ? <span>Dolor ≤{umbral}/10</span> : null}
          {actual?.criterio_paso ? <span>{actual.criterio_paso}</span> : null}
          {familia ? <span>Vuelta: {familia}</span> : null}
        </div>
      ) : null}

      {onGesto && actual && actual.etapa !== "alta" ? (
        <div className={cn("flex flex-wrap items-center gap-1.5", preguntar && "rounded-md border border-amber-500/40 bg-amber-500/5 p-1.5")} data-pasar-de-etapa>
          {preguntar ? <span className="px-1 text-xs font-medium text-amber-800 dark:text-amber-200">¿Pasa?</span> : null}
          {GESTOS_DE_ETAPA.map((g) => (
            <Button key={g} type="button" size="sm" variant={preguntar && g === "pasa" ? "default" : "outline"} className={TOQUE} disabled={busy} onClick={() => onGesto(g)}>
              {GESTO_LABEL[g]}
            </Button>
          ))}
        </div>
      ) : null}

      {!faded ? <CarrerasDeLaLesion injury={injury} hoy={hoy} athleteId={athleteId} contexto={contexto} /> : null}

      {injury.nota_para_atleta ? (
        <p className="rounded bg-sky-500/10 px-2 py-1 text-xs text-sky-900 dark:text-sky-100">
          <span className="font-medium">Atleta: </span>
          {injury.nota_para_atleta}
        </p>
      ) : null}
      {injury.notes ? <p className="whitespace-pre-wrap text-xs text-muted-foreground">{injury.notes}</p> : null}
    </div>
  );
}

/** Las carreras que caen dentro de la lesión, cada una con su decisión (decisión 11). */
function CarrerasDeLaLesion({
  injury,
  hoy,
  athleteId,
  contexto,
}: {
  injury: AthleteInjuryRow;
  hoy: string;
  athleteId: string;
  contexto: ContextoDeLaFichaDeLesiones | null;
}) {
  const [guardando, setGuardando] = React.useState<string | null>(null);
  const [locales, setLocales] = React.useState<Record<string, DecisionDeCarrera>>({});
  if (!contexto) return null;
  if (contexto.error) {
    return <p className="text-[11px] text-amber-700 dark:text-amber-300">No se pudieron leer sus carreras.</p>;
  }
  const dentro = contexto.carreras.filter((c) => carreraDentroDeLaLesion(c.fecha, hoy, injury.alta_prevista ?? null));
  if (dentro.length === 0) return null;
  const decidida = (carreraId: string): DecisionDeCarrera =>
    locales[carreraId] ?? contexto.decisiones.find((d) => d.injuryId === injury.id && d.carreraId === carreraId)?.decision ?? "pendiente";

  async function decidir(carreraId: string, decision: DecisionDeCarrera) {
    setGuardando(carreraId);
    const r = await decidirCarreraDeLaLesionAction({ athleteId, injuryId: injury.id, carreraId, decision });
    setGuardando(null);
    if (!r.ok) toast.error(r.error);
    else setLocales((p) => ({ ...p, [carreraId]: decision }));
  }

  return (
    <div className="flex flex-col gap-1.5 rounded-md border border-border bg-muted/20 p-2" data-carreras-de-la-lesion>
      {dentro.map((c) => {
        const d = decidida(c.carreraId);
        return (
          <div key={c.carreraId} className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-medium text-foreground">{c.nombre}</span>
              <span className="font-mono tabular-nums text-muted-foreground">{fechaCorta(c.fecha)}</span>
              {c.prioridad ? <span className="rounded bg-muted px-1 text-[10px] font-semibold">{c.prioridad}</span> : null}
              {d === "pendiente" ? <span className="rounded bg-amber-500/20 px-1.5 text-[10px] font-medium text-amber-900 dark:text-amber-100">Pendiente</span> : null}
              {guardando === c.carreraId ? <Loader2 className="size-3 animate-spin" aria-hidden /> : null}
            </div>
            <Chips
              aria={`Qué pasa con ${c.nombre}`}
              opciones={DECISIONES_DE_CARRERA}
              valor={d}
              etiqueta={(v) => DECISION_DE_CARRERA_LABEL[v]}
              disabled={guardando != null}
              onChange={(v) => v && v !== d && void decidir(c.carreraId, v)}
            />
          </div>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Alta y edición                                                              */
/* -------------------------------------------------------------------------- */

interface InjuryDialogProps {
  athleteId: string;
  hoy: string;
  familias: ContextoDeLaFichaDeLesiones["familias"];
  material: MaterialParaPlantilla | null;
  state: { mode: "create" } | { mode: "edit"; injury: AthleteInjuryRow } | null;
  onClose: () => void;
}

function InjuryDialog({ athleteId, hoy, familias, material, state, onClose }: InjuryDialogProps) {
  const editing = state?.mode === "edit" ? state.injury : null;
  return (
    <Dialog open={state !== null} onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{editing ? "Editar lesión" : "Nueva lesión"}</DialogTitle>
        </DialogHeader>
        {/* Se REMONTA con `key` en vez de sincronizar estado con un efecto. */}
        {state ? <InjuryForm key={editing ? editing.id : "create"} athleteId={athleteId} hoy={hoy} familias={familias} material={material} injury={editing} onClose={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}

/** Una etapa en el formulario. */
interface EtapaDelFormulario {
  clave: string;
  etapa: Etapa;
  inicio_previsto: string;
  fin_previsto: string;
  inicio_real: string | null;
  fin_real: string | null;
  codes: string[];
  soloAviso: string[];
  vuelta_family_id: string | null;
  vuelta_peldano_inicial: string;
  vuelta_ritmo: string;
  umbral_dolor: string;
  criterio_paso: string;
  politica: unknown;
}

let claveSiguiente = 0;
const nuevaClave = () => `e${++claveSiguiente}`;

function etapaVacia(etapa: Etapa, inicio: string): EtapaDelFormulario {
  return {
    clave: nuevaClave(),
    etapa,
    inicio_previsto: inicio,
    fin_previsto: "",
    inicio_real: null,
    fin_real: null,
    codes: [],
    soloAviso: [],
    vuelta_family_id: null,
    vuelta_peldano_inicial: "",
    vuelta_ritmo: "",
    umbral_dolor: "",
    criterio_paso: "",
    politica: { excepciones: [] },
  };
}

function etapasDeLaLesion(injury: AthleteInjuryRow | null, hoy: string): { etapas: EtapaDelFormulario[]; actual: number } {
  if (!injury || (injury.etapas ?? []).length === 0) return { etapas: [etapaVacia("aguda", injury?.started_on ?? hoy)], actual: 0 };
  const es = injury.etapas;
  const act = etapaActual({ etapas: es, etapa_actual_id: injury.etapa_actual_id ?? null });
  return {
    etapas: es.map((s) => ({
      clave: nuevaClave(),
      etapa: s.etapa,
      inicio_previsto: s.inicio_previsto ?? "",
      fin_previsto: s.fin_previsto ?? "",
      inicio_real: s.inicio_real,
      fin_real: s.fin_real,
      codes: [...s.restrictions],
      soloAviso: [...s.solo_aviso],
      vuelta_family_id: s.vuelta_family_id,
      vuelta_peldano_inicial: s.vuelta_peldano_inicial != null ? String(s.vuelta_peldano_inicial) : "",
      vuelta_ritmo: s.vuelta_ritmo != null ? String(s.vuelta_ritmo) : "",
      umbral_dolor: s.umbral_dolor != null ? String(s.umbral_dolor) : "",
      criterio_paso: s.criterio_paso ?? "",
      politica: s.politica ?? { excepciones: [] },
    })),
    actual: Math.max(0, es.findIndex((s) => s.id === act?.id)),
  };
}

const entero = (v: string): number | null => (v.trim() === "" || !Number.isFinite(Number(v)) ? null : Math.round(Number(v)));

interface InjuryFormProps {
  athleteId: string;
  hoy: string;
  familias: ContextoDeLaFichaDeLesiones["familias"];
  material: MaterialParaPlantilla | null;
  injury: AthleteInjuryRow | null;
  onClose: () => void;
}

function InjuryForm({ athleteId, hoy, familias, material, injury: editing, onClose }: InjuryFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);

  const [bodyZone, setBodyZone] = React.useState<BodyZone>(editing?.body_zone ?? "rodilla");
  const [side, setSide] = React.useState<InjurySide | "">(editing?.side ?? "");
  const [severity, setSeverity] = React.useState<InjurySeverity | "">(editing?.severity ?? "");
  const [title, setTitle] = React.useState(editing?.title ?? "");
  const [notes, setNotes] = React.useState(editing?.notes ?? "");
  const [notaAtleta, setNotaAtleta] = React.useState(editing?.nota_para_atleta ?? "");
  const [startedOn, setStartedOn] = React.useState(editing?.started_on ?? (editing ? "" : hoy));
  const [tejido, setTejido] = React.useState<Tejido | null>(editing?.tejido ?? null);
  const [inicio, setInicio] = React.useState<Inicio | null>(editing?.inicio ?? null);
  const [objetivo, setObjetivo] = React.useState<ObjetivoDeGestion | null>(editing?.objetivo_gestion ?? null);
  const inicial = React.useMemo(() => etapasDeLaLesion(editing, hoy), [editing, hoy]);
  const [etapas, setEtapas] = React.useState<EtapaDelFormulario[]>(inicial.etapas);
  const [actual, setActual] = React.useState(inicial.actual);
  const [tocadas, setTocadas] = React.useState(editing != null);

  function aplicarPlantilla(t: Tejido, zona: BodyZone = bodyZone) {
    const desde = startedOn || hoy;
    const p = plantillaConFechas(plantillaDeEtapas(t, zona, material), desde);
    setEtapas(
      p.map((x) => ({
        ...etapaVacia(x.etapa, x.inicio_previsto),
        fin_previsto: x.fin_previsto ?? "",
        codes: [...x.restrictions],
        criterio_paso: x.criterio_paso ?? "",
      })),
    );
    setActual(0);
  }

  function elegirTejido(t: Tejido | null) {
    setTejido(t);
    // En el alta, mientras no las haya tocado, el tejido trae su plantilla.
    if (t && !tocadas) aplicarPlantilla(t);
  }

  function cambiarEtapa(i: number, cambio: Partial<EtapaDelFormulario>) {
    setTocadas(true);
    setEtapas((es) => es.map((e, k) => (k === i ? { ...e, ...cambio } : e)));
  }

  function quitarEtapa(i: number) {
    setTocadas(true);
    setEtapas((es) => es.filter((_, k) => k !== i));
    setActual((a) => (a >= i && a > 0 ? a - 1 : a));
  }

  function anadirEtapa() {
    setTocadas(true);
    setEtapas((es) => {
      const ultima = es[es.length - 1];
      const siguiente: Etapa = ultima ? (ETAPAS[Math.min(ETAPAS.indexOf(ultima.etapa) + 1, ETAPAS.length - 1)] ?? "alta") : "aguda";
      return [...es, etapaVacia(siguiente, ultima?.fin_previsto || "")];
    });
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (etapas.length === 0) {
      setError("Añade al menos una etapa.");
      return;
    }
    const payloadEtapas: EtapaInput[] = etapas.map((s) => ({
      etapa: s.etapa,
      inicio_previsto: s.inicio_previsto || null,
      fin_previsto: s.fin_previsto || null,
      inicio_real: s.inicio_real,
      fin_real: s.fin_real,
      restrictions: s.codes,
      solo_aviso: s.soloAviso.filter((c) => s.codes.includes(c)),
      politica: s.politica as EtapaInput["politica"],
      vuelta_family_id: s.etapa === "vuelta" ? s.vuelta_family_id : null,
      vuelta_peldano_inicial: entero(s.vuelta_peldano_inicial),
      vuelta_ritmo: entero(s.vuelta_ritmo),
      umbral_dolor: entero(s.umbral_dolor),
      criterio_paso: s.criterio_paso.trim() || null,
    }));
    // La etapa en la que está ya ha empezado de verdad.
    const actualEtapa = payloadEtapas[actual];
    if (actualEtapa && !actualEtapa.inicio_real) actualEtapa.inicio_real = actualEtapa.inicio_previsto ?? (startedOn || hoy);
    const payload = {
      athleteId,
      body_zone: bodyZone,
      side: side === "" ? null : side,
      severity: severity === "" ? null : severity,
      title: title.trim() === "" ? null : title.trim(),
      notes: notes.trim() === "" ? null : notes.trim(),
      nota_para_atleta: notaAtleta.trim() === "" ? null : notaAtleta.trim(),
      started_on: startedOn === "" ? null : startedOn,
      tejido,
      inicio,
      objetivo_gestion: objetivo,
      etapas: payloadEtapas,
      actual: actual + 1,
    };
    startTransition(async () => {
      const r = editing ? await updateAthleteInjury(editing.id, payload) : await createAthleteInjury(payload);
      if (!r.ok) {
        setError(r.error);
        toast.error(r.error);
        return;
      }
      toast.success(editing ? "Lesión actualizada" : "Lesión registrada");
      router.refresh();
      onClose();
    });
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="injury-zone">Zona</Label>
          <Select value={bodyZone} onValueChange={(v: string | null) => v && setBodyZone(v as BodyZone)} disabled={isPending}>
            <SelectTrigger id="injury-zone" className="w-full" data-ayuda="lesion-zona">
              <SelectValue>{BODY_ZONE_LABEL[bodyZone]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {BODY_ZONES.map((z) => (
                <SelectItem key={z} value={z}>
                  {BODY_ZONE_LABEL[z]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="injury-side">Lado</Label>
          <Select value={side === "" ? "__none__" : side} onValueChange={(v: string | null) => setSide(!v || v === "__none__" ? "" : (v as InjurySide))} disabled={isPending}>
            <SelectTrigger id="injury-side" className="w-full">
              <SelectValue placeholder="No aplica">{side ? INJURY_SIDE_LABEL[side] : <span className="text-muted-foreground">No aplica</span>}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">
                <span className="text-muted-foreground">No aplica</span>
              </SelectItem>
              {INJURY_SIDES.map((s) => (
                <SelectItem key={s} value={s}>
                  {INJURY_SIDE_LABEL[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="injury-severity">Gravedad</Label>
          <Select
            value={severity === "" ? "__none__" : severity}
            onValueChange={(v: string | null) => setSeverity(!v || v === "__none__" ? "" : (v as InjurySeverity))}
            disabled={isPending}
          >
            <SelectTrigger id="injury-severity" className="w-full">
              <SelectValue placeholder="Sin especificar">{severity ? INJURY_SEVERITY_LABEL[severity] : <span className="text-muted-foreground">Sin especificar</span>}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">
                <span className="text-muted-foreground">Sin especificar</span>
              </SelectItem>
              {INJURY_SEVERITIES.map((s) => (
                <SelectItem key={s} value={s}>
                  {INJURY_SEVERITY_LABEL[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr]">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="injury-title">Diagnóstico</Label>
          <Input id="injury-title" data-ayuda="lesion-diagnostico" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Tendinopatía rotuliana" disabled={isPending} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="injury-started">Desde</Label>
          <Input id="injury-started" type="date" value={startedOn} onChange={(e) => setStartedOn(e.target.value)} disabled={isPending} />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label>Tejido</Label>
        <Chips aria="Tejido" opciones={TEJIDOS} valor={tejido} etiqueta={(v) => TEJIDO_LABEL[v]} onChange={elegirTejido} vacio="Sin decir" disabled={isPending} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label>Inicio</Label>
        <Chips aria="Inicio" opciones={INICIOS} valor={inicio} etiqueta={(v) => INICIO_LABEL[v]} onChange={setInicio} vacio="Sin decir" disabled={isPending} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label>Cómo la llevamos</Label>
        <Chips aria="Cómo la llevamos" opciones={OBJETIVOS_DE_GESTION} valor={objetivo} etiqueta={(v) => OBJETIVO_LABEL[v]} onChange={setObjetivo} vacio="Sin decidir" disabled={isPending} />
      </div>

      <div className="flex flex-col gap-2" data-etapas-del-formulario>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label>Etapas</Label>
          <div className="flex flex-wrap gap-1.5">
            <Button type="button" size="sm" variant="outline" className={TOQUE} disabled={isPending || !tejido} onClick={() => tejido && aplicarPlantilla(tejido)}>
              Plantilla {tejido ? `de ${TEJIDO_LABEL[tejido].toLowerCase()}` : ""}
            </Button>
            <Button type="button" size="sm" variant="outline" className={TOQUE} disabled={isPending || etapas.length >= 12} onClick={anadirEtapa}>
              <Plus aria-hidden />
              Etapa
            </Button>
          </div>
        </div>
        {etapas.map((s, i) => (
          <EtapaEditor
            key={s.clave}
            s={s}
            esActual={i === actual}
            tejido={tejido}
            zona={bodyZone}
            familias={familias}
            disabled={isPending}
            onCambio={(c) => cambiarEtapa(i, c)}
            onActual={() => {
              setTocadas(true);
              setActual(i);
            }}
            onQuitar={etapas.length > 1 ? () => quitarEtapa(i) : undefined}
          />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="injury-nota-atleta">Para el atleta</Label>
          <Textarea id="injury-nota-atleta" rows={3} value={notaAtleta} onChange={(e) => setNotaAtleta(e.target.value)} maxLength={500} disabled={isPending} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="injury-notes">Tus notas</Label>
          <Textarea id="injury-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} disabled={isPending} />
        </div>
      </div>

      {error ? (
        <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <DialogFooter>
        <Button type="button" variant="outline" className={TOQUE} onClick={onClose} disabled={isPending}>
          Cancelar
        </Button>
        <Button type="submit" className={TOQUE} disabled={isPending} data-ayuda="lesion-guardar">
          {isPending ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden />
              Guardando…
            </>
          ) : editing ? (
            "Guardar cambios"
          ) : (
            "Registrar lesión"
          )}
        </Button>
      </DialogFooter>
    </form>
  );
}

/* -------------------------------------------------------------------------- */
/* Una etapa en el formulario                                                  */
/* -------------------------------------------------------------------------- */

function EtapaEditor({
  s,
  esActual,
  tejido,
  zona,
  familias,
  disabled,
  onCambio,
  onActual,
  onQuitar,
}: {
  s: EtapaDelFormulario;
  esActual: boolean;
  tejido: Tejido | null;
  zona: string;
  familias: ContextoDeLaFichaDeLesiones["familias"];
  disabled: boolean;
  onCambio: (c: Partial<EtapaDelFormulario>) => void;
  onActual: () => void;
  onQuitar?: () => void;
}) {
  const umbralTejido = umbralDeDolor(tejido, null);
  return (
    <div className={cn("flex flex-col gap-2 rounded-md border p-2.5", esActual ? "border-foreground/40 bg-muted/40 ring-1 ring-foreground/20" : "border-border bg-muted/10")} data-etapa={s.etapa}>
      <div className="flex flex-wrap items-center gap-2">
        <Chips aria="Etapa" opciones={ETAPAS} valor={s.etapa} etiqueta={(v) => ETAPA_LABEL[v]} onChange={(v) => v && onCambio({ etapa: v })} disabled={disabled} />
        <div className="ml-auto flex items-center gap-1">
          <Button type="button" size="sm" variant={esActual ? "default" : "outline"} className={TOQUE} aria-pressed={esActual} onClick={onActual} disabled={disabled}>
            Está aquí
          </Button>
          {onQuitar ? (
            <Button type="button" size="sm" variant="ghost" className={cn(TOQUE, "text-destructive")} onClick={onQuitar} disabled={disabled} aria-label="Quitar etapa">
              <Trash2 className="size-3.5" aria-hidden />
            </Button>
          ) : null}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="flex flex-col gap-1">
          <Label className="text-[11px]">Desde (prevista)</Label>
          <Input type="date" value={s.inicio_previsto} onChange={(e) => onCambio({ inicio_previsto: e.target.value })} disabled={disabled} />
        </div>
        <div className="flex flex-col gap-1">
          <Label className="text-[11px]">Hasta (prevista)</Label>
          <Input type="date" value={s.fin_previsto} onChange={(e) => onCambio({ fin_previsto: e.target.value })} disabled={disabled || s.etapa === "alta"} />
        </div>
        <div className="flex flex-col gap-1">
          <Label className="text-[11px]">Dolor máx.</Label>
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            max={10}
            value={s.umbral_dolor}
            placeholder={umbralTejido != null ? String(umbralTejido) : ""}
            onChange={(e) => onCambio({ umbral_dolor: e.target.value })}
            disabled={disabled || s.etapa === "alta"}
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label className="text-[11px]">Criterio de paso</Label>
          <Input value={s.criterio_paso} maxLength={300} onChange={(e) => onCambio({ criterio_paso: e.target.value })} disabled={disabled || s.etapa === "alta"} />
        </div>
      </div>
      {s.etapa === "vuelta" ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[2fr_1fr_1fr]">
          <div className="flex flex-col gap-1">
            <Label className="text-[11px]">Escalera de vuelta</Label>
            <Select value={s.vuelta_family_id ?? "__none__"} onValueChange={(v: string | null) => onCambio({ vuelta_family_id: !v || v === "__none__" ? null : v })} disabled={disabled}>
              <SelectTrigger className="w-full" aria-label="Escalera de vuelta">
                <SelectValue>{familias.find((f) => f.id === s.vuelta_family_id)?.nombre ?? <span className="text-muted-foreground">Sin escalera</span>}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">
                  <span className="text-muted-foreground">Sin escalera</span>
                </SelectItem>
                {familias.map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.nombre}
                    {f.disciplina && f.disciplina in DISCIPLINE_LABEL ? ` · ${DISCIPLINE_LABEL[f.disciplina as RestrictionDiscipline]}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-[11px]">Peldaño de entrada</Label>
            <Input type="number" inputMode="numeric" min={1} max={30} placeholder="1" value={s.vuelta_peldano_inicial} onChange={(e) => onCambio({ vuelta_peldano_inicial: e.target.value })} disabled={disabled || !s.vuelta_family_id} />
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-[11px]">Semanas por peldaño</Label>
            <Input type="number" inputMode="numeric" min={1} max={12} placeholder="1" value={s.vuelta_ritmo} onChange={(e) => onCambio({ vuelta_ritmo: e.target.value })} disabled={disabled || !s.vuelta_family_id} />
          </div>
        </div>
      ) : null}
      {s.etapa !== "alta" ? (
        <CargaDeLaEtapaEditor s={s} tejido={tejido} zona={zona} disabled={disabled} onCambio={onCambio} />
      ) : null}
      {s.etapa !== "alta" ? (
        <EditorDeRestricciones codes={s.codes} soloAviso={s.soloAviso} disabled={disabled} onChange={(codes, soloAviso) => onCambio({ codes, soloAviso })} />
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* La carga de la etapa (`politica.carga`, carga-por-etapa.ts)                 */
/* -------------------------------------------------------------------------- */

const TOPES = ["Z1", "Z2", "Z3", "Z4", "Z5"] as const;

type PoliticaConCarga = { excepciones?: unknown[]; carga?: { factorInicial?: number; semanasHasta100?: number | null; topeZonaMientrasSube?: string | null } };

/** Cuánto de lo planificado al empezar, en cuántas semanas al 100 % y el tope mientras sube. Vacío = el de partida. */
function CargaDeLaEtapaEditor({
  s,
  tejido,
  zona,
  disabled,
  onCambio,
}: {
  s: EtapaDelFormulario;
  tejido: Tejido | null;
  zona: string;
  disabled: boolean;
  onCambio: (c: Partial<EtapaDelFormulario>) => void;
}) {
  if (s.etapa === "alta") return null;
  const politica = (s.politica ?? {}) as PoliticaConCarga;
  const suya = politica.carga ?? {};
  const partida = cargaDeLaEtapa({ body_zone: zona, tejido }, { etapa: s.etapa, politica: {} });
  const poner = (cambio: Partial<NonNullable<PoliticaConCarga["carga"]>>, quitar: keyof NonNullable<PoliticaConCarga["carga"]> | null = null) => {
    const carga: Record<string, unknown> = { ...suya, ...cambio };
    if (quitar) delete carga[quitar];
    onCambio({ politica: { ...politica, excepciones: politica.excepciones ?? [], carga } });
  };
  const tope = suya.topeZonaMientrasSube === undefined ? "__partida__" : suya.topeZonaMientrasSube === null ? "__sin__" : suya.topeZonaMientrasSube;
  return (
    <div className="grid grid-cols-3 gap-2" data-carga-etapa-editor>
      <div className="flex flex-col gap-1">
        <Label className="text-[11px]">Carga al empezar %</Label>
        <Input
          type="number"
          inputMode="numeric"
          min={0}
          max={100}
          placeholder={String(Math.round(partida.factorInicial * 100))}
          value={suya.factorInicial != null ? String(Math.round(suya.factorInicial * 100)) : ""}
          onChange={(e) => {
            const v = e.target.value.trim();
            if (v === "" || !Number.isFinite(Number(v))) poner({}, "factorInicial");
            else poner({ factorInicial: Math.min(100, Math.max(0, Math.round(Number(v)))) / 100 });
          }}
          disabled={disabled}
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label className="text-[11px]">Semanas al 100 %</Label>
        <Input
          type="number"
          inputMode="numeric"
          min={1}
          max={52}
          placeholder={partida.semanasHasta100 != null ? String(partida.semanasHasta100) : "—"}
          value={suya.semanasHasta100 != null ? String(suya.semanasHasta100) : ""}
          onChange={(e) => {
            const v = e.target.value.trim();
            if (v === "" || !Number.isFinite(Number(v)) || Number(v) < 1) poner({}, "semanasHasta100");
            else poner({ semanasHasta100: Math.min(52, Math.round(Number(v))) });
          }}
          disabled={disabled}
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label className="text-[11px]">Tope mientras sube</Label>
        <Select
          value={tope}
          onValueChange={(v: string | null) => {
            if (!v || v === "__partida__") poner({}, "topeZonaMientrasSube");
            else poner({ topeZonaMientrasSube: v === "__sin__" ? null : v });
          }}
          disabled={disabled}
        >
          <SelectTrigger className="w-full" aria-label="Tope mientras sube">
            <SelectValue>
              {tope === "__partida__" ? <span className="text-muted-foreground">{partida.topeZonaMientrasSube ?? "Sin tope"}</span> : tope === "__sin__" ? "Sin tope" : tope}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__partida__">
              <span className="text-muted-foreground">{partida.topeZonaMientrasSube ?? "Sin tope"}</span>
            </SelectItem>
            <SelectItem value="__sin__">Sin tope</SelectItem>
            {TOPES.map((z) => (
              <SelectItem key={z} value={z}>
                {z}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Qué NO puede hacer en una etapa                                             */
/* -------------------------------------------------------------------------- */

const CUSTOM_KINDS = [
  { value: "tope_zona", label: "Nada por encima de…" },
  { value: "tope_duracion", label: "Sesiones de como mucho… (min)" },
  { value: "tope_bloque", label: "Bloques continuos de como mucho… (min)" },
] as const;

const ZONES = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"];

function EditorDeRestricciones({
  codes,
  soloAviso,
  disabled,
  onChange,
}: {
  codes: string[];
  soloAviso: string[];
  disabled: boolean;
  onChange: (codes: string[], soloAviso: string[]) => void;
}) {
  const [customDisc, setCustomDisc] = React.useState<RestrictionDiscipline>("carrera");
  const [customKind, setCustomKind] = React.useState<(typeof CUSTOM_KINDS)[number]["value"]>("tope_duracion");
  const [customValue, setCustomValue] = React.useState("");
  const [avoidText, setAvoidText] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  // Los códigos ya compilados (un alias llega como sus primitivas).
  const compilados = compileRestrictions(codes).codes;
  const set = (next: string[]) => onChange(compileRestrictions(next).codes, soloAviso.filter((c) => next.includes(c)));

  function toggleAlias(aliasCodes: string[]) {
    const allOn = aliasCodes.every((c) => compilados.includes(c));
    set(allOn ? compilados.filter((c) => !aliasCodes.includes(c)) : [...new Set([...compilados, ...aliasCodes])]);
  }

  function addCode(code: string) {
    if (!isValidRestrictionCode(code)) {
      setError("Esa restricción no es válida.");
      return;
    }
    setError(null);
    set(compilados.includes(code) ? compilados : [...compilados, code]);
    setCustomValue("");
  }

  function addCustom() {
    if (customKind === "tope_zona") return addCode(`tope_zona:${customDisc}:${customValue || "Z2"}`);
    const n = Number(customValue);
    if (!Number.isInteger(n) || n < 1 || n > 9999) return setError("Minutos entre 1 y 9999.");
    addCode(`${customKind}:${customDisc}:${n}`);
  }

  function addAvoid() {
    const text = avoidText.trim();
    if (text.length === 0) return;
    if (text.length > EVITAR_MAX_LEN) return setError(`Máximo ${EVITAR_MAX_LEN} caracteres.`);
    addCode(`evitar:${text}`);
    setAvoidText("");
  }

  function toggleAviso(code: string) {
    onChange(compilados, soloAviso.includes(code) ? soloAviso.filter((c) => c !== code) : [...soloAviso, code]);
  }

  return (
    <div className="flex flex-col gap-2">
      <Label className="text-[11px]">Qué NO puede hacer</Label>
      <div className="flex flex-wrap gap-1.5">
        {COACH_RESTRICTION_ALIASES.map((alias) => {
          const selected = alias.codes.every((c) => compilados.includes(c));
          return (
            <button
              key={alias.id}
              type="button"
              aria-pressed={selected}
              disabled={disabled}
              onClick={() => toggleAlias(alias.codes)}
              className={cn(
                "inline-flex h-8 items-center rounded-md border px-2.5 text-xs font-medium",
                TOQUE,
                selected ? "border-foreground/30 bg-foreground text-background" : "border-border bg-background text-muted-foreground",
              )}
            >
              {alias.label}
            </button>
          );
        })}
      </div>

      {compilados.length > 0 ? (
        <ul className="flex flex-col gap-1" aria-label="Restricciones de la etapa">
          {compilados.map((code) => {
            const aviso = soloAviso.includes(code);
            return (
              <li key={code} className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className={cn("rounded border px-1.5 py-0.5", aviso ? "border-border text-muted-foreground" : "border-red-500/30 text-red-700 dark:text-red-300")}>
                  {restrictionLabel(code)}
                </span>
                <button
                  type="button"
                  aria-pressed={aviso}
                  disabled={disabled}
                  onClick={() => toggleAviso(code)}
                  className={cn(
                    "inline-flex h-7 items-center rounded-md border px-2 text-[11px]",
                    TOQUE,
                    aviso ? "border-amber-500/50 bg-amber-500/15 text-amber-900 dark:text-amber-100" : "border-border text-muted-foreground",
                  )}
                >
                  Solo aviso
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => set(compilados.filter((c) => c !== code))}
                  className={cn("inline-flex h-7 items-center rounded-md border border-border px-2 text-[11px] text-muted-foreground", TOQUE)}
                  aria-label={`Quitar ${restrictionLabel(code)}`}
                >
                  ×
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,90px)_auto]">
        <Select value={customDisc} onValueChange={(v: string | null) => v && setCustomDisc(v as RestrictionDiscipline)} disabled={disabled}>
          <SelectTrigger className="w-full" aria-label="Disciplina del tope">
            <SelectValue>{DISCIPLINE_LABEL[customDisc]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {RESTRICTION_DISCIPLINES.map((d) => (
              <SelectItem key={d} value={d}>
                {DISCIPLINE_LABEL[d]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={customKind} onValueChange={(v: string | null) => v && setCustomKind(v as (typeof CUSTOM_KINDS)[number]["value"])} disabled={disabled}>
          <SelectTrigger className="w-full" aria-label="Tipo de tope">
            <SelectValue>{CUSTOM_KINDS.find((k) => k.value === customKind)?.label}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {CUSTOM_KINDS.map((k) => (
              <SelectItem key={k.value} value={k.value}>
                {k.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {customKind === "tope_zona" ? (
          <Select value={customValue || "Z2"} onValueChange={(v: string | null) => v && setCustomValue(v)} disabled={disabled}>
            <SelectTrigger className="w-full" aria-label="Zona del tope">
              <SelectValue>{customValue || "Z2"}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {ZONES.map((z) => (
                <SelectItem key={z} value={z}>
                  {z}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <Input type="number" inputMode="numeric" min={1} max={9999} value={customValue} onChange={(e) => setCustomValue(e.target.value)} placeholder="min" aria-label="Minutos del tope" disabled={disabled} />
        )}
        <Button type="button" variant="outline" size="sm" className={TOQUE} onClick={addCustom} disabled={disabled}>
          <Plus aria-hidden />
          Añadir
        </Button>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
        <Input value={avoidText} onChange={(e) => setAvoidText(e.target.value)} maxLength={EVITAR_MAX_LEN} placeholder="Evitar…" aria-label="Evitar (texto libre)" disabled={disabled} />
        <Button type="button" variant="outline" size="sm" className={TOQUE} onClick={addAvoid} disabled={disabled}>
          <Plus aria-hidden />
          Evitar
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
