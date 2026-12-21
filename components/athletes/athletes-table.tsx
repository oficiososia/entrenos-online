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

import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
import { GrupoChip } from "@/components/grupos/grupo-chip";
import { MoverAGrupoBarra } from "@/components/grupos/mover-a-grupo-barra";
import { cn } from "@/lib/utils";
import { useAltoHastaElFinal } from "@/components/ui/use-alto-hasta-el-final";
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

/**
 * Los grupos, cuando están activos (migración aplicada y leídos bien). Sin
 * ellos la tabla es la de siempre: ni columna «Grupo» ni selección.
 */
export interface GruposDeLaTabla {
  lista: Array<{ id: string; nombre: string; color: string }>;
  /** athleteId → id de su grupo. */
  grupoDe: Record<string, string>;
}

interface AthletesTableProps {
  rows: AthleteRowVM[];
  hasActiveFilters?: boolean;
  grupos?: GruposDeLaTabla | null;
}

const DISCIPLINE_ORDER: DisciplineCode[] = ["natacion", "ciclismo", "carrera"];

export function AthletesTable({
  rows,
  hasActiveFilters = false,
  grupos = null,
}: AthletesTableProps) {
  const router = useRouter();
  // Selección para mover a un grupo. Solo existe con los grupos activos.
  const [seleccion, setSeleccion] = React.useState<string[]>([]);
  const idsVisibles = rows.map((r) => r.id);
  const seleccionVisible = seleccion.filter((id) => idsVisibles.includes(id));
  const todosMarcados = rows.length > 0 && seleccionVisible.length === rows.length;
  const grupoPorId = new Map((grupos?.lista ?? []).map((g) => [g.id, g]));
  function grupoDeAtleta(id: string) {
    const gid = grupos?.grupoDe[id];
    return gid ? (grupoPorId.get(gid) ?? null) : null;
  }
  function alternar(id: string, marcado: boolean) {
    setSeleccion((prev) => (marcado ? [...new Set([...prev, id])] : prev.filter((x) => x !== id)));
  }
  const [confirmDelete, setConfirmDelete] = React.useState<AthleteRowVM | null>(
    null,
  );
  const [isPending, startTransition] = React.useTransition();
  const cajaDeLaTabla = React.useRef<HTMLDivElement>(null);
  // Debajo de la tabla solo queda el relleno de la página.
  const altoMaximo = useAltoHastaElFinal(cajaDeLaTabla, 24);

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
      // Las tres disciplinas en UNA línea (pulido 21-dic-2026): todas las
      // filas miden lo mismo.
      <div className="flex flex-nowrap items-center gap-2">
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
                <span className="text-[11px] text-muted-foreground">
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
      {grupos ? (
        <MoverAGrupoBarra
          seleccion={seleccionVisible}
          grupos={grupos.lista}
          algunoConGrupo={seleccionVisible.some((id) => grupos.grupoDe[id] != null)}
          onLimpiar={() => setSeleccion([])}
        />
      ) : null}
      <ul className="flex flex-col gap-2 md:hidden">
        {rows.map((row) => {
          const fullName = `${row.first_name} ${row.last_name}`.trim();
          const grupoFila = grupoDeAtleta(row.id);
          return (
            <li key={row.id}>
              <div
                onClick={() => navigateTo(row.id)}
                className="flex cursor-pointer flex-col gap-2 rounded-[10px] border border-border bg-card p-3 transition-colors hover:bg-muted/30"
              >
                <div className="flex items-start gap-2">
                  {grupos ? (
                    <Checkbox
                      className="mt-2 size-4 shrink-0"
                      aria-label={`Seleccionar a ${fullName}`}
                      data-ayuda="atletas-seleccionar"
                      checked={seleccionVisible.includes(row.id)}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => alternar(row.id, e.target.checked)}
                    />
                  ) : null}
                  <AthleteAvatar
                    firstName={row.first_name}
                    lastName={row.last_name}
                    size="sm"
                    photoUrl={row.photo_url}
                  />
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/athletes/${row.id}`}
                      data-ayuda="atletas-fila"
                      onClick={(e) => e.stopPropagation()}
                      className="block truncate text-sm font-medium text-foreground outline-none hover:underline foco"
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
                  {grupoFila ? (
                    <GrupoChip nombre={grupoFila.nombre} color={grupoFila.color} />
                  ) : null}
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
                      <span className="text-sm text-muted-foreground">Activo</span>
                    ) : (
                      <span className="text-sm text-muted-foreground">Inactivo</span>
                    )}
                  </span>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {/* Desktop (md+): tabla completa. */}
      {/* La tabla desplaza DENTRO de sí, con la cabecera fija, como «Mis
          atletas» de Inicio: termina en el borde de la ventana. */}
      <div ref={cajaDeLaTabla} className="hidden overflow-hidden rounded-xl bg-card shadow-tarjeta md:block">
        <Table
          claseContenedor="overflow-y-auto overscroll-contain"
          estiloContenedor={altoMaximo ? { maxHeight: altoMaximo } : undefined}
          className="[&_td]:py-1.5 [&_th]:sticky [&_th]:top-0 [&_th]:z-20 [&_th]:bg-card [&_th]:shadow-[inset_0_-1px_0_var(--border)]"
        >
          <TableHeader className="[&_tr]:border-b-0">
            <TableRow className="hover:bg-transparent">
              {grupos ? (
                <TableHead className="w-[36px] pointer-coarse:pl-4">
                  <Checkbox
                    className="size-4 align-middle"
                    aria-label="Seleccionar todos los atletas de la lista"
                    checked={todosMarcados}
                    onChange={(e) => setSeleccion(e.target.checked ? idsVisibles : [])}
                  />
                </TableHead>
              ) : null}
              <TableHead>Atleta</TableHead>
              <TableHead>Email</TableHead>
              {grupos ? <TableHead className="w-[160px]">Grupo</TableHead> : null}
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
          const grupoFila = grupoDeAtleta(row.id);
              return (
                <TableRow
                  key={row.id}
                  onClick={() => navigateTo(row.id)}
                  className={cn(
                    "cursor-pointer",
                  )}
                >
                  {grupos ? (
                    <TableCell className="pointer-coarse:pl-4" onClick={(e) => e.stopPropagation()}>
                      <Checkbox
                        className="size-4 align-middle"
                        aria-label={`Seleccionar a ${fullName}`}
                        data-ayuda="atletas-seleccionar"
                        checked={seleccionVisible.includes(row.id)}
                        onChange={(e) => alternar(row.id, e.target.checked)}
                      />
                    </TableCell>
                  ) : null}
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
                        data-ayuda="atletas-fila"
                        onClick={(e) => e.stopPropagation()}
                        className="touch-target text-sm font-medium text-foreground outline-none hover:underline foco"
                      >
                        {fullName}
                      </Link>
                    </div>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {row.email ?? "—"}
                  </TableCell>
                  {grupos ? (
                    <TableCell>
                      {grupoFila ? (
                        <GrupoChip nombre={grupoFila.nombre} color={grupoFila.color} />
                      ) : (
                        <span className="text-xs text-muted-foreground">Sin grupo</span>
                      )}
                    </TableCell>
                  ) : null}
                  <TableCell className="text-right text-sm font-mono tabular-nums text-foreground">
                    {row.age != null ? row.age : "—"}
                  </TableCell>
                  <TableCell>{renderLevels(row)}</TableCell>
                  <TableCell>
                    <span className="text-xs font-mono tabular-nums text-muted-foreground">
                      {row.available_days.length}d
                      {row.weekly_hours_target != null
                        ? ` · ${formatNumber(row.weekly_hours_target, "auto")}h`
                        : ""}
                    </span>
                  </TableCell>
                  <TableCell>
                    {row.is_active ? (
                      <span className="text-sm text-muted-foreground">Activo</span>
                    ) : (
                      <span className="text-sm text-muted-foreground">Inactivo</span>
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
              ? Es permanente: se borran su ficha, su histórico, el chat y su
              cuenta de Nexo.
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
