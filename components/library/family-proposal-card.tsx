"use client";

/**
 * FamilyProposalCard — card compacta que muestra la propuesta de familia IA
 * (output de la tool `propose_family`). El coach puede abrir el modal de
 * revisión/edición de los 10 niveles pulsando "Ver y editar niveles".
 */

import * as React from "react";
import { BookOpen, Loader2, Check, ChevronDown, ChevronUp, Trash2, Plus } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { type DisciplineCode } from "@/components/domain/discipline-badge";
import { FamilyLevelsModal } from "@/components/library/family-levels-modal";
import { saveFamilyFromProposal } from "@/app/(app)/library/family-actions";
// Los fallos se pintan por la puerta única de `lib/errores`: el mensaje crudo
// de Supabase, de la base o de la IA llega en inglés y el entrenador no lo lee.
import { mensajeParaElCoach } from "@/lib/errores";

/* -------------------------------------------------------------------------- */
/* Tipos                                                                       */
/* -------------------------------------------------------------------------- */

/** Forma exacta del output de la tool `propose_family` (nuevo contrato) */
export interface ProposeFamilyOutput {
  proposal: "family";
  name: string;
  discipline_code: "natacion" | "ciclismo" | "carrera";
  zone_code: string;
  objective_code: string;
  levels: Array<{ level_n: number; peldanos: string[] }>;
  summary: string;
}

const KNOWN_DISC: ReadonlySet<DisciplineCode> = new Set([
  "natacion",
  "ciclismo",
  "carrera",
]);

function asDisciplineCode(code: string): DisciplineCode | null {
  return KNOWN_DISC.has(code as DisciplineCode) ? (code as DisciplineCode) : null;
}

const OBJECTIVE_OPTIONS = [
  { code: "desarrollo_activar", label: "Activar y recuperar" },
  { code: "desarrollo_habilidad", label: "Habilidad de mantener" },
  { code: "desarrollo_progresion", label: "Progresión a máximo volumen" },
  { code: "desarrollo_generico", label: "Desarrollo" },
  { code: "mantenimiento", label: "Mantenimiento" }
];

/* -------------------------------------------------------------------------- */
/* Componente                                                                  */
/* -------------------------------------------------------------------------- */

interface FamilyProposalCardProps {
  /** El objeto `output` del tool part de `propose_family`. */
  output: unknown;
}

export function FamilyProposalCard({ output }: FamilyProposalCardProps) {
  // Validación defensiva ANTES de cualquier hook. El cuerpo con estado vive en
  // Body, que SOLO se monta con una propuesta válida (así sus estados se
  // inicializan desde la propuesta correcta). Antes había 8 hooks DESPUÉS de este
  // `return null` → crash de Rules of Hooks cuando la propuesta pasaba de inválida
  // a válida en streaming (P0 auditoría UI).
  if (
    !output ||
    typeof output !== "object" ||
    (output as Record<string, unknown>).proposal !== "family" ||
    !Array.isArray((output as Record<string, unknown>).levels)
  ) {
    return null;
  }
  return <FamilyProposalCardBody proposal={output as ProposeFamilyOutput} />;
}

