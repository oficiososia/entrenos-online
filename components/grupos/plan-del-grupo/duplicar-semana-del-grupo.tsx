"use client";

/**
 * duplicar-semana-del-grupo.tsx — «Duplicar» en la cabecera de la semana del
 * GRUPO: los huecos de esta semana a las N semanas siguientes del plan, tal
 * cual o con «Progresar» (apagado de salida, como en el plan de un atleta).
 * Antes de escribir enseña, semana a semana, lo que va a pasar
 * (`previsualizarDuplicadoDeHuecosAction`: la misma cuenta que la escritura, y
 * su huella viaja con el clic: si al escribir ya no es la misma, no escribe y
 * se vuelve a calcular). «Sustituir» arranca ENCENDIDO (decisión del
 * entrenador del 31-oct-2026, «sí, sustituir y retocar»: si no, Duplicar no
 * haría nada en una semana llena): una semana que ya tiene huecos de hoy en
 * adelante enseña sus filas como una vacía (la copia que entraría, con lo que
 * sale tachado al lado) y se retoca igual; el interruptor dice cuántos se
 * quitan y cuántos cambios individuales se quedan, y apagado esa semana se
 * queda como está, sin filas. Lo que ya pasó no se toca. Lo hecho se deshace
 * desde el aviso. Con «Progresar», cada semana enseña su tabla
 * (`TablaDePeldanos`, la MISMA del plan de un atleta): cada hueco con escalera
 * y sin fijar lleva un selector con sus peldaños de ese nivel (por defecto, el
 * de la política); lo elegido viaja a la vista previa y a la escritura. Su
 * «Escribir otro» es el MISMO del atleta (`useEscribirOtroPeldano`): escribe
 * en la celda y el nivel de referencia del hueco (`nivel_ref`, el de su
 * escalera), el peldaño nuevo queda elegido para esa semana × hueco (y entra
 * en la huella y en la escritura como cualquier elección) y se ofrece llevarlo
 * a los otros niveles, para que cada atleta lo reciba en el suyo al «Aplicar».
 * Un hueco fijado no se elige: ni selector ni «Escribir otro». La regla vive
 * en `lib/grupos/duplicar-huecos.ts`; esto solo la enseña y la pide.
 *
 * CADA COPIA SE EDITA EN EL SITIO (25-oct-2026): tocar una fila abre su
 * editor (`EditorDeLaCopia`): la propuesta, «Igual» (como la semana de
 * origen), «Quitar» / «Poner», y su texto, duración y distancia. Lo editado
 * viaja a la vista previa y a la escritura (`ediciones`) y entra en la huella.
 * Y sin escribir (29-oct-2026): otro día, duración − / + en el grano de su
 * deporte, series − / + sobre su serie principal, el trozo − / + de un nado
 * por series (31-oct-2026) y su zona (`RetoquesRapidos`,
 * con la regla pura de `lib/grupos/retoque-de-la-copia.ts`): cada toque
 * reescribe su texto con su gramática y viaja por el MISMO camino (una edición
 * «texto», y el día en `EdicionDeLaCopia.dia`); el total de la semana se
 * recalcula con cada toque.
 *
 * Con «Progresar», cada semana dice su VOLUMEN: lo que se escribe frente a su
 * objetivo (las horas del mapa, volumen-de-la-semana.ts) y frente a la de
 * origen; lo que propone para llegar (una sesión «nueva», rodajes que suben o
 * bajan) sale marcado y se edita como lo demás. Las horas del mapa se leen en
 * la primera vista previa y se devuelven en las siguientes (`horasDelMapa`).
 */

import * as React from "react";
import { Copy, Loader2, Minus, Plus, TrendingUp } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { distanciaEnTexto, leerDistancia, leerDuracion, relojLargo, unidadDeDistancia } from "@/lib/workouts/medida-escrita";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { dayInitial, formatShortDate, parseDate, shiftIso, todayIso } from "@/lib/periodization/utils";
import { controlesDeLaCopia, type Retoque } from "@/lib/grupos/retoque-de-la-copia";
import { MAX_SEMANAS_DUPLICAR } from "@/lib/periodization/duplicate-week";
import type { DestinoDelDuplicado, EdicionDeLaCopia } from "@/lib/grupos/duplicar-huecos";
import type { PrevisualizacionDeHuecos } from "@/lib/grupos/duplicar-huecos-escritura";
import type { EscalerasParaElegir, LineaDeProyeccion } from "@/lib/periodization/proyectar-semana";
import {
  TablaDePeldanos,
  useEleccionesDePeldano,
  type CasillaAEscribir,
} from "@/components/periodization/tabla-de-peldanos";
import { useEscribirOtroPeldano } from "@/components/periodization/escribir-otro-peldano";
import {
  deshacerDuplicadoDeHuecosAction,
  duplicarHuecosAction,
  previsualizarDuplicadoDeHuecosAction,
} from "@/app/(app)/athletes/grupos/plan-del-grupo-actions";

