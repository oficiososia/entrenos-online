"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  MoreHorizontal,
  Eye,
  UserCheck,
  UserMinus,
  Trash2,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { LevelBadge } from "@/components/domain/level-badge";
import { AthleteAvatar } from "@/components/domain/athlete-avatar";
import { EmptySearch } from "@/components/empty-states/empty-search";
import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/format";
import {
  deleteAthlete,
  setAthleteActive,
} from "@/app/(app)/athletes/actions";

interface AthleteRowVM {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  age: number | null;
  is_active: boolean;
  levels: Record<string, number>;
  available_days: number[];
  weekly_hours_target: number | null;
  photo_url: string | null;
}

interface AthletesTableProps {
  rows: AthleteRowVM[];
  hasActiveFilters?: boolean;
}

const DISCIPLINE_ORDER: DisciplineCode[] = ["natacion", "ciclismo", "carrera"];

export function AthletesTable({
  rows,
  hasActiveFilters = false,
}: AthletesTableProps) {
  const router = useRouter();
  const [confirmDelete, setConfirmDelete] = React.useState<AthleteRowVM | null>(
    null,
  );
  const [isPending, startTransition] = React.useTransition();

  const navigateTo = React.useCallback(
    (id: string) => {
      router.push(`/athletes/${id}`);
    },
    [router],
  );

  function handleToggleActive(row: AthleteRowVM) {
    const next = !row.is_active;
    startTransition(async () => {
      const result = await setAthleteActive(row.id, next);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(
        next
          ? `${row.first_name} marcado como activo`
          : `${row.first_name} marcado como inactivo`,
      );
      router.refresh();
    });
  }

  function handleConfirmDelete() {
    if (!confirmDelete) return;
    const row = confirmDelete;
    startTransition(async () => {
      const result = await deleteAthlete(row.id);
      // deleteAthlete redirects on success — anything other than error means OK.
      if (result && !result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`${row.first_name} eliminado`);
      setConfirmDelete(null);
    });
  }

  function handleClearFilters() {
    router.push("/athletes");
  }

  if (rows.length === 0 && hasActiveFilters) {
    return (
      <EmptySearch
        description="Ningún atleta coincide con los filtros actuales."
        onClear={handleClearFilters}
      />
    );
  }

  function renderRowActions(row: AthleteRowVM, triggerLabel: string) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={triggerLabel}
            />
          }
        >
          <MoreHorizontal aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => navigateTo(row.id)}>
            <Eye aria-hidden="true" />
            Ver detalle
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => handleToggleActive(row)}>
            {row.is_active ? (
              <>
                <UserMinus aria-hidden="true" />
                Marcar inactivo
              </>
            ) : (
              <>
                <UserCheck aria-hidden="true" />
                Marcar activo
              </>
            )}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onClick={() => setConfirmDelete(row)}
          >
            <Trash2 aria-hidden="true" />
            Eliminar
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  function renderLevels(row: AthleteRowVM) {
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {DISCIPLINE_ORDER.map((code) => {
          const n = row.levels[code];
          return (
            <div
              key={code}
              className="flex items-center gap-1"
              aria-label={`${code} nivel ${n ?? "sin definir"}`}
            >
              <DisciplineBadge code={code} size="sm" showLabel={false} />
              {n != null ? (
                <LevelBadge n={n} size="sm" />
              ) : (
                <span className="font-mono text-[11px] text-muted-foreground">
                  —
                </span>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <>
      {/* Móvil (<md): tarjetas apiladas — la tabla se cortaría a 390px dejando
          Edad/Niveles/Estado fuera de pantalla y el email truncado. Cada
          tarjeta lleva TODAS las columnas de la tabla, sin perder ninguna. */}
      <ul className="flex flex-col gap-2 md:hidden">
        {rows.map((row) => {
          const fullName = `${row.first_name} ${row.last_name}`.trim();
          return (
            <li key={row.id}>
              <div
                onClick={() => navigateTo(row.id)}
                className="flex cursor-pointer flex-col gap-2 rounded-lg border border-border bg-card p-3 transition-colors hover:bg-muted/30"
              >
                <div className="flex items-start gap-2">
                  <AthleteAvatar
                    firstName={row.first_name}
                    lastName={row.last_name}
                    size="sm"
                    photoUrl={row.photo_url}
                  />
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/athletes/${row.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="block truncate text-sm font-medium text-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {fullName}
                    </Link>
                    <p className="truncate text-xs text-muted-foreground">
                      {row.email ?? "—"}
                    </p>
                  </div>
                  <div
                    className="-mr-1 -mt-1 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    {renderRowActions(row, `Acciones para ${fullName}`)}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  {renderLevels(row)}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <span className="text-muted-foreground/70">Edad</span>
                    <span className="font-mono tabular-nums text-foreground">
                      {row.age != null ? row.age : "—"}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="text-muted-foreground/70">Disp.</span>
                    <span className="font-mono tabular-nums">
                      {row.available_days.length}d
                      {row.weekly_hours_target != null
                        ? ` · ${formatNumber(row.weekly_hours_target, "auto")}h`
                        : ""}
                    </span>
                  </span>
                  <span className="ml-auto">
                    {row.is_active ? (
                      <Badge variant="secondary">Activo</Badge>
                    ) : (
                      <Badge variant="outline">Inactivo</Badge>
                    )}
                  </span>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {/* Desktop (md+): tabla completa. */}
      <div className="hidden overflow-hidden rounded-lg border border-border bg-card md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Atleta</TableHead>
              <TableHead>Email</TableHead>
              <TableHead className="w-[80px] text-right">Edad</TableHead>
              <TableHead className="w-[260px]">Niveles</TableHead>
              {/* "Días disponibles", no "Preferencias" a secas (prohibido por la
                  regla de nombres) ni "Preferencias de entrenamiento" (no cabe
                  en columna estrecha). Mismo dato que en la ficha del atleta
                  (available_days + weekly_hours_target, que SÍ mueven el
                  motor) — ver "Preferencias de entrenamiento (atleta)" en
                  athlete-form.tsx. w-[140px] (antes 120px): "Disponibilidad"
                  encajaba en 120px pero "Días disponibles" es 3 caracteres
                  más largo; el ensanche evita que whitespace-nowrap fuerce la
                  columna más allá de lo previsto. */}
              <TableHead className="w-[140px]">Días disponibles</TableHead>
              <TableHead className="w-[100px]">Estado</TableHead>
              <TableHead className="w-[48px]" aria-label="Acciones" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => {
              const fullName = `${row.first_name} ${row.last_name}`.trim();
              return (
                <TableRow
                  key={row.id}
                  onClick={() => navigateTo(row.id)}
                  className={cn(
                    "cursor-pointer",
                  )}
                >
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <AthleteAvatar
                        firstName={row.first_name}
                        lastName={row.last_name}
                        size="sm"
                        photoUrl={row.photo_url}
                      />
                      <Link
                        href={`/athletes/${row.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="text-sm font-medium text-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {fullName}
                      </Link>
                    </div>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {row.email ?? "—"}
                  </TableCell>
                  <TableCell className="text-right font-mono text-sm tabular-nums text-foreground">
                    {row.age != null ? row.age : "—"}
                  </TableCell>
                  <TableCell>{renderLevels(row)}</TableCell>
                  <TableCell>
                    <span className="font-mono text-xs tabular-nums text-muted-foreground">
                      {row.available_days.length}d
                      {row.weekly_hours_target != null
                        ? ` · ${formatNumber(row.weekly_hours_target, "auto")}h`
                        : ""}
                    </span>
                  </TableCell>
                  <TableCell>
                    {row.is_active ? (
                      <Badge variant="secondary">Activo</Badge>
                    ) : (
                      <Badge variant="outline">Inactivo</Badge>
                    )}
                  </TableCell>
                  <TableCell
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    {renderRowActions(row, `Acciones para ${fullName}`)}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <Dialog
        open={confirmDelete != null}
        onOpenChange={(open) => {
          if (!open) setConfirmDelete(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Eliminar atleta</DialogTitle>
            <DialogDescription>
              ¿Seguro que quieres eliminar a{" "}
              <span className="font-medium text-foreground">
                {confirmDelete
                  ? `${confirmDelete.first_name} ${confirmDelete.last_name}`
                  : ""}
              </span>
              ? Esta acción es permanente y borrará también sus niveles.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmDelete(null)}
              disabled={isPending}
            >
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={handleConfirmDelete}
              disabled={isPending}
            >
              {isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Eliminando…
                </>
              ) : (
                <>
                  <Trash2 aria-hidden="true" />
                  Eliminar
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
