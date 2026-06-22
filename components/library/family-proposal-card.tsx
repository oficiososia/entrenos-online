"use client";

/**
 * FamilyProposalCard — card compacta que muestra la propuesta de familia IA
 * (output de la tool `propose_family`). El coach puede abrir el modal de
 * revisión/edición de los 10 niveles pulsando "Ver y editar niveles".
 */

import * as React from "react";
import { BookOpen } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { DisciplineBadge, type DisciplineCode } from "@/components/domain/discipline-badge";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { FamilyLevelsModal } from "@/components/library/family-levels-modal";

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

function asZoneCode(code: string): ZoneCode | null {
  return /^Z[1-8]$/.test(code) ? (code as ZoneCode) : null;
}

/* -------------------------------------------------------------------------- */
/* Componente                                                                  */
/* -------------------------------------------------------------------------- */

interface FamilyProposalCardProps {
  /** El objeto `output` del tool part de `propose_family`. */
  output: unknown;
}

export function FamilyProposalCard({ output }: FamilyProposalCardProps) {
  const [modalOpen, setModalOpen] = React.useState(false);

  // Validación defensiva: debe ser propuesta de familia con levels
  if (
    !output ||
    typeof output !== "object" ||
    (output as Record<string, unknown>).proposal !== "family" ||
    !Array.isArray((output as Record<string, unknown>).levels)
  ) {
    return null;
  }

  const proposal = output as ProposeFamilyOutput;
  const disc = asDisciplineCode(proposal.discipline_code);
  const zone = asZoneCode(proposal.zone_code);

  // Obtener resumen: usar summary directo o derivar del nivel N10
  const summaryText =
    proposal.summary ||
    proposal.levels.find((l) => l.level_n === 10)?.peldanos.join(" · ") ||
    "";

  return (
    <>
      <Card
        className={cn(
          "border-l-[3px] w-full max-w-sm",
          disc === "natacion" && "border-l-discipline-natacion",
          disc === "ciclismo" && "border-l-discipline-ciclismo",
          disc === "carrera" && "border-l-discipline-carrera",
          !disc && "border-l-border",
        )}
        size="sm"
      >
        <CardHeader>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {disc ? <DisciplineBadge code={disc} size="sm" /> : null}
            {zone ? <ZoneBadge code={zone} size="sm" /> : null}
            <span className="ml-auto font-mono text-muted-foreground uppercase tracking-wider">
              {proposal.objective_code}
            </span>
          </div>
          <CardTitle className="text-sm font-medium leading-snug mt-1">
            {proposal.name}
          </CardTitle>
        </CardHeader>

        <CardContent>
          {/* Resumen legible de la propuesta */}
          <p className="whitespace-pre-wrap break-words font-mono text-[12px] leading-snug text-muted-foreground line-clamp-3">
            {summaryText}
          </p>
        </CardContent>

        <CardFooter className="flex justify-end">
          <Button
            size="sm"
            onClick={() => setModalOpen(true)}
            className="gap-1.5"
          >
            <BookOpen className="size-3.5" aria-hidden />
            Ver y editar niveles
          </Button>
        </CardFooter>
      </Card>

      <FamilyLevelsModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        proposal={proposal}
      />
    </>
  );
}