export function DuplicarSemanaDelGrupo({
  grupoId,
  planId,
  semana,
  huecos,
}: {
  grupoId: string;
  planId: string;
  semana: { id: string; numero: number; weekStart: string };
  /** Huecos de la semana (sin ninguno no hay qué duplicar). */
  huecos: number;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = React.useState(false);
  const [cuantas, setCuantas] = React.useState(1);
  /** Encendido de salida: en una semana llena, Duplicar sustituye (y sin semanas llenas no cambia nada). */
  const [sustituir, setSustituir] = React.useState(true);
  const [progresar, setProgresar] = React.useState(false);
  /**
   * Sube cuando algo cambió fuera (la escritura se negó, o la biblioteca
   * cambió con «Escribir otro»): se vuelve a calcular sin perder la tabla.
   */
  const [recarga, setRecarga] = React.useState(0);
  const [pendiente, startTransition] = React.useTransition();
  // La temporada es continua (23-oct-2026): las semanas destino que aún no
  // existen se crean solas (`asegurarSemanas`, en la lectura del duplicado).
  const tope = MAX_SEMANAS_DUPLICAR;
  /** Qué se está enseñando, sin lo elegido en la tabla. */
  const claveBase = `${cuantas}|${sustituir ? "s" : "-"}|${progresar ? "p" : "-"}`;

  const [previa, setPrevia] = React.useState<{
    clave: string;
    base: string;
    plan: PrevisualizacionDeHuecos | null;
    error: string | null;
  } | null>(null);
  // Al elegir un peldaño se sigue viendo la tabla anterior mientras llega la nueva.
  const mostrado = previa?.base === claveBase ? previa : null;

  /** Las semanas con tabla (a las que entra algo): lo elegido en otras no cuenta. */
  const conTabla =
    mostrado?.plan?.destinos
      .filter((d) => d.nuevos.length > 0)
      .map((d) => d.microcycleId)
      .join(",") ?? "";
  const destinos = React.useMemo(() => (conTabla ? conTabla.split(",") : []), [conTabla]);
  const { vigentes: elecciones, firma, elegir, limpiar } = useEleccionesDePeldano(destinos, progresar);
  /** Lo editado en la vista previa, por «semana|origen». */
  const [porCopia, setPorCopia] = React.useState<Record<string, EdicionDeLaCopia>>({});
  /** Las horas del mapa de la primera vista previa con «Progresar» (undefined = aún no). */
  const horasDelMapa = React.useRef<PrevisualizacionDeHuecos["horasDelMapa"]>(undefined);
  const frecuencia = React.useRef<PrevisualizacionDeHuecos["frecuenciaDelGrupo"]>(undefined);
  const repertorio = React.useRef<PrevisualizacionDeHuecos["repertorio"]>(undefined);
  const [editando, setEditando] = React.useState<{ semana: string; origen: string } | null>(null);
  const ediciones = React.useMemo(
    () =>
      Object.values(porCopia)
        .filter((e) => destinos.includes(e.semana))
        .sort((a, b) => a.semana.localeCompare(b.semana) || a.origen.localeCompare(b.origen)),
    [porCopia, destinos],
  );
  const firmaEdiciones = JSON.stringify(ediciones);
  const editar = React.useCallback((semana: string, origen: string, e: Omit<EdicionDeLaCopia, "semana" | "origen"> | null) => {
    setPorCopia((prev) => {
      const k = `${semana}|${origen}`;
      const { [k]: _fuera, ...resto } = prev;
      return e ? { ...resto, [k]: { semana, origen, ...e } } : resto;
    });
  }, []);
  /** «Escribir otro»: el peldaño nuevo queda elegido y se ofrece a los otros niveles. */
  const escribirOtro = useEscribirOtroPeldano({ elegir, alCambiar: () => setRecarga((n) => n + 1) });
  /** Y con lo elegido (y la biblioteca releída): lo que se va a escribir. */
  const clave = `${claveBase}|${firma}|${firmaEdiciones}|${recarga}`;

  React.useEffect(() => {
    if (!abierto || tope < 1) return;
    let vivo = true;
    const base = claveBase;
    previsualizarDuplicadoDeHuecosAction({
      planId,
      origenId: semana.id,
      cuantas,
      sustituir,
      progresar,
      ...(elecciones.length > 0 ? { elecciones } : {}),
      ...(ediciones.length > 0 ? { ediciones } : {}),
      ...(progresar && horasDelMapa.current !== undefined ? { horasDelMapa: horasDelMapa.current } : {}),
      ...(progresar && frecuencia.current !== undefined ? { frecuenciaDelGrupo: frecuencia.current } : {}),
      ...(progresar && repertorio.current !== undefined ? { repertorio: repertorio.current } : {}),
    })
      .then((r) => {
        if (r.ok && r.data.repertorio !== undefined) repertorio.current = r.data.repertorio;
        if (r.ok && r.data.horasDelMapa !== undefined) horasDelMapa.current = r.data.horasDelMapa;
        if (r.ok && r.data.frecuenciaDelGrupo !== undefined) frecuencia.current = r.data.frecuenciaDelGrupo;
        if (vivo) setPrevia({ clave, base, plan: r.ok ? r.data : null, error: r.ok ? null : r.error });
      })
      .catch(() => {
        if (vivo) setPrevia({ clave, base, plan: null, error: "No he podido calcular lo que va a pasar." });
      });
    return () => {
      vivo = false;
    };
  }, [abierto, tope, planId, semana.id, cuantas, sustituir, progresar, clave, claveBase, elecciones, ediciones]);

  const vigente = previa?.clave === clave ? previa : null;
  const plan = mostrado?.plan ?? null;
  // Las semanas llenas, de la última vista previa (también mientras llega la nueva:
  // el interruptor no desaparece al tocarlo).
  const ultima = previa?.plan ?? null;
  const ocupadas = ultima?.destinos.filter((d) => d.estado === "ocupada" || d.estado === "sustituir") ?? [];
  /** Lo que «Sustituir» quitaría de verdad (de hoy en adelante, sin cambios individuales). */
  const quitables = ocupadas.reduce((n, d) => n + d.quitables, 0);
  const cambiosIndividuales = ultima?.destinos.reduce((n, d) => n + d.cambiosIndividuales, 0) ?? 0;
  /** El botón final: cuánto sustituye (y si además llena semanas vacías, que también duplica). */
  const sustituye = plan?.destinos.filter((d) => d.aQuitar.length > 0) ?? [];
  const textoDelBoton =
    plan && plan.quita > 0
      ? plan.destinos.some((d) => d.nuevos.length > 0 && d.aQuitar.length === 0)
        ? `Duplicar y sustituir ${plan.quita}`
        : textoDeSustituir(plan.quita, sustituye.length)
      : "Duplicar";

  function duplicar() {
    const aEscribir = vigente?.plan;
    if (!aEscribir || aEscribir.crea === 0 || pendiente) return;
    // Solo lo elegido que la tabla enseña tal cual: lo que se ve es lo que se escribe.
    const ensenadas = elecciones.filter((e) =>
      (aEscribir.lineas[e.semana] ?? []).some(
        (l) => l.sourceId === e.origen && l.escalera != null && l.workoutId === e.workoutId,
      ),
    );
    startTransition(async () => {
      const r = await duplicarHuecosAction(grupoId, {
        planId,
        origenId: semana.id,
        cuantas,
        sustituir,
        progresar,
        huella: aEscribir.huella,
        ...(ensenadas.length > 0 ? { elecciones: ensenadas } : {}),
        ...(ediciones.length > 0 ? { ediciones } : {}),
        ...(progresar && horasDelMapa.current !== undefined ? { horasDelMapa: horasDelMapa.current } : {}),
        ...(progresar && frecuencia.current !== undefined ? { frecuenciaDelGrupo: frecuencia.current } : {}),
        ...(progresar && repertorio.current !== undefined ? { repertorio: repertorio.current } : {}),
      });
      if (!r.ok) {
        toast.error(r.error);
        setRecarga((n) => n + 1);
        router.refresh();
        return;
      }
      const { creados, quitados, plan: hecho } = r.data;
      const semanas = hecho.destinos.filter((d) => d.nuevos.length > 0).length;
      toast.success(`${creados.length} hueco${creados.length === 1 ? "" : "s"} en ${semanas} semana${semanas === 1 ? "" : "s"}`, {
        description: quitados.length > 0 ? `${quitados.length} sustituido${quitados.length === 1 ? "" : "s"} · pendiente de aplicar` : "Pendiente de aplicar",
        duration: 15_000,
        action: {
          label: "Deshacer",
          onClick: () =>
            void deshacerDuplicadoDeHuecosAction(grupoId, { planId, creados, quitados }).then((d) => {
              if (!d.ok) toast.error(d.error);
              router.refresh();
            }),
        },
      });
      setAbierto(false);
      setSustituir(true);
      setProgresar(false);
      setCuantas(1);
      limpiar();
      setPorCopia({});
      setEditando(null);
      escribirOtro.limpiar();
      router.refresh();
    });
  }

  if (tope < 1) return null;

  return (
    <Dialog open={abierto} onOpenChange={(o) => (!pendiente ? setAbierto(o) : undefined)}>
      <DialogTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            className="h-6 w-fit gap-1 px-1.5 text-xs pointer-coarse:min-h-11"
            disabled={huecos === 0}
            aria-label="Duplicar semana"
            data-ayuda="semana-duplicar"
          >
            <Copy className="size-3" aria-hidden="true" />
            Duplicar
          </Button>
        }
      />
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Duplicar semana</DialogTitle>
          <DialogDescription>
            Sem {semana.numero} · {huecos} hueco{huecos === 1 ? "" : "s"} · {formatShortDate(semana.weekStart)}
          </DialogDescription>
        </DialogHeader>

        <div className="flex max-h-[70dvh] flex-col gap-3 overflow-y-auto">
          <div role="group" aria-label="Semanas siguientes" data-ayuda="duplicar-cuantas" className="flex flex-wrap gap-1.5">
            {Array.from({ length: tope }, (_, i) => i + 1).map((n) => (
              <Button
                key={n}
                size="sm"
                variant={cuantas === n ? "default" : "outline"}
                className="min-w-9 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                onClick={() => setCuantas(n)}
                aria-pressed={cuantas === n}
                disabled={pendiente}
              >
                {n}
              </Button>
            ))}
          </div>

          <label
            data-ayuda="duplicar-progresar"
            className="flex items-center justify-between gap-3 rounded-md border border-border/60 px-2.5 py-2 text-xs pointer-coarse:min-h-11"
          >
            <span className="flex items-center gap-1 font-medium text-foreground">
              <TrendingUp className="size-3 text-muted-foreground" aria-hidden="true" />
              Progresar los entrenos
            </span>
            <Switch checked={progresar} onCheckedChange={setProgresar} size="sm" disabled={pendiente} aria-label="Progresar los entrenos" />
          </label>

          {ocupadas.length > 0 ? (
            <label className="flex items-center justify-between gap-3 rounded-md border border-destructive/30 px-2.5 py-2 text-xs pointer-coarse:min-h-11">
              <span className="flex flex-wrap items-baseline gap-x-2 font-medium text-foreground">
                <span>{textoDeSustituir(quitables, ocupadas.length)}</span>
                {cambiosIndividuales > 0 ? (
                  <span data-cambios-individuales={cambiosIndividuales} className="font-normal text-violet-700 dark:text-violet-300">
                    {cambiosIndividuales} cambio{cambiosIndividuales === 1 ? "" : "s"} individual{cambiosIndividuales === 1 ? "" : "es"}
                  </span>
                ) : null}
              </span>
              <Switch checked={sustituir} onCheckedChange={setSustituir} size="sm" disabled={pendiente} aria-label="Sustituir lo que ya hay" />
            </label>
          ) : null}

          {mostrado == null ? (
            <div className="flex items-center justify-center py-4">
              <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden="true" />
            </div>
          ) : mostrado.error ? (
            <p role="alert" className="text-xs text-destructive">
              {mostrado.error}
            </p>
          ) : plan ? (
            <ul className="flex flex-col gap-1" aria-label="Vista previa" data-ayuda="duplicar-vista">
              {plan.destinos.map((d) => (
                <FilaDeDestino
                  key={d.microcycleId}
                  d={d}
                  lineas={plan.lineas[d.microcycleId] ?? []}
                  escaleras={plan.escaleras}
                  deshabilitado={pendiente}
                  onElegir={elegir}
                  onEscribirOtro={escribirOtro.onEscribirOtro}
                  editando={editando?.semana === d.microcycleId ? editando.origen : null}
                  onEditar={(origen) =>
                    setEditando((x) => (x?.semana === d.microcycleId && x.origen === origen ? null : { semana: d.microcycleId, origen }))
                  }
                  edicionDe={(origen) => porCopia[`${d.microcycleId}|${origen}`] ?? null}
                  onCambiarEdicion={(origen, e) => editar(d.microcycleId, origen, e)}
                  onCerrarEditor={() => setEditando(null)}
                />
              ))}
            </ul>
          ) : null}

          {escribirOtro.diezNiveles}
        </div>

        <DialogFooter>
          <Button variant="outline" className="pointer-coarse:min-h-11" onClick={() => setAbierto(false)} disabled={pendiente}>
            Cancelar
          </Button>
          <Button
            className="pointer-coarse:min-h-11"
            onClick={duplicar}
            data-ayuda="duplicar-confirmar"
            disabled={pendiente || !vigente?.plan || vigente.plan.crea === 0}
          >
            {pendiente || vigente == null ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Copy aria-hidden="true" />}
            {textoDelBoton}
          </Button>
        </DialogFooter>

        {escribirOtro.panel}
      </DialogContent>
    </Dialog>
  );
}

