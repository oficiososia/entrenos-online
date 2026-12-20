"use client";

/**
 * modal-del-hueco.tsx — EL ENTRENO de un hueco del plan del grupo, editable
 * ENTERO desde el modal, como el de TrainingPeaks (25-oct-2026: «que me
 * permita editarlo entero y ver a los niveles cómo les afecta»). Se abre al
 * tocar la tarjeta del hueco en el mes (`semanas-del-grupo.tsx`).
 *
 *   · arriba, la cabecera de TP: fecha, hora, deporte, zona, duración y
 *     distancia planificadas;
 *   · a la izquierda, el entreno: la escalera y sus peldaños (del nivel de
 *     referencia) con «fijado», el texto de la principal (editarlo lo pasa a
 *     texto libre, el mismo para todos; «Biblioteca» lo devuelve), la barra de
 *     zonas que sale de leer ese texto (`parseWorkoutDescription` +
 *     `ZoneSplitBar`, la de toda la app), el entreno entero tal como se copia
 *     (`EntrenoEntero`), «para quién» y las notas;
 *   · a la derecha, LOS NIVELES: cada atleta del grupo con su nivel y lo que
 *     le toca (sesión, duración y distancia), por la misma regla que «Aplicar»
 *     (`repartoDelHueco`, lib/grupos/reparto-del-hueco.ts), recalculado en
 *     vivo con cada cambio del borrador;
 *     Tocar la fila de un atleta abre lo de SU NIVEL (`ajustes-por-nivel.ts`):
 *     otro peldaño de su escalera en ese nivel, su texto, su duración o su
 *     distancia, solo para ese nivel; «Como el grupo» lo quita. Se guarda con
 *     el hueco (`ajustesPorNivel`);
 *   · abajo, Borrar · Opcional · Cancelar · Guardar · Guardar y cerrar.
 *     «Opcional» (decisión 15) se guarda al tocarlo, aparte del borrador
 *     (`marcarHuecoOpcionalAction`): llega opcional a cada atleta al «Aplicar».
 *
 * Lo que se guarda es el HUECO del grupo (`cambiarHuecoAction`, solo lo que
 * cambió): a cada atleta le llega el de su nivel al «Aplicar», como siempre.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Loader2, Pencil, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { ZoneSplitBar } from "@/components/domain/zone-split-bar";
import { EntrenoEntero } from "@/components/periodization/entreno-entero";
import { EntrenoPorBloquesDeTexto } from "@/components/workouts/entreno-por-bloques";
import { EntrenoConMarco, useMarcoDelEditor } from "@/components/workouts/marco-del-entreno";
import { cn } from "@/lib/utils";
import { disciplineLabel, formatBlockTarget } from "@/lib/format";
import { shiftIso } from "@/lib/periodization/utils";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { isDisciplineCode } from "@/lib/workouts/codigos";
import { distanciaEnTexto, leerDistancia, leerDuracion, relojLargo, unidadDeDistancia } from "@/lib/workouts/medida-escrita";
import type { CarreraDelPlanDelGrupo, HuecoVista } from "@/lib/grupos/plan-del-grupo-queries";
import {
  borradorDeHueco,
  cambiosDelBorrador,
  peldanosDelHueco,
  peldanosDelNivel,
  repartoDelHueco,
  type BorradorDelHueco,
  type DatosDeNiveles,
  type FilaDelReparto,
  type SemanaDelPlan,
} from "@/lib/grupos/reparto-del-hueco";
import { ajusteDelNivel, conAjusteDelNivel, type AjusteDeNivel } from "@/lib/grupos/ajustes-por-nivel";
import { cambiarHuecoAction, nivelesDelHuecoAction, quitarHuecoAction } from "@/app/(app)/athletes/grupos/plan-del-grupo-actions";
import { marcarHuecoOpcionalAction } from "@/app/(app)/temporada/opcional-actions";
import { AlternativasDelHueco } from "./alternativas-del-hueco";

const DEPORTES = ["natacion", "ciclismo", "carrera", "gimnasio"] as const;
const ZONAS = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"] as const;
const SIN = "__sin__";
const TODO_EL_GRUPO = "__grupo__";
const CAMPO = "flex min-w-0 flex-col gap-1";
const ROTULO = "text-xs font-medium text-muted-foreground";
const ALTO = "h-11";

export function ModalDelHueco({
  grupoId,
  hueco,
  semanas,
  carreras,
  verComo,
  onCerrar,
}: {
  grupoId: string;
  /** El hueco abierto (fresco del plan), o null = cerrado. */
  hueco: HuecoVista | null;
  /** Las semanas de SU plan: la fecha se mueve dentro de ellas. */
  semanas: readonly SemanaDelPlan[];
  /** Las carreras del plan con quién va: «para quién». */
  carreras: readonly CarreraDelPlanDelGrupo[];
  /** «Ver como»: su fila sale resaltada en los niveles. */
  verComo: string | null;
  onCerrar: () => void;
}) {
  // Lo último guardado de cada hueco, con la revisión que tenía: si se vuelve a
  // abrir antes de que llegue la página releída, se abre con lo guardado y no
  // con lo de antes (un «Guardar» sobre lo viejo no guardaría nada).
  const [guardados, setGuardados] = React.useState<ReadonlyMap<string, { revision: number; b: BorradorDelHueco }>>(new Map());
  const guardado = hueco ? guardados.get(hueco.id) : undefined;
  return (
    <Dialog open={hueco != null} onOpenChange={(o) => (!o ? onCerrar() : undefined)}>
      <DialogContent
        data-testid="modal-del-hueco"
        className="flex max-h-[94dvh] w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(1180px,calc(100vw-2rem))]"
      >
        {hueco ? (
          <Editor
            key={hueco.id}
            grupoId={grupoId}
            hueco={hueco}
            inicial={guardado && guardado.revision === hueco.revision ? guardado.b : null}
            onGuardado={(b) => setGuardados((m) => new Map(m).set(hueco.id, { revision: hueco.revision, b }))}
            semanas={semanas}
            carreras={carreras}
            verComo={verComo}
            onCerrar={onCerrar}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function Editor({
  grupoId,
  hueco,
  inicial,
  onGuardado,
  semanas,
  carreras,
  verComo,
  onCerrar,
}: {
  grupoId: string;
  hueco: HuecoVista;
  /** Lo guardado que la página todavía no ha releído (null = lo del hueco). */
  inicial: BorradorDelHueco | null;
  onGuardado: (b: BorradorDelHueco) => void;
  semanas: readonly SemanaDelPlan[];
  carreras: readonly CarreraDelPlanDelGrupo[];
  verComo: string | null;
  onCerrar: () => void;
}) {
  const router = useRouter();
  const [original, setOriginal] = React.useState<BorradorDelHueco>(() => inicial ?? borradorDeHueco(hueco));
  const [b, setB] = React.useState<BorradorDelHueco>(original);
  const [duracionTxt, setDuracionTxt] = React.useState(() => relojLargo(original.duracionPedidaS));
  const [distanciaTxt, setDistanciaTxt] = React.useState(() => distanciaEnTexto(original.distanciaPedidaM, original.disciplina));
  const [datos, setDatos] = React.useState<DatosDeNiveles | null>(null);
  const [errorDatos, setErrorDatos] = React.useState<string | null>(null);
  const [guardando, startGuardar] = React.useTransition();
  const [nivelAbierto, setNivelAbierto] = React.useState<number | null>(null);
  // «Opcional»: se guarda al tocarlo. `undefined` en el hueco = la base no tiene la columna: no se ofrece.
  const [opcional, setOpcional] = React.useState(hueco.opcional === true);
  const [marcandoOpcional, startOpcional] = React.useTransition();
  function alternarOpcional(v: boolean) {
    setOpcional(v);
    startOpcional(async () => {
      const r = await marcarHuecoOpcionalAction(grupoId, hueco.id, v);
      if (!r.ok) {
        setOpcional(!v);
        toast.error(r.error);
        return;
      }
      toast.success(v ? "Marcada opcional" : "Ya no es opcional", { description: "Pendiente de aplicar" });
      router.refresh();
    });
  }
  const cambia = (p: Partial<BorradorDelHueco>) => setB((x) => ({ ...x, ...p }));
  const ajustarNivel = (n: number, a: AjusteDeNivel | null) =>
    setB((x) => ({ ...x, ajustesPorNivel: conAjusteDelNivel(x.ajustesPorNivel, n, a) }));
  // Su técnica o la del grupo, por atleta (`tecnica-por-atleta.ts`): entra en el borrador y se guarda con el hueco.
  const alternarTecnica = (athleteId: string) =>
    setB((x) => {
      const ya = new Set(x.tecnicaComoElGrupo ?? []);
      if (ya.has(athleteId)) ya.delete(athleteId);
      else ya.add(athleteId);
      return { ...x, tecnicaComoElGrupo: ya.size > 0 ? [...ya] : null };
    });
  const marco = useMarcoDelEditor(hueco.marcoEditado ?? null);

  // Los niveles: UNA lectura, la de la escalera del entreno guardado (en el
  // modal solo se cambia de peldaño dentro de ella o se pasa a texto libre:
  // ni lo uno ni lo otro vuelve a leer).
  const workoutGuardado = original.workoutId;
  React.useEffect(() => {
    let vivo = true;
    nivelesDelHuecoAction(grupoId, workoutGuardado, { fecha: original.fecha, titulo: original.titulo, disciplina: original.disciplina })
      .then((r) => {
        if (!vivo) return;
        if (r.ok) {
          setDatos(r.data);
          setErrorDatos(null);
        } else setErrorDatos(r.error);
      })
      .catch(() => vivo && setErrorDatos("No he podido leer los niveles."));
    return () => {
      vivo = false;
    };
  }, [grupoId, workoutGuardado, original.fecha, original.titulo, original.disciplina]);

  const van = React.useMemo(() => new Map(carreras.map((c) => [c.id, c.van] as const)), [carreras]);
  const reparto = React.useMemo(() => (datos ? repartoDelHueco(b, datos, van) : null), [b, datos, van]);
  const peldanos = React.useMemo(() => (datos ? peldanosDelHueco(b, datos) : []), [b, datos]);

  const deBiblioteca = b.workoutId != null;
  const textoPrincipal = deBiblioteca
    ? (datos?.fichas[b.workoutId!]?.titulo ?? (b.workoutId === hueco.workoutId ? hueco.tituloVisible : ""))
    : (b.titulo ?? "");
  const lectura = React.useMemo(
    () => (isDisciplineCode(b.disciplina) && textoPrincipal.trim() ? parseWorkoutDescription(textoPrincipal, b.disciplina) : null),
    [textoPrincipal, b.disciplina],
  );
  const duracionMala = leerDuracion(duracionTxt) === false;
  const distanciaMala = leerDistancia(distanciaTxt, b.disciplina) === false;
  const cambios = cambiosDelBorrador(original, b, semanas);
  const sucio = cambios.ok ? cambios.hay || marco.cambiado : true;

  const primerDia = semanas.reduce<string | null>((m, s) => (m == null || s.weekStart < m ? s.weekStart : m), null);
  const ultimoDia = semanas.reduce<string | null>((m, s) => {
    const fin = shiftIso(s.weekStart, 6);
    return m == null || fin > m ? fin : m;
  }, null);

  function guardar(cerrar: boolean) {
    if (duracionMala || distanciaMala) {
      toast.error(duracionMala ? "Duración no válida." : "Distancia no válida.");
      return;
    }
    if (!cambios.ok) {
      toast.error(cambios.error);
      return;
    }
    if (!cambios.hay && !marco.cambiado) {
      if (cerrar) onCerrar();
      return;
    }
    const guardado = b;
    startGuardar(async () => {
      const r = await cambiarHuecoAction(grupoId, hueco.id, { ...cambios.cambios, ...(marco.cambiado ? { marcoEditado: marco.marco } : {}) });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      marco.alGuardar();
      toast.success("Guardado", { description: "Pendiente de aplicar" });
      setOriginal(guardado);
      onGuardado(guardado);
      router.refresh();
      if (cerrar) onCerrar();
    });
  }

  function borrar() {
    startGuardar(async () => {
      const r = await quitarHuecoAction(grupoId, hueco.id);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success("Hueco quitado", {
        description: "Pendiente de aplicar",
        action: {
          label: "Deshacer",
          onClick: () => {
            void quitarHuecoAction(grupoId, hueco.id, true).then((d) => {
              if (!d.ok) toast.error(d.error);
              router.refresh();
            });
          },
        },
      });
      router.refresh();
      onCerrar();
    });
  }

  /** Editar el texto de un entreno de la biblioteca lo deja como texto libre (el mismo para todos). */
  function escribirTexto(t: string) {
    if (deBiblioteca) cambia({ workoutId: null, familyId: null, peldano: null, nivelRef: null, fijado: false, titulo: t });
    else cambia({ titulo: t });
  }

  function volverALaBiblioteca() {
    cambia({
      workoutId: original.workoutId,
      familyId: original.familyId,
      peldano: original.peldano,
      nivelRef: original.nivelRef,
      fijado: original.fijado,
      titulo: original.titulo,
      disciplina: original.disciplina,
      zona: original.zona,
    });
  }

  const tituloVisible = deBiblioteca ? (hueco.escalera ?? textoPrincipal) : (b.titulo?.split("\n")[0] ?? "");

  return (
    <>
      {/* Cabecera: como la de TP. */}
      <div className="flex flex-col gap-3 border-b border-border p-4 pr-12">
        <DialogTitle className="line-clamp-2 text-lg font-semibold leading-tight">{tituloVisible || "Entreno"}</DialogTitle>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <div className={CAMPO}>
            <Label htmlFor="hueco-fecha" className={ROTULO}>
              Fecha
            </Label>
            <Input
              id="hueco-fecha"
              type="date"
              className={ALTO}
              value={b.fecha}
              min={primerDia ?? undefined}
              max={ultimoDia ?? undefined}
              onChange={(e) => e.target.value && cambia({ fecha: e.target.value })}
            />
          </div>
          <div className={CAMPO}>
            <Label htmlFor="hueco-hora" className={ROTULO}>
              Hora
            </Label>
            <Input id="hueco-hora" type="time" className={ALTO} value={b.hora ?? ""} onChange={(e) => cambia({ hora: e.target.value || null })} />
          </div>
          <div className={CAMPO}>
            <span className={ROTULO}>Deporte</span>
            <Select
              value={b.disciplina}
              disabled={deBiblioteca}
              onValueChange={(v: string | null) => {
                if (!v) return;
                cambia({ disciplina: v });
                const m = leerDistancia(distanciaTxt, b.disciplina);
                if (typeof m === "number") setDistanciaTxt(distanciaEnTexto(m, v));
              }}
            >
              <SelectTrigger aria-label="Deporte" className={cn("w-full data-[size=default]:h-11")}>
                <SelectValue>{disciplineLabel(b.disciplina === "gimnasio" ? "Fuerza" : b.disciplina)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {DEPORTES.map((d) => (
                  <SelectItem key={d} value={d} className="min-h-11">
                    {d === "gimnasio" ? "Fuerza" : disciplineLabel(d)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className={CAMPO}>
            <span className={ROTULO}>Zona</span>
            <Select value={b.zona ?? SIN} disabled={deBiblioteca} onValueChange={(v: string | null) => cambia({ zona: !v || v === SIN ? null : v })}>
              <SelectTrigger aria-label="Zona" className={cn("w-full data-[size=default]:h-11")}>
                <SelectValue>{b.zona ?? "—"}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SIN} className="min-h-11">
                  —
                </SelectItem>
                {ZONAS.map((z) => (
                  <SelectItem key={z} value={z} className="min-h-11">
                    {z}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className={CAMPO}>
            <Label htmlFor="hueco-duracion" className={ROTULO}>
              Duración
            </Label>
            <Input
              id="hueco-duracion"
              aria-label="Duración planificada"
              inputMode="numeric"
              placeholder={relojLargo(deBiblioteca ? datos?.fichas[b.workoutId!]?.duracionS : null) || "h:mm:ss"}
              className={cn(ALTO, "font-mono tabular-nums")}
              aria-invalid={duracionMala || undefined}
              value={duracionTxt}
              onChange={(e) => {
                setDuracionTxt(e.target.value);
                const s = leerDuracion(e.target.value);
                if (s !== false) cambia({ duracionPedidaS: s });
              }}
              onBlur={() => {
                const s = leerDuracion(duracionTxt);
                if (s !== false) setDuracionTxt(relojLargo(s));
              }}
            />
          </div>
          <div className={CAMPO}>
            <Label htmlFor="hueco-distancia" className={ROTULO}>
              Distancia ({unidadDeDistancia(b.disciplina)})
            </Label>
            <Input
              id="hueco-distancia"
              aria-label="Distancia planificada"
              inputMode="decimal"
              placeholder={distanciaEnTexto(deBiblioteca ? datos?.fichas[b.workoutId!]?.metros : null, b.disciplina) || "—"}
              className={cn(ALTO, "font-mono tabular-nums")}
              aria-invalid={distanciaMala || undefined}
              value={distanciaTxt}
              onChange={(e) => {
                setDistanciaTxt(e.target.value);
                const m = leerDistancia(e.target.value, b.disciplina);
                if (m !== false) cambia({ distanciaPedidaM: m });
              }}
            />
          </div>
        </div>
      </div>

      <div data-scroll-modal className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* El entreno. */}
        <div className="flex min-w-0 flex-col gap-3">
          {deBiblioteca ? (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-sm font-medium">{hueco.escalera ?? "Biblioteca"}</span>
                {b.nivelRef != null ? <span className="font-mono text-xs tabular-nums text-muted-foreground">N{b.nivelRef}</span> : null}
                <label className="ml-auto flex min-h-11 items-center gap-2 text-sm">
                  <Switch checked={b.fijado} onCheckedChange={(v) => cambia({ fijado: v })} aria-label="Fijado: el mismo para todos" />
                  Fijado
                </label>
              </div>
              {peldanos.length > 0 ? (
                <div role="radiogroup" aria-label="Peldaño" className="flex flex-wrap gap-1.5">
                  {peldanos.map((p) => (
                    <Button
                      key={p.workoutId}
                      type="button"
                      role="radio"
                      aria-checked={b.workoutId === p.workoutId}
                      aria-label={`Peldaño ${p.peldano}${p.titulo ? `: ${p.titulo}` : ""}`}
                      variant={b.workoutId === p.workoutId ? "default" : "outline"}
                      className="size-11 font-mono tabular-nums"
                      onClick={() => cambia({ workoutId: p.workoutId, peldano: p.peldano })}
                    >
                      {p.peldano}
                    </Button>
                  ))}
                </div>
              ) : datos == null && !errorDatos ? (
                <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Cargando" />
              ) : null}
            </div>
          ) : original.workoutId != null ? (
            <Button type="button" variant="outline" className="min-h-11 w-fit" onClick={volverALaBiblioteca}>
              <BookOpen aria-hidden="true" />
              {hueco.escalera ?? "Biblioteca"}
            </Button>
          ) : null}

          <div className={CAMPO}>
            <Label htmlFor="hueco-texto" className={ROTULO}>
              Estructura
            </Label>
            <Textarea
              id="hueco-texto"
              data-ayuda="hueco-estructura"
              className="min-h-24 font-mono text-sm"
              value={textoPrincipal}
              onChange={(e) => escribirTexto(e.target.value)}
            />
            <div className="flex min-h-6 items-center gap-2">
              <ZoneSplitBar structure={lectura?.structure ?? null} barClassName="h-3 w-full max-w-72" className="w-full" />
            </div>
            {deBiblioteca ? (
              <EntrenoPorBloquesDeTexto texto={textoPrincipal} disciplina={b.disciplina} />
            ) : (
              <EntrenoConMarco
                texto={textoPrincipal}
                disciplina={b.disciplina}
                zona={b.zona}
                nivel={b.nivelRef}
                planificado={b.disciplina === "natacion" ? b.distanciaPedidaM : b.duracionPedidaS}
                marco={marco.marco}
                onMarco={(m, total) => {
                  marco.setMarco(m);
                  if (total != null && b.disciplina === "natacion") {
                    cambia({ distanciaPedidaM: total });
                    setDistanciaTxt(distanciaEnTexto(total, b.disciplina));
                  } else if (total != null) {
                    cambia({ duracionPedidaS: total });
                    setDuracionTxt(relojLargo(total));
                  }
                }}
              />
            )}
          </div>

          {hueco.disciplina === "natacion" || hueco.disciplina === "carrera" || hueco.disciplina === "ciclismo" ? (
            <AlternativasDelHueco grupoId={grupoId} huecoId={hueco.id} disciplina={hueco.disciplina} onPuesta={onCerrar} />
          ) : null}

          {deBiblioteca ? (
            <div className="rounded-lg border border-border p-3">
              <EntrenoEntero
                workoutId={b.workoutId}
                descripcion={textoPrincipal}
                duracionS={b.duracionPedidaS ?? datos?.fichas[b.workoutId!]?.duracionS ?? null}
                volumenM={b.distanciaPedidaM ?? datos?.fichas[b.workoutId!]?.metros ?? null}
                tss={null}
                duracionPedidaS={b.duracionPedidaS}
              />
            </div>
          ) : null}

          {carreras.length > 0 || b.carreraId ? (
            <div className={CAMPO}>
              <span className={ROTULO}>Para quién</span>
              <Select
                value={b.carreraId ?? TODO_EL_GRUPO}
                onValueChange={(v: string | null) => cambia({ carreraId: !v || v === TODO_EL_GRUPO ? null : v })}
              >
                <SelectTrigger aria-label="Para quién" className={cn("w-full data-[size=default]:h-11")}>
                  <SelectValue>
                    {b.carreraId ? (carreras.find((c) => c.id === b.carreraId)?.nombre ?? "Carrera") : "Todo el grupo"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={TODO_EL_GRUPO} className="min-h-11">
                    Todo el grupo
                  </SelectItem>
                  {carreras.map((c) => (
                    <SelectItem key={c.id} value={c.id} className="min-h-11">
                      Los que van a {c.nombre} ({c.van.length})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          <div className={CAMPO}>
            <Label htmlFor="hueco-notas" className={ROTULO}>
              Notas
            </Label>
            <Textarea id="hueco-notas" className="min-h-16" value={b.notas ?? ""} onChange={(e) => cambia({ notas: e.target.value })} />
          </div>
        </div>

        {/* Los niveles: lo que le toca a cada uno, en vivo. */}
        <section aria-label="Niveles" data-ayuda="hueco-niveles" className="flex min-w-0 flex-col gap-2">
          <span className={ROTULO}>Niveles</span>
          {errorDatos ? (
            <p role="alert" className="text-sm text-destructive">
              {errorDatos}
            </p>
          ) : reparto == null ? (
            <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Cargando" />
          ) : (
            <Table data-testid="niveles-del-hueco" className="table-fixed text-xs">
              <TableHeader>
                <TableRow>
                  <TableHead className="h-8 w-[24%] px-2">Atleta</TableHead>
                  <TableHead className="h-8 w-12 px-2 text-right">N</TableHead>
                  <TableHead className="h-8 px-2">Sesión</TableHead>
                  <TableHead className="h-8 w-[4.5rem] px-2 text-right">Duración</TableHead>
                  <TableHead className="h-8 w-[4.5rem] px-2 text-right">Distancia</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {reparto.map((f, i) => {
                  // El editor de un nivel se abre una vez, bajo el primero de ese nivel.
                  const abierto = nivelAbierto === f.nivel && reparto.findIndex((x) => x.nivel === f.nivel) === i;
                  const alternar = () => setNivelAbierto((n) => (n === f.nivel ? null : f.nivel));
                  return (
                    <React.Fragment key={f.athleteId}>
                      <TableRow
                        data-atleta={f.athleteId}
                        data-ajustado={f.ajustado || undefined}
                        className={cn(
                          "cursor-pointer",
                          f.noLeLlega && "opacity-50",
                          verComo === f.athleteId && "bg-primary/10",
                          nivelAbierto === f.nivel && "bg-muted/60",
                        )}
                        onClick={alternar}
                      >
                        <TableCell className="h-11 whitespace-normal break-words px-2 py-1.5 align-top font-medium">{f.nombre}</TableCell>
                        <TableCell className="px-2 py-1.5 text-right align-top font-mono tabular-nums">
                          <button
                            type="button"
                            aria-expanded={nivelAbierto === f.nivel}
                            aria-label={`Editar N${f.nivel} (${f.nombre})`}
                            data-ayuda="hueco-nivel"
                            className="-my-1 inline-flex min-h-11 items-center gap-1 rounded px-1 hover:bg-muted"
                            onClick={(e) => {
                              e.stopPropagation();
                              alternar();
                            }}
                          >
                            {f.ajustado ? <Pencil className="size-3 text-amber-600 dark:text-amber-400" aria-label="Ajustado" /> : null}
                            {f.declarado ? `N${f.nivel}` : `≈N${f.nivel}`}
                          </button>
                        </TableCell>
                        <TableCell className={cn("whitespace-normal px-2 py-1.5 align-top", f.noLeLlega && "line-through")}>
                          {/* Solo las series que cambian respecto a la sesión del grupo («Igual» si ninguna). */}
                          <EntrenoPorBloquesDeTexto texto={f.sesion} referencia={textoPrincipal} disciplina={b.disciplina} compacto fallback={<span className="block break-words font-mono">{f.sesion}</span>} />
                          {f.peldano ? <span className="block font-mono text-[10px] text-muted-foreground">{f.peldano}</span> : null}
                          {f.nota ? <span className="block text-[10px] text-amber-700 dark:text-amber-300">{f.nota}</span> : null}
                          {f.tecnica ? (
                            <span data-tecnica-del-atleta className="mt-0.5 flex flex-wrap items-center gap-x-2">
                              <span className={cn("font-mono text-[10px]", f.tecnica.comoElGrupo ? "text-muted-foreground line-through" : "text-violet-700 dark:text-violet-300")}>
                                {f.tecnica.cambios}
                              </span>
                              <button
                                type="button"
                                aria-pressed={f.tecnica.comoElGrupo}
                                aria-label={f.tecnica.comoElGrupo ? `Su técnica (${f.nombre})` : `Técnica del grupo (${f.nombre})`}
                                className="-my-1 inline-flex min-h-11 items-center rounded px-1 text-[11px] underline decoration-dotted hover:bg-muted"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  alternarTecnica(f.athleteId);
                                }}
                              >
                                {f.tecnica.comoElGrupo ? "Su técnica" : "Como el grupo"}
                              </button>
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell className="px-2 py-1.5 text-right align-top font-mono tabular-nums">
                          {f.duracionS ? relojLargo(f.duracionS) : "—"}
                        </TableCell>
                        <TableCell className="px-2 py-1.5 text-right align-top font-mono tabular-nums">
                          {formatBlockTarget({ target_duration_seconds: null, target_volume_meters: f.metros }) ?? "—"}
                        </TableCell>
                      </TableRow>
                      {abierto && datos ? (
                        <TableRow data-editor-nivel={f.nivel} className="hover:bg-transparent">
                          <TableCell colSpan={5} className="whitespace-normal bg-muted/30 px-2 py-2">
                            <EditorDelNivel
                              fila={f}
                              borrador={b}
                              datos={datos}
                              cuantos={reparto.filter((x) => x.nivel === f.nivel).length}
                              onCambiar={(a) => ajustarNivel(f.nivel, a)}
                              onCerrar={() => setNivelAbierto(null)}
                            />
                          </TableCell>
                        </TableRow>
                      ) : null}
                    </React.Fragment>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </section>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-border bg-muted/40 p-3">
        <Button type="button" variant="destructive" className="min-h-11" disabled={guardando} onClick={borrar}>
          <Trash2 aria-hidden="true" />
          Borrar
        </Button>
        {hueco.opcional !== undefined ? (
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <Switch
              checked={opcional}
              disabled={guardando || marcandoOpcional}
              onCheckedChange={alternarOpcional}
              aria-label="Opcional: no cuenta como no hecha ni suma a lo previsto"
            />
            Opcional
          </label>
        ) : null}
        <div className="ml-auto flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="min-h-11" disabled={guardando} onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="button" variant="outline" className="min-h-11" disabled={guardando || !sucio} onClick={() => guardar(false)}>
            Guardar
          </Button>
          <Button type="button" className="min-h-11" disabled={guardando} onClick={() => guardar(true)} data-ayuda="hueco-guardar">
            {guardando ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            Guardar y cerrar
          </Button>
        </div>
      </div>
    </>
  );
}

/**
 * Lo de UN NIVEL del hueco: otro peldaño de su escalera en ese nivel (o su
 * texto, en un hueco de texto), su duración y su distancia. Cada cambio entra
 * en el borrador (`ajustesPorNivel`) y la tabla lo recalcula en vivo; a todos
 * los atletas de ese nivel les llega lo mismo.
 */
function EditorDelNivel({
  fila,
  borrador,
  datos,
  cuantos,
  onCambiar,
  onCerrar,
}: {
  fila: FilaDelReparto;
  borrador: BorradorDelHueco;
  datos: DatosDeNiveles;
  /** Cuántos atletas del grupo tienen ese nivel. */
  cuantos: number;
  onCambiar: (a: AjusteDeNivel | null) => void;
  onCerrar: () => void;
}) {
  const n = fila.nivel;
  const actual = ajusteDelNivel(borrador.ajustesPorNivel, n);
  const peldanos = peldanosDelNivel(borrador, datos, n);
  const deTexto = borrador.workoutId == null;
  const [duracionTxt, setDuracionTxt] = React.useState(() => relojLargo(fila.duracionS));
  const [distanciaTxt, setDistanciaTxt] = React.useState(() => distanciaEnTexto(fila.metros, borrador.disciplina));
  const [texto, setTexto] = React.useState(() => (fila.sesion === "—" ? "" : fila.sesion));
  const pon = (p: AjusteDeNivel) => onCambiar({ ...(actual ?? {}), ...p });
  return (
    <div className="flex flex-col gap-2" data-testid="editor-del-nivel">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs font-medium tabular-nums">
          N{n} · {cuantos}
        </span>
        <div className="ml-auto flex gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={!actual}
            onClick={() => {
              onCambiar(null);
              setDuracionTxt(relojLargo(borrador.duracionPedidaS));
              setDistanciaTxt(distanciaEnTexto(borrador.distanciaPedidaM, borrador.disciplina));
              setTexto(borrador.titulo ?? "");
            }}
          >
            <Undo2 aria-hidden="true" />
            Como el grupo
          </Button>
          <Button type="button" variant="secondary" className="min-h-11" onClick={onCerrar}>
            Hecho
          </Button>
        </div>
      </div>
      {peldanos.length > 0 ? (
        <div role="radiogroup" aria-label={`Peldaño de N${n}`} className="flex flex-wrap gap-1.5">
          {peldanos.map((p) => (
            <Button
              key={p.workoutId}
              type="button"
              role="radio"
              aria-checked={fila.workoutId === p.workoutId}
              aria-label={`N${n} peldaño ${p.peldano}${p.titulo ? `: ${p.titulo}` : ""}`}
              variant={fila.workoutId === p.workoutId ? "default" : "outline"}
              className="size-11 font-mono tabular-nums"
              onClick={() => pon({ workoutId: p.workoutId, titulo: null })}
            >
              {p.peldano}
            </Button>
          ))}
        </div>
      ) : deTexto ? (
        <Textarea
          aria-label={`Sesión de N${n}`}
          className="min-h-16 font-mono text-xs"
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            const t = e.target.value.trim();
            pon({ titulo: t && t !== (borrador.titulo ?? "").trim() ? t : null });
          }}
        />
      ) : null}
      <div className="grid grid-cols-2 gap-2 sm:max-w-sm">
        <Input
          aria-label={`Duración de N${n}`}
          inputMode="numeric"
          placeholder="h:mm:ss"
          className={cn(ALTO, "font-mono tabular-nums")}
          value={duracionTxt}
          aria-invalid={leerDuracion(duracionTxt) === false || undefined}
          onChange={(e) => {
            setDuracionTxt(e.target.value);
            const s = leerDuracion(e.target.value);
            if (s !== false) pon({ duracionS: s && s !== (borrador.duracionPedidaS ?? null) ? s : null });
          }}
        />
        <Input
          aria-label={`Distancia de N${n}`}
          inputMode="decimal"
          placeholder={unidadDeDistancia(borrador.disciplina)}
          className={cn(ALTO, "font-mono tabular-nums")}
          value={distanciaTxt}
          aria-invalid={leerDistancia(distanciaTxt, borrador.disciplina) === false || undefined}
          onChange={(e) => {
            setDistanciaTxt(e.target.value);
            const m = leerDistancia(e.target.value, borrador.disciplina);
            if (m !== false) pon({ distanciaM: m && m !== (borrador.distanciaPedidaM ?? null) ? m : null });
          }}
        />
      </div>
    </div>
  );
}