function FamilyProposalCardBody({ proposal }: { proposal: ProposeFamilyOutput }) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = React.useState(false);

  // React states initialized with proposal values
  const [discipline, setDiscipline] = React.useState<"natacion" | "ciclismo" | "carrera">(
    proposal.discipline_code
  );
  const [zone, setZone] = React.useState<string>(proposal.zone_code);
  const [objectiveCode, setObjectiveCode] = React.useState<string>(proposal.objective_code);
  const [levels, setLevels] = React.useState<Array<{ level_n: number; peldanos: string[] }>>(
    proposal.levels
  );
  const [showDetails, setShowDetails] = React.useState<boolean>(false);
  const [applied, setApplied] = React.useState<boolean>(false);
  const [activeLevelTab, setActiveLevelTab] = React.useState<number>(10);

  const [isPending, startTransition] = React.useTransition();

  const handleAddPeldano = (levelN: number) => {
    setLevels((prevLevels) =>
      prevLevels.map((lvl) => {
        if (lvl.level_n === levelN) {
          return { ...lvl, peldanos: [...lvl.peldanos, ""] };
        }
        return lvl;
      })
    );
  };

  const handleDeletePeldano = (levelN: number, stepIndex: number) => {
    setLevels((prevLevels) =>
      prevLevels.map((lvl) => {
        if (lvl.level_n === levelN) {
          const newPeldanos = lvl.peldanos.filter((_, idx) => idx !== stepIndex);
          return { ...lvl, peldanos: newPeldanos };
        }
        return lvl;
      })
    );
  };

  // Left border highlight computed reactively from active discipline state
  const disc = asDisciplineCode(discipline);

  // Memoized updated proposal to pass down to the edit modal
  const updatedProposal = React.useMemo(() => ({
    ...proposal,
    discipline_code: discipline,
    zone_code: zone,
    objective_code: objectiveCode,
    levels: levels,
  }), [proposal, discipline, zone, objectiveCode, levels]);

  // Order N10 down to N1
  const sortedLevels = React.useMemo(() => {
    return [...levels].sort((a, b) => b.level_n - a.level_n);
  }, [levels]);

  // Obtener resumen: usar el nivel N10 dinámico (o proposal.summary si no hay cambios/niveles)
  const summaryText = React.useMemo(() => {
    const n10 = levels.find((l) => l.level_n === 10);
    if (n10 && n10.peldanos.length > 0) {
      return `N10: ${n10.peldanos.join(" · ")}`;
    }
    return proposal.summary || "";
  }, [levels, proposal.summary]);

  const handlePeldanoChange = (levelN: number, stepIndex: number, newValue: string) => {
    setLevels((prevLevels) =>
      prevLevels.map((lvl) => {
        if (lvl.level_n === levelN) {
          const newPeldanos = [...lvl.peldanos];
          newPeldanos[stepIndex] = newValue;
          return { ...lvl, peldanos: newPeldanos };
        }
        return lvl;
      })
    );
  };

  // Handles direct saving of the family to the library
  const handleApplyDirectly = () => {
    startTransition(async () => {
      try {
        const result = await saveFamilyFromProposal({
          name: proposal.name,
          discipline_code: discipline,
          zone_code: zone,
          objective_code: objectiveCode,
          levels: levels,
        });

        if (result.ok) {
          toast.success("Familia guardada en la biblioteca con éxito");
          setApplied(true);
          router.refresh();
        } else {
          toast.error(result.error || "Error al guardar la familia");
        }
      } catch (err) {
        toast.error(mensajeParaElCoach(err, "No he podido guardar la familia"));
      }
    });
  };

  return (
    <>
      <Card
        className={cn(
          "border-l-[3px] w-full max-w-sm",
          disc === "natacion" && "border-l-discipline-natacion",
          disc === "ciclismo" && "border-l-discipline-ciclismo",
          disc === "carrera" && "border-l-discipline-carrera",
          !disc && "border-l-border"
        )}
        size="sm"
      >
        <CardHeader>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {/* Discipline selector */}
            <select
              value={discipline}
              onChange={(e) => setDiscipline(e.target.value as "natacion" | "ciclismo" | "carrera")}
              className="bg-background border border-border rounded px-1.5 py-0.5 text-xs font-medium font-sans focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer hover:bg-accent/50 transition-colors"
            >
              <option value="natacion">Natación</option>
              <option value="ciclismo">Ciclismo</option>
              <option value="carrera">Carrera</option>
            </select>

            {/* Zone selector */}
            <select
              value={zone}
              onChange={(e) => setZone(e.target.value)}
              className="bg-background border border-border rounded px-1.5 py-0.5 text-xs font-medium font-sans focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer hover:bg-accent/50 transition-colors"
            >
              {Array.from({ length: 8 }, (_, i) => `Z${i + 1}`).map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>

            {/* Objective selector */}
            <select
              value={objectiveCode}
              onChange={(e) => setObjectiveCode(e.target.value)}
              className="ml-auto max-w-[140px] bg-background border border-border rounded px-1.5 py-0.5 text-xs font-medium font-sans focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer hover:bg-accent/50 transition-colors truncate"
            >
              {OBJECTIVE_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code} title={opt.label}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <CardTitle className="text-sm font-medium leading-snug mt-1">
            {proposal.name}
          </CardTitle>
        </CardHeader>

        <CardContent>
          {/* Resumen legible de la propuesta */}
          <p className="whitespace-pre-wrap break-words font-mono text-xs leading-snug text-muted-foreground line-clamp-3">
            {summaryText}
          </p>

          {/* Toggle breakdown button */}
          <button
            type="button"
            onClick={() => setShowDetails(!showDetails)}
            className="mt-3 w-full flex items-center justify-between text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
          >
            <span>{showDetails ? "Ocultar desglose" : "Ver desglose de niveles y peldaños"}</span>
            {showDetails ? (
              <ChevronUp className="size-3 text-muted-foreground" />
            ) : (
              <ChevronDown className="size-3 text-muted-foreground" />
            )}
          </button>

          {/* Levels & peldaños details list */}
          {showDetails && (
            <div className="mt-3 pt-3 border-t border-border space-y-3 text-xs">
              {/* Tab Selector */}
              <div className="flex flex-wrap gap-1 border-b border-border pb-2.5">
                {Array.from({ length: 10 }, (_, i) => 10 - i).map((lvlN) => {
                  const isActive = activeLevelTab === lvlN;
                  return (
                    <button
                      key={lvlN}
                      type="button"
                      onClick={() => setActiveLevelTab(lvlN)}
                      className={cn(
                        "px-2 py-1 text-xs font-semibold rounded transition-colors",
                        isActive
                          ? "bg-primary text-primary-foreground font-bold shadow-sm"
                          : "bg-accent/30 text-muted-foreground hover:text-foreground hover:bg-accent/50"
                      )}
                    >
                      N{lvlN}
                      {lvlN === 10 && " (C)"}
                    </button>
                  );
                })}
              </div>

              {/* Active level details */}
              {(() => {
                const activeLevel = levels.find((lvl) => lvl.level_n === activeLevelTab) || { level_n: activeLevelTab, peldanos: [] };
                return (
                  <div className="flex flex-col gap-2.5 mt-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 font-semibold text-foreground">
                        <span>Nivel N{activeLevelTab}</span>
                        {activeLevelTab === 10 && (
                          <span className="text-xs font-bold tracking-wider uppercase bg-primary/20 text-primary border border-primary/30 rounded px-1.5 py-0.5 leading-none">
                            Canónico
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddPeldano(activeLevelTab)}
                        className="flex items-center gap-1 text-xs font-medium text-primary hover:text-primary/80 transition-colors"
                      >
                        <Plus className="size-3" />
                        Añadir peldaño
                      </button>
                    </div>

                    {activeLevel.peldanos && activeLevel.peldanos.length > 0 ? (
                      <div className="space-y-1.5">
                        {activeLevel.peldanos.map((p, idx) => (
                          <div key={idx} className="flex items-center gap-1.5">
                            <span className="text-muted-foreground w-6 shrink-0 font-mono text-xs">
                              P{idx + 1}:
                            </span>
                            <input
                              type="text"
                              value={p}
                              onChange={(e) => handlePeldanoChange(activeLevelTab, idx, e.target.value)}
                              className="flex-1 min-w-0 h-7 rounded border border-input bg-background/50 px-2 py-0.5 text-xs font-sans text-foreground placeholder:text-muted-foreground transition-colors outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50"
                              placeholder={`Contenido del peldaño ${idx + 1}`}
                            />
                            <button
                              type="button"
                              onClick={() => handleDeletePeldano(activeLevelTab, idx)}
                              className="size-7 flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded transition-colors"
                              title="Eliminar peldaño"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-muted-foreground italic font-sans py-2 text-center border border-dashed border-border rounded bg-muted/20">
                        Sin peldaños. Pulsa "+ Añadir peldaño" para crear uno.
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}
        </CardContent>

        <CardFooter className="flex items-center justify-between gap-2 mt-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setModalOpen(true)}
            className="gap-1.5 text-xs h-8"
            disabled={isPending}
          >
            <BookOpen className="size-3.5" aria-hidden />
            Ver y editar niveles
          </Button>

          <Button
            size="sm"
            onClick={handleApplyDirectly}
            disabled={isPending || applied}
            className="gap-1.5 text-xs h-8"
          >
            {isPending ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : applied ? (
              <Check className="size-3.5" aria-hidden />
            ) : null}
            {applied ? "Aplicado" : "Aplicar a la biblioteca"}
          </Button>
        </CardFooter>
      </Card>

      <FamilyLevelsModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        proposal={updatedProposal}
      />
    </>
  );
}