/** «Sustituir 14 huecos en 1 semana»: el interruptor y el botón final dicen lo mismo. */
function textoDeSustituir(huecos: number, semanas: number): string {
  return `Sustituir ${huecos} hueco${huecos === 1 ? "" : "s"} en ${semanas} semana${semanas === 1 ? "" : "s"}`;
}

/** Lo que cuenta el volumen de la semana (`escritaS`, duplicar-huecos.ts): la fuerza no. */
const DEPORTES_DEL_VOLUMEN: ReadonlySet<string> = new Set(["natacion", "ciclismo", "carrera"]);

const ESTADO: Record<DestinoDelDuplicado["estado"], string> = {
  copiar: "",
  ocupada: "ya tiene",
  sustituir: "sustituye",
  pasada: "pasada",
};

function FilaDeDestino({
  d,
  lineas,
  escaleras,
  deshabilitado,
  onElegir,
  onEscribirOtro,
  editando,
  onEditar,
  edicionDe,
  onCambiarEdicion,
  onCerrarEditor,
}: {
  d: DestinoDelDuplicado;
  /** Con «Progresar»: su tabla (vacía sin ella). */
  lineas: readonly LineaDeProyeccion[];
  escaleras: EscalerasParaElegir;
  deshabilitado: boolean;
  onElegir: (semana: string, origen: string, workoutId: number) => void;
  onEscribirOtro: (casilla: CasillaAEscribir) => void;
  editando: string | null;
  onEditar: (origen: string) => void;
  edicionDe: (origen: string) => EdicionDeLaCopia | null;
  onCambiarEdicion: (origen: string, e: Omit<EdicionDeLaCopia, "semana" | "origen"> | null) => void;
  onCerrarEditor: () => void;
}) {
  const enEdicion = editando ? lineas.find((l) => l.sourceId === editando) : undefined;
  // El total EN VIVO: lo editado que la vista previa aún no enseña (la nueva
  // tarda unos segundos en volver) se suma ya; cuando vuelve, la diferencia es 0.
  const ajusteS = lineas.reduce((n, l) => {
    const e = edicionDe(l.sourceId);
    if (!e || !DEPORTES_DEL_VOLUMEN.has(l.disciplina ?? "")) return n;
    const lleva = l.duracionS ?? 0;
    if (e.accion === "quitar") return l.fuera ? n : n - lleva;
    if (e.accion === "poner" && l.fuera) return n + lleva;
    if (e.duracionS !== undefined && !l.fuera) return n + (e.duracionS ?? 0) - lleva;
    return n;
  }, 0);
  return (
    <li
      data-destino={d.estado}
      className={cn(
        "flex flex-col gap-1 rounded-md border px-2 py-1.5 text-xs",
        d.estado === "copiar" || d.estado === "sustituir" ? "border-border" : "border-dashed border-border text-muted-foreground",
        d.estado === "sustituir" && "border-destructive/40",
      )}
    >
      <div className="flex items-center gap-2">
        <span className="font-mono tabular-nums">{formatShortDate(d.weekStart)}</span>
        {d.estado === "copiar" || (d.estado === "sustituir" && d.quitables === 0) ? null : (
          <span>
            {ESTADO[d.estado]}
            {d.estado === "ocupada" || d.estado === "sustituir" ? ` ${d.quitables}` : ""}
          </span>
        )}
        {d.cambiosIndividuales > 0 && d.estado !== "pasada" ? (
          <span className="text-violet-700 dark:text-violet-300">
            {d.cambiosIndividuales} cambio{d.cambiosIndividuales === 1 ? "" : "s"} individual{d.cambiosIndividuales === 1 ? "" : "es"}
          </span>
        ) : null}
        {d.descarga && d.estado !== "pasada" ? <span className="rounded border border-border px-1 text-muted-foreground">descarga</span> : null}
        {d.volumen ? <VolumenDeLaFila v={{ ...d.volumen, escritaS: d.volumen.escritaS + ajusteS }} /> : null}
        <span className="ml-auto flex items-center gap-2 font-mono tabular-nums text-foreground">
          {d.progresados > 0 ? (
            <span className="flex items-center gap-0.5" aria-label={`${d.progresados} cambian de peldaño`}>
              <TrendingUp className="size-3" aria-hidden="true" />
              {d.progresados}
            </span>
          ) : null}
          {d.nuevos.length > 0 ? <span>+{d.nuevos.length}</span> : null}
        </span>
      </div>
      {lineas.length > 0 ? (
        <TablaDePeldanos
          semana={d.microcycleId}
          lineas={lineas}
          escaleras={escaleras}
          deshabilitado={deshabilitado}
          onElegir={onElegir}
          onEscribirOtro={onEscribirOtro}
          onEditar={onEditar}
          editando={editando}
          editor={
            enEdicion ? (
              <EditorDeLaCopia
                key={enEdicion.sourceId}
                linea={enEdicion}
                weekStart={d.weekStart}
                edicion={edicionDe(enEdicion.sourceId)}
                deshabilitado={deshabilitado}
                onCambiar={(e) => onCambiarEdicion(enEdicion.sourceId, e)}
                onCerrar={onCerrarEditor}
              />
            ) : null
          }
        />
      ) : null}
    </li>
  );
}

