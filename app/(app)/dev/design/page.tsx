"use client";

import * as React from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Separator } from "@/components/ui/separator";

import { ThemeToggle } from "@/components/layout/theme-toggle";
import { DisciplineBadge } from "@/components/domain/discipline-badge";
import { ZoneBadge } from "@/components/domain/zone-badge";
import { ZoneSplitBar } from "@/components/domain/zone-split-bar";
import type { WorkoutStructure } from "@/lib/workouts/structure";
import { LevelBadge } from "@/components/domain/level-badge";
import { WorkoutCard } from "@/components/domain/workout-card";
import { AthleteAvatar } from "@/components/domain/athlete-avatar";

const ZONES = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"] as const;

/**
 * Casos reales para el `ZoneSplitBar`: el peldaño mono-zona de siempre, el
 * mixto que motivó la columna (`2x20' Z4 + 6x15" Z7`), y el que el catálogo
 * archiva en Z7 teniendo más dosis en Z6 (familia del bloque 224).
 */
const SPLIT_DEMOS: Array<{ label: string; structure: WorkoutStructure }> = [
  {
    label: "Mono-zona · 4x6' Z3 r=2'",
    structure: {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 4,
          children: [
            { type: "interval", duration_s: 360, target: { zone: "Z3" } },
            { type: "rest", duration_s: 120, target: { zone: "Z1" } },
          ],
        },
      ],
    },
  },
  {
    label: "Multi-zona · 2x20' Z4 + 6x15\" Z7 — la celda dice Z7, la dosis dice Z4",
    structure: {
      version: 1,
      steps: [
        { type: "interval", duration_s: 900, target: { zone: "Z1" } },
        {
          type: "repeat",
          reps: 2,
          children: [
            { type: "interval", duration_s: 1200, target: { zone: "Z4" } },
            { type: "rest", duration_s: 300, target: { zone: "Z1" } },
          ],
        },
        {
          type: "repeat",
          reps: 6,
          children: [
            { type: "interval", duration_s: 15, target: { zone: "Z7" } },
            { type: "rest", duration_s: 45, target: { zone: "Z1" } },
          ],
        },
      ],
    },
  },
  {
    label: "Multi-zona · 900\" Z6 + 400\" Z7 (familia del bloque 224)",
    structure: {
      version: 1,
      steps: [
        { type: "interval", duration_s: 900, target: { zone: "Z6" } },
        { type: "rest", duration_s: 300, target: { zone: "Z1" } },
        { type: "interval", duration_s: 400, target: { zone: "Z7" } },
      ],
    },
  },
  {
    label: "Rampa · prog Z2→Z4 10' (se reparte al 50/50 entre los extremos)",
    structure: {
      version: 1,
      steps: [
        {
          type: "ramp",
          duration_s: 600,
          ramp_from: { zone: "Z2" },
          ramp_to: { zone: "Z4" },
        },
      ],
    },
  },
];

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </h2>
      <div className="rounded-lg border border-border bg-card p-4">{children}</div>
    </section>
  );
}