/**
 * El editor de UNA copia, en el sitio: la propuesta, «Igual» (como la semana
 * de origen), «Quitar» / «Poner», y su texto, duración y distancia (se aplican
 * con «Hecho» o al salir del campo: la vista previa se recalcula con cada
 * cambio, no con cada tecla).
 */
function EditorDeLaCopia({
  linea,
  weekStart,
  edicion,
  deshabilitado,
  onCambiar,
  onCerrar,
}: {
  linea: LineaDeProyeccion;
  /** El lunes de su semana destino (para su fila de días). */
  weekStart: string;
  edicion: EdicionDeLaCopia | null;
  deshabilitado: boolean;
  onCambiar: (e: Omit<EdicionDeLaCopia, "semana" | "origen"> | null) => void;
  onCerrar: () => void;
}) {
  const disciplina = linea.disciplina ?? "carrera";
  const [texto, setTexto] = React.useState(() => linea.texto ?? linea.titulo ?? "");
  const [duracionTxt, setDuracionTxt] = React.useState(() => relojLargo(linea.duracionS));
  const [distanciaTxt, setDistanciaTxt] = React.useState(() => distanciaEnTexto(linea.distanciaM, disciplina));
  const accion = edicion?.accion ?? null;
  const fuera = linea.fuera === true;

  /** Lo escrito, como edición «texto» (solo lo que cambió). */
  function aplicarLoEscrito() {
    const t = texto.trim();
    const s = leerDuracion(duracionTxt);
    const m = leerDistancia(distanciaTxt, disciplina);
    if (s === false || m === false) return;
    const cambiaTexto = t !== "" && t !== (linea.texto ?? linea.titulo ?? "").trim();
    const cambiaDur = (s ?? null) !== (linea.duracionS ?? null);
    const cambiaDist = (m ?? null) !== (linea.distanciaM ?? null);
    if (!cambiaTexto && !cambiaDur && !cambiaDist) return;
    onCambiar({
      accion: "texto",
      ...(cambiaTexto ? { titulo: t } : edicion?.titulo ? { titulo: edicion.titulo } : {}),
      ...(cambiaDur ? { duracionS: s ?? null } : edicion?.duracionS !== undefined ? { duracionS: edicion.duracionS } : {}),
      ...(cambiaDist ? { distanciaM: m ?? null } : edicion?.distanciaM !== undefined ? { distanciaM: edicion.distanciaM } : {}),
      ...(edicion?.dia !== undefined ? { dia: edicion.dia } : {}),
    });
  }

  /** Un retoque rápido: su texto (y su duración y distancia) pasan a ser lo editado. */
  function retocar(r: Retoque) {
    setTexto(r.titulo);
    setDuracionTxt(relojLargo(r.duracionS));
    setDistanciaTxt(distanciaEnTexto(r.distanciaM, disciplina));
    onCambiar({
      accion: "texto",
      titulo: r.titulo,
      duracionS: r.duracionS,
      distanciaM: r.distanciaM,
      ...(edicion?.dia !== undefined ? { dia: edicion.dia } : {}),
    });
  }

  /** Otro día: con lo que ya llevara editado (o la propuesta, «poner»). */
  function moverA(dia: number) {
    onCambiar(edicion && edicion.accion !== "quitar" ? { ...edicion, dia } : { accion: "poner", dia });
  }

  const BOTON = "min-h-11 px-3";
  return (
    <div data-testid="editor-de-la-copia" data-ayuda="duplicar-editor" className="flex flex-col gap-2 rounded-md border border-primary/40 bg-muted/30 p-2">
      <div role="group" aria-label="Qué hago con esta" className="flex flex-wrap items-center gap-1.5">
        <Button
          type="button"
          size="sm"
          variant={accion == null ? "default" : "outline"}
          aria-pressed={accion == null}
          className={BOTON}
          disabled={deshabilitado}
          onClick={() => onCambiar(null)}
        >
          {linea.nueva ? "Nueva" : "Propuesta"}
        </Button>
        {linea.nueva ? null : (
          <Button
            type="button"
            size="sm"
            variant={accion === "igual" ? "default" : "outline"}
            aria-pressed={accion === "igual"}
            className={BOTON}
            disabled={deshabilitado}
            onClick={() => onCambiar({ accion: "igual", ...(edicion?.dia !== undefined ? { dia: edicion.dia } : {}) })}
          >
            Igual
          </Button>
        )}
        {fuera ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className={BOTON}
            disabled={deshabilitado}
            onClick={() => onCambiar(accion === "quitar" ? null : { accion: "poner" })}
          >
            Poner
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            variant={accion === "quitar" ? "destructive" : "outline"}
            aria-pressed={accion === "quitar"}
            className={BOTON}
            disabled={deshabilitado}
            onClick={() => onCambiar({ accion: "quitar" })}
          >
            Quitar
          </Button>
        )}
        <Button type="button" size="sm" variant="secondary" className={cn(BOTON, "ml-auto")} onClick={() => (aplicarLoEscrito(), onCerrar())}>
          Hecho
        </Button>
      </div>
      {fuera || accion === "quitar" ? null : (
        <RetoquesRapidos
          disciplina={disciplina}
          texto={texto}
          duracionTxt={duracionTxt}
          distanciaTxt={distanciaTxt}
          fecha={linea.fecha}
          weekStart={weekStart}
          deshabilitado={deshabilitado}
          onRetocar={retocar}
          onMover={moverA}
        />
      )}
      {!fuera && linea.alternativas && linea.alternativas.length > 0 ? (
        <div role="radiogroup" aria-label="Alternativas" data-testid="alternativas-de-la-copia" className="flex flex-col gap-1">
          {linea.alternativas.map((a, i) => {
            const puesta = (linea.texto ?? linea.titulo ?? "").trim() === a.titulo.trim();
            return (
              <button
                key={a.clave}
                type="button"
                role="radio"
                aria-checked={puesta}
                disabled={deshabilitado}
                onClick={() => {
                  // La primera es la propuesta: elegirla es quitar la edición.
                  if (i === 0) onCambiar(null);
                  else onCambiar({ accion: "texto", titulo: a.titulo, duracionS: a.duracionS, distanciaM: a.distanciaM });
                  setTexto(a.titulo);
                  setDuracionTxt(relojLargo(a.duracionS));
                  setDistanciaTxt(distanciaEnTexto(a.distanciaM, disciplina));
                }}
                className={cn(
                  "flex min-h-11 w-full items-center gap-2 rounded-md border px-2 py-1 text-left",
                  puesta ? "border-primary bg-primary/10" : "border-border hover:bg-muted",
                )}
              >
                <span className="w-16 shrink-0 text-[11px] text-muted-foreground">{a.origen === "progresada" ? "progresada" : a.origen === "corpus" ? "TP" : "biblioteca"}</span>
                <span className="min-w-0 flex-1 break-words font-mono text-xs">{a.titulo.replace(/^[^\n]*\n/, "")}</span>
                <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
                  {a.distanciaM && disciplina === "natacion" ? `${a.distanciaM} m` : a.duracionS ? relojLargo(a.duracionS) : ""}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
      {fuera ? null : (
        <>
          <Textarea
            aria-label="Texto"
            maxLength={200}
            className="min-h-16 font-mono text-xs"
            value={texto}
            disabled={deshabilitado}
            onChange={(e) => setTexto(e.target.value)}
            onBlur={aplicarLoEscrito}
          />
          <div className="grid grid-cols-2 gap-2 sm:max-w-sm">
            <Input
              aria-label="Duración"
              inputMode="numeric"
              placeholder="h:mm:ss"
              className="h-11 font-mono tabular-nums"
              value={duracionTxt}
              disabled={deshabilitado}
              aria-invalid={leerDuracion(duracionTxt) === false || undefined}
              onChange={(e) => setDuracionTxt(e.target.value)}
              onBlur={aplicarLoEscrito}
            />
            <Input
              aria-label={`Distancia (${unidadDeDistancia(disciplina)})`}
              inputMode="decimal"
              placeholder={unidadDeDistancia(disciplina)}
              className="h-11 font-mono tabular-nums"
              value={distanciaTxt}
              disabled={deshabilitado}
              aria-invalid={leerDistancia(distanciaTxt, disciplina) === false || undefined}
              onChange={(e) => setDistanciaTxt(e.target.value)}
              onBlur={aplicarLoEscrito}
            />
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Los retoques de una copia sin escribir: su día, y − / + de duración, de
 * series y del trozo (un nado por series) y su zona (solo los que el lector mide: `controlesDeLaCopia`). Cada
 * toque reescribe su texto; lo que no se puede no sale, o sale apagado.
 */
function RetoquesRapidos({
  disciplina,
  texto,
  duracionTxt,
  distanciaTxt,
  fecha,
  weekStart,
  deshabilitado,
  onRetocar,
  onMover,
}: {
  disciplina: string;
  texto: string;
  duracionTxt: string;
  distanciaTxt: string;
  /** Su fecha en la semana destino. */
  fecha: string;
  weekStart: string;
  deshabilitado: boolean;
  onRetocar: (r: Retoque) => void;
  onMover: (dia: number) => void;
}) {
  const leidaS = leerDuracion(duracionTxt);
  const leidaM = leerDistancia(distanciaTxt, disciplina);
  const duracionS = leidaS === false ? null : leidaS;
  const distanciaM = leidaM === false ? null : leidaM;
  const c = React.useMemo(
    () => controlesDeLaCopia({ texto, disciplina, duracionS, distanciaM }),
    [texto, disciplina, duracionS, distanciaM],
  );
  const hoy = todayIso();
  const dias = [1, 2, 3, 4, 5, 6, 7].map((dia) => ({ dia, fecha: shiftIso(weekStart, dia - 1) }));
  // Un nado que se mide en metros enseña sus metros; lo demás, su tiempo.
  const enMetros = disciplina === "natacion" && distanciaM != null && distanciaM > 0;
  const MASMENOS = "size-11 shrink-0";
  return (
    <div data-testid="retoques-rapidos" className="flex flex-col gap-2">
      <div role="radiogroup" aria-label="Día" className="flex flex-wrap gap-1">
        {dias.map(({ dia, fecha: f }) => (
          <Button
            key={dia}
            type="button"
            role="radio"
            size="sm"
            variant={f === fecha ? "default" : "outline"}
            aria-checked={f === fecha}
            aria-label={formatShortDate(f)}
            className="min-h-11 min-w-11 px-2"
            disabled={deshabilitado || f < hoy}
            onClick={() => (f === fecha ? undefined : onMover(dia))}
          >
            {dayInitial(parseDate(f))}
          </Button>
        ))}
      </div>
      {c.duracion || c.series || c.trozo ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {c.duracion ? (
            <div role="group" aria-label="Duración" className="flex items-center gap-1">
              <Button
                type="button"
                size="icon"
                variant="outline"
                className={MASMENOS}
                aria-label="Menos duración"
                disabled={deshabilitado || !c.duracion.menos}
                onClick={() => c.duracion?.menos && onRetocar(c.duracion.menos)}
              >
                <Minus aria-hidden="true" />
              </Button>
              <span data-testid="retoque-duracion" className="min-w-16 text-center font-mono text-sm text-foreground">
                {enMetros ? `${distanciaM} m` : duracionS ? relojLargo(duracionS) : "—"}
              </span>
              <Button
                type="button"
                size="icon"
                variant="outline"
                className={MASMENOS}
                aria-label="Más duración"
                disabled={deshabilitado || !c.duracion.mas}
                onClick={() => c.duracion?.mas && onRetocar(c.duracion.mas)}
              >
                <Plus aria-hidden="true" />
              </Button>
            </div>
          ) : null}
          {c.series ? (
            <div role="group" aria-label="Series" className="flex items-center gap-1">
              <Button
                type="button"
                size="icon"
                variant="outline"
                className={MASMENOS}
                aria-label="Una serie menos"
                disabled={deshabilitado || !c.series.menos}
                onClick={() => c.series?.menos && onRetocar(c.series.menos)}
              >
                <Minus aria-hidden="true" />
              </Button>
              <span data-testid="retoque-series" className="min-w-10 text-center font-mono text-sm text-foreground">
                {c.series.valor}x
              </span>
              <Button
                type="button"
                size="icon"
                variant="outline"
                className={MASMENOS}
                aria-label="Una serie más"
                disabled={deshabilitado || !c.series.mas}
                onClick={() => c.series?.mas && onRetocar(c.series.mas)}
              >
                <Plus aria-hidden="true" />
              </Button>
            </div>
          ) : null}
          {c.trozo ? (
            <div role="group" aria-label="Trozo" className="flex items-center gap-1">
              <Button
                type="button"
                size="icon"
                variant="outline"
                className={MASMENOS}
                aria-label="Trozo más corto"
                disabled={deshabilitado || !c.trozo.menos}
                onClick={() => c.trozo?.menos && onRetocar(c.trozo.menos)}
              >
                <Minus aria-hidden="true" />
              </Button>
              <span data-testid="retoque-trozo" className="min-w-16 text-center font-mono text-sm text-foreground">
                {c.trozo.valor} m
              </span>
              <Button
                type="button"
                size="icon"
                variant="outline"
                className={MASMENOS}
                aria-label="Trozo más largo"
                disabled={deshabilitado || !c.trozo.mas}
                onClick={() => c.trozo?.mas && onRetocar(c.trozo.mas)}
              >
                <Plus aria-hidden="true" />
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      {c.zona ? (
        <div role="radiogroup" aria-label="Zona" className="flex flex-wrap gap-1">
          {c.zona.opciones.map((o) => {
            const puesta = o.zona === c.zona!.actual;
            return (
              <Button
                key={o.zona}
                type="button"
                role="radio"
                size="sm"
                variant={puesta ? "default" : "outline"}
                aria-checked={puesta}
                className="min-h-11 min-w-11 px-2 font-mono"
                disabled={deshabilitado}
                onClick={() => (puesta ? undefined : onRetocar(o.retoque))}
              >
                {o.zona}
              </Button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/** «15h06» (redondeado al minuto). */
function horas(s: number): string {
  const m = Math.round(s / 60);
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`;
}

/** El volumen de una semana: lo que se escribe, su objetivo y lo que cambia frente a la de origen. */
function VolumenDeLaFila({ v }: { v: NonNullable<DestinoDelDuplicado["volumen"]> }) {
  const pct = v.origenS > 0 ? Math.round(((v.escritaS - v.origenS) / v.origenS) * 100) : 0;
  const lejos = v.objetivoS > 0 && Math.abs(v.escritaS - v.objetivoS) > v.objetivoS * 0.03;
  return (
    <span data-testid="volumen-de-la-semana" className="flex items-baseline gap-1.5 font-mono tabular-nums">
      <span className={cn("text-foreground", lejos && "text-amber-700 dark:text-amber-300")}>{horas(v.escritaS)}</span>
      <span className="text-muted-foreground">/ {horas(v.objetivoS)}</span>
      <span className="text-muted-foreground">{pct >= 0 ? `+${pct}` : pct} %</span>
    </span>
  );
}