export default function DesignSmokeTestPage() {
  return (
    <div className="mx-auto w-full max-w-screen-2xl px-6 py-6 space-y-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Design system</h1>
          <p className="text-sm text-muted-foreground">
            Smoke test de tokens y componentes. Cambia el tema arriba a la
            derecha.
          </p>
        </div>
        <ThemeToggle />
      </header>

      <Separator />

      <Section title="Disciplinas">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <DisciplineBadge code="natacion" size="sm" />
            <DisciplineBadge code="ciclismo" size="sm" />
            <DisciplineBadge code="carrera" size="sm" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <DisciplineBadge code="natacion" />
            <DisciplineBadge code="ciclismo" />
            <DisciplineBadge code="carrera" />
          </div>
        </div>
      </Section>

      <Section title="Zonas">
        <div className="flex flex-wrap items-center gap-2">
          {ZONES.map((z) => (
            <ZoneBadge key={z} code={z} />
          ))}
        </div>
      </Section>

      <Section title="Reparto por zona (ZoneSplitBar)">
        <div className="space-y-2 text-xs">
          {SPLIT_DEMOS.map((d) => (
            <div key={d.label} className="flex items-center gap-3">
              <ZoneSplitBar structure={d.structure} />
              <span className="text-muted-foreground">{d.label}</span>
            </div>
          ))}
          <p className="pt-1 text-[11px] text-muted-foreground">
            La barra es la dosis por zona DENTRO del entreno; los códigos son
            las zonas de trabajo por dosis descendente (Z1 se pinta pero no se
            nombra: es sostén). El detalle completo va en el <code>title</code>.
          </p>
        </div>
      </Section>

      <Section title="Niveles">
        <div className="flex flex-wrap items-center gap-2">
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <LevelBadge key={n} n={n} />
          ))}
        </div>
      </Section>

      <Section title="Workouts">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <WorkoutCard
            description={"3x(5x50Z6 C/1'30) R=100Z1"}
            volumeMeters={1900}
            variationIndex={3}
            interactive
          />
          <WorkoutCard
            description={"12x2'Z4 r=1'Z1"}
            durationSeconds={36 * 60}
            variationIndex={1}
            interactive
          />
          <WorkoutCard
            description={"5x10\" al 100% R'=2'"}
            durationSeconds={11 * 60}
            variationIndex={2}
            interactive
          />
          <WorkoutCard
            description={"3000Z3"}
            volumeMeters={3000}
            variationIndex={5}
            interactive
          />
        </div>
      </Section>

      <Section title="Atletas">
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex flex-col items-center gap-2">
            <AthleteAvatar firstName="Ana" lastName="Pérez" size="sm" />
            <span className="text-xs text-muted-foreground">Ana P.</span>
          </div>
          <div className="flex flex-col items-center gap-2">
            <AthleteAvatar firstName="Marcos" lastName="Ruiz" size="md" />
            <span className="text-xs text-muted-foreground">Marcos R.</span>
          </div>
          <div className="flex flex-col items-center gap-2">
            <AthleteAvatar firstName="Lucía" lastName="García" size="lg" />
            <span className="text-xs text-muted-foreground">Lucía G.</span>
          </div>
          <div className="flex flex-col items-center gap-2">
            <AthleteAvatar firstName="Diego" lastName="Martín" size="md" />
            <span className="text-xs text-muted-foreground">Diego M.</span>
          </div>
          <div className="flex flex-col items-center gap-2">
            <AthleteAvatar firstName="Sofía" lastName="Romero" size="lg" />
            <span className="text-xs text-muted-foreground">Sofía R.</span>
          </div>
          <div className="flex flex-col items-center gap-2">
            <AthleteAvatar firstName="Pablo" lastName="Castro" size="sm" />
            <span className="text-xs text-muted-foreground">Pablo C.</span>
          </div>
        </div>
      </Section>

      <Section title="Botones">
        <div className="flex flex-wrap items-center gap-2">
          <Button>Default</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="destructive">Destructive</Button>
          <Button variant="link">Link</Button>
        </div>
      </Section>

      <Section title="Formularios">
        <div className="grid gap-4 md:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="nombre">Nombre</Label>
            <Input id="nombre" placeholder="Ana Pérez" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="disciplina">Disciplina</Label>
            <Select>
              <SelectTrigger id="disciplina" className="w-full">
                <SelectValue placeholder="Selecciona..." />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="natacion">Natación</SelectItem>
                <SelectItem value="ciclismo">Ciclismo</SelectItem>
                <SelectItem value="carrera">Carrera</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 md:col-span-3">
            <Label htmlFor="notas">Notas</Label>
            <Textarea
              id="notas"
              placeholder="Notas del entrenamiento..."
              className="font-mono text-[13px]"
            />
          </div>
        </div>
      </Section>

      <Section title="Tabla">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Disciplina</TableHead>
              <TableHead>Zona</TableHead>
              <TableHead>Nivel</TableHead>
              <TableHead>Descripción</TableHead>
              <TableHead className="text-right">Target</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell>
                <DisciplineBadge code="natacion" size="sm" />
              </TableCell>
              <TableCell>
                <ZoneBadge code="Z6" size="sm" />
              </TableCell>
              <TableCell>
                <LevelBadge n={4} size="sm" />
              </TableCell>
              <TableCell className="font-mono text-[13px]">
                3x(5x50Z6 C/1&apos;30) R=100Z1
              </TableCell>
              <TableCell className="text-right font-mono tabular-nums">
                1.9km
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell>
                <DisciplineBadge code="ciclismo" size="sm" />
              </TableCell>
              <TableCell>
                <ZoneBadge code="Z4" size="sm" />
              </TableCell>
              <TableCell>
                <LevelBadge n={6} size="sm" />
              </TableCell>
              <TableCell className="font-mono text-[13px]">
                12x2&apos;Z4 r=1&apos;Z1
              </TableCell>
              <TableCell className="text-right font-mono tabular-nums">
                36&apos;
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell>
                <DisciplineBadge code="carrera" size="sm" />
              </TableCell>
              <TableCell>
                <ZoneBadge code="Z8" size="sm" />
              </TableCell>
              <TableCell>
                <LevelBadge n={8} size="sm" />
              </TableCell>
              <TableCell className="font-mono text-[13px]">
                5x10&quot; al 100% R&apos;=2&apos;
              </TableCell>
              <TableCell className="text-right font-mono tabular-nums">
                11&apos;
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell>
                <DisciplineBadge code="natacion" size="sm" />
              </TableCell>
              <TableCell>
                <ZoneBadge code="Z3" size="sm" />
              </TableCell>
              <TableCell>
                <LevelBadge n={2} size="sm" />
              </TableCell>
              <TableCell className="font-mono text-[13px]">3000Z3</TableCell>
              <TableCell className="text-right font-mono tabular-nums">
                3km
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell>
                <DisciplineBadge code="ciclismo" size="sm" />
              </TableCell>
              <TableCell>
                <ZoneBadge code="Z2" size="sm" />
              </TableCell>
              <TableCell>
                <LevelBadge n={1} size="sm" />
              </TableCell>
              <TableCell className="font-mono text-[13px]">
                90&apos;Z2 endurance
              </TableCell>
              <TableCell className="text-right font-mono tabular-nums">
                1h 30&apos;
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </Section>

      <Section title="Toasts">
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => toast.success("Guardado")}>
            Toast success
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              toast.error("Algo salió mal", {
                description: "Inténtalo de nuevo en unos segundos.",
              })
            }
          >
            Toast error
          </Button>
          <Button
            variant="secondary"
            onClick={() => toast.info("Sincronizando biblioteca...")}
          >
            Toast info
          </Button>
        </div>
      </Section>
    </div>
  );
}
