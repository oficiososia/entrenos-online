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
 *
 * SE LEE COMO ENTRENOS (2-nov-2026): cada copia es una tarjeta con su deporte,
 * su medida y su estructura por bloques, y lo que cambia frente a su hueco de
 * origen (`huecosDeOrigen`) en marcas cortas («40′→45′», «4×→5×»); el editor
 * enseña el entreno EN VIVO mientras los ± lo retocan, y el texto crudo queda
 * detrás de «Texto». Mientras llega otra vista previa (al tocar un
 * interruptor), la anterior sigue a la vista, atenuada, con el mismo tamaño, y
 * el diálogo va anclado arriba: nada se mueve bajo el dedo.
 */

import * as React from "react";
import { ChevronDown, Copy, Loader2, Minus, Plus, TrendingUp } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { TarjetaDeEntreno } from "@/components/workouts/tarjeta-de-entreno";
import { medidaCorta } from "@/lib/workouts/medida-corta";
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
import { bloquesDelNado, type BloqueARetocar } from "@/lib/grupos/retoque-por-bloque";
import { piezaQueCambiaDeZona } from "@/lib/grupos/pieza-de-la-zona";
import { MAX_SEMANAS_DUPLICAR } from "@/lib/periodization/duplicate-week";
import type { DestinoDelDuplicado, EdicionDeLaCopia } from "@/lib/grupos/duplicar-huecos";
import type { PrevisualizacionDeHuecos } from "@/lib/grupos/duplicar-huecos-escritura";
import type { HuecoDelGrupo } from "@/lib/grupos/hueco";
import type { EscalerasParaElegir, LineaDeProyeccion } from "@/lib/periodization/proyectar-semana";
import {
  TablaDePeldanos,
  useEleccionesDePeldano,
  type CasillaAEscribir,
  type OrigenDeLaLinea,
} from "@/components/periodization/tabla-de-peldanos";
import { useEscribirOtroPeldano } from "@/components/periodization/escribir-otro-peldano";
import {
  descartarRevisionConIAAction,
  deshacerDuplicadoDeHuecosAction,
  duplicarHuecosAction,
  previsualizarDuplicadoDeHuecosAction,
  revisarDuplicadoConIAAction,
} from "@/app/(app)/athletes/grupos/plan-del-grupo-actions";
import { MotivoDelDescarte } from "@/components/ia/motivo-del-descarte";
import { MarcaDeIA } from "@/components/workouts/marca-de-ia";
import { esDeIA, sinLasDeIA } from "@/lib/ai/progresion-semana-ediciones";
import { PorqueAlTocar } from "@/components/domain/porque-al-tocar";

const SIN_HUECOS: ReadonlyArray<never> = [];

/** Lo editado que viaja: el de las semanas con tabla, en orden estable (la huella depende del orden). */
function edicionesDe(porCopia: Readonly<Record<string, EdicionDeLaCopia>>, destinos: readonly string[]): EdicionDeLaCopia[] {
  return Object.values(porCopia)
    .filter((e) => destinos.includes(e.semana))
    .sort((a, b) => a.semana.localeCompare(b.semana) || a.origen.localeCompare(b.origen));
}

/** Lo editado, por «semana|origen». */
const porSuCasilla = (ediciones: readonly EdicionDeLaCopia[]): Record<string, EdicionDeLaCopia> =>
  Object.fromEntries(ediciones.map((e) => [`${e.semana}|${e.origen}`, e]));

export function DuplicarSemanaDelGrupo({
  grupoId,
  planId,
  semana,
  huecos,
  huecosDeOrigen = SIN_HUECOS,
}: {
  grupoId: string;
  planId: string;
  semana: { id: string; numero: number; weekStart: string };
  /** Huecos de la semana (sin ninguno no hay qué duplicar). */
  huecos: number;
  /** Los huecos de esta semana: cada copia dice lo que cambia frente al suyo. */
  huecosDeOrigen?: ReadonlyArray<Pick<HuecoDelGrupo, "id" | "workoutId" | "titulo" | "duracionPedidaS" | "distanciaPedidaM">>;
}) {
  const router = useRouter();
  const origenPorId = React.useMemo(
    () =>
      new Map<string, OrigenDeLaLinea>(
        huecosDeOrigen.map((h) => [
          h.id,
          { workoutId: h.workoutId, texto: h.titulo, duracionS: h.duracionPedidaS ?? null, distanciaM: h.distanciaPedidaM ?? null },
        ]),
      ),
    [huecosDeOrigen],
  );
  // Una sesión «nueva» (`nueva:<hermana>`) no tiene origen: es nueva.
  const origenDe = React.useCallback((sourceId: string) => origenPorId.get(sourceId) ?? null, [origenPorId]);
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
  /**
   * Y al tocar un interruptor (otra base), también: atenuada y sin tocar, con su
   * tamaño, hasta que llega la nueva (si no, el diálogo encogía a un spinner y
   * el siguiente toque caía fuera y lo cerraba).
   */
  const enPantalla = mostrado ?? previa;
  const anterior = mostrado == null && previa != null;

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
  const ediciones = React.useMemo(() => edicionesDe(porCopia, destinos), [porCopia, destinos]);
  const firmaEdiciones = JSON.stringify(ediciones);
  const editar = React.useCallback((semana: string, origen: string, e: Omit<EdicionDeLaCopia, "semana" | "origen"> | null) => {
    setPorCopia((prev) => {
      const k = `${semana}|${origen}`;
      const resto = { ...prev };
      delete resto[k];
      return e ? { ...resto, [k]: { semana, origen, ...e } } : resto;
    });
  }, []);
  /** «Escribir otro»: el peldaño nuevo queda elegido y se ofrece a los otros niveles. */
  const escribirOtro = useEscribirOtroPeldano({ elegir, alCambiar: () => setRecarga((n) => n + 1) });
  /** Y con lo elegido (y la biblioteca releída): lo que se va a escribir. */
  const clave = `${claveBase}|${firma}|${firmaEdiciones}|${recarga}`;

  /**
   * LA petición de la vista previa: la misma para «Revisar con IA» (lo que
   * revisa es exactamente lo que se ve) y, con la huella, para la escritura.
   */
  const peticion = () => ({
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
  });

  /*
   * «REVISAR CON IA» (2-nov-2026, «IA de gama media encima del código»): la IA
   * revisa la vista previa del código (`revisarDuplicadoConIAAction`) y
   * devuelve la vista con sus correcciones (`vista`) y las ediciones con las
   * que sigue el diálogo (las suyas `ia: true` y las de él, que mandan). Esa
   * vista ES la vista previa (no se vuelve a pedir: `deLaIA`), y «Duplicar»
   * escribe con esas ediciones y su huella. Mientras piensa (hasta `TIEMPO_TOPE_DE_LA_REVISION_MS`), la
   * tabla sigue a la vista, atenuada y quieta, como al tocar un interruptor.
   */
  const [revisando, setRevisando] = React.useState(false);
  const [segundos, setSegundos] = React.useState(0);
  const [revision, setRevision] = React.useState<{ tipo: "corregida" | "sin_cambios" | "fallo" | "error"; mensaje: string } | null>(null);
  /** Retroalimentación: la fila de la última revisión «corregida» (viaja hasta «Duplicar»). */
  const [decisionDeLaIA, setDecisionDeLaIA] = React.useState<string | null>(null);
  /** Tras «Deshacer IA»: la fila descartada, para los botones opcionales del motivo. */
  const [descartadaDeLaIA, setDescartadaDeLaIA] = React.useState<string | null>(null);
  /** La clave de la vista previa que trajo la IA: esa no se vuelve a pedir. */
  const deLaIA = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!revisando) return;
    const t = setInterval(() => setSegundos((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [revisando]);

  React.useEffect(() => {
    if (!abierto || tope < 1) return;
    // La que trajo la IA ya está: no se pide. Una sola vez (si no casó, no vale para luego).
    const yaEsta = deLaIA.current === clave;
    deLaIA.current = null;
    if (yaEsta) return;
    let vivo = true;
    const base = claveBase;
    previsualizarDuplicadoDeHuecosAction(peticion())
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
    // `peticion` lee lo mismo que estas dependencias.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, tope, planId, semana.id, cuantas, sustituir, progresar, clave, claveBase, elecciones, ediciones]);

  async function revisarConIA() {
    if (!progresar || revisando || pendiente || !vigente?.plan) return;
    setSegundos(0);
    setRevisando(true);
    setRevision(null);
    setDecisionDeLaIA(null);
    setDescartadaDeLaIA(null);
    try {
      const r = await revisarDuplicadoConIAAction(peticion());
      if (!r.ok) {
        setRevision({ tipo: "error", mensaje: r.error });
        return;
      }
      const d = r.data;
      const nuevas = porSuCasilla(d.ediciones);
      const susDestinos = d.vista.destinos.filter((x) => x.nuevos.length > 0).map((x) => x.microcycleId);
      const suClave = `${claveBase}|${firma}|${JSON.stringify(edicionesDe(nuevas, susDestinos))}|${recarga}`;
      deLaIA.current = suClave;
      setPorCopia(nuevas);
      setPrevia({ clave: suClave, base: claveBase, plan: d.vista, error: null });
      setRevision({ tipo: d.estado, mensaje: d.mensaje });
      setDecisionDeLaIA(d.decisionId ?? null);
    } catch {
      setRevision({ tipo: "error", mensaje: "No he podido revisar con la IA." });
    } finally {
      setRevisando(false);
    }
  }

  /** «Deshacer IA»: fuera sus ediciones (las de él se quedan) y se vuelve a calcular. */
  const conIA = ediciones.some(esDeIA);
  function deshacerIA() {
    setPorCopia((prev) => porSuCasilla(sinLasDeIA(Object.values(prev))));
    setRevision(null);
    // Retroalimentación: las correcciones no le sirven. En segundo plano; sin registro, nada.
    const id = decisionDeLaIA;
    setDecisionDeLaIA(null);
    if (id) {
      void descartarRevisionConIAAction(id)
        .then((ok) => setDescartadaDeLaIA(ok ? id : null))
        .catch(() => {});
    }
  }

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
    const decisionId = decisionDeLaIA;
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
      }, decisionId);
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
            void deshacerDuplicadoDeHuecosAction(grupoId, { planId, creados, quitados }, decisionId).then((d) => {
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
      {/* Anclado arriba: lo que crece o encoge debajo no mueve la cabecera ni los interruptores. */}
      <DialogContent className="top-4 translate-y-0 sm:top-[5dvh] sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Duplicar semana</DialogTitle>
          <DialogDescription>
            Sem {semana.numero} · {huecos} hueco{huecos === 1 ? "" : "s"} · {formatShortDate(semana.weekStart)}
          </DialogDescription>
        </DialogHeader>

        <div className="flex max-h-[70dvh] flex-col gap-3 overflow-x-hidden overflow-y-auto">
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

          <div className="flex flex-wrap items-stretch gap-1.5">
            <label
              data-ayuda="duplicar-progresar"
              className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-md border border-border/60 px-2.5 py-2 text-xs pointer-coarse:min-h-11"
            >
              <span className="flex items-center gap-1 font-medium text-foreground">
                <TrendingUp className="size-3 text-muted-foreground" aria-hidden="true" />
                Progresar los entrenos
              </span>
              <Switch checked={progresar} onCheckedChange={setProgresar} size="sm" disabled={pendiente || revisando} aria-label="Progresar los entrenos" />
            </label>
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-9 gap-1.5 px-2.5 text-xs pointer-coarse:min-h-11"
              data-ayuda="duplicar-revisar-ia"
              aria-label="Revisar con IA"
              disabled={!progresar || revisando || pendiente || !vigente?.plan}
              aria-busy={revisando || undefined}
              onClick={() => void revisarConIA()}
            >
              {revisando ? <Loader2 className="animate-spin" aria-hidden="true" /> : <MarcaDeIA className="bg-transparent px-0" />}
              {revisando ? (
                <span>
                  Revisando… <span className="font-mono tabular-nums">{segundos}s</span>
                </span>
              ) : (
                "Revisar con IA"
              )}
            </Button>
            {conIA && !revisando ? (
              <Button
                type="button"
                variant="ghost"
                className="h-auto min-h-9 px-2.5 text-xs pointer-coarse:min-h-11"
                disabled={pendiente}
                onClick={deshacerIA}
              >
                Deshacer IA
              </Button>
            ) : null}
          </div>
          {revision ? <LineaDeLaRevision r={revision} /> : null}
          {descartadaDeLaIA && !revision ? <MotivoDelDescarte decisionId={descartadaDeLaIA} /> : null}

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

          {enPantalla == null ? (
            <div className="flex items-center justify-center py-4">
              <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden="true" />
            </div>
          ) : enPantalla.error && !anterior ? (
            <p role="alert" className="text-xs text-destructive">
              {enPantalla.error}
            </p>
          ) : enPantalla.plan ? (
            <div className="relative" aria-busy={anterior || revisando || undefined}>
              <ul
                className={cn("flex flex-col gap-1", (anterior || revisando) && "pointer-events-none opacity-50")}
                aria-label="Vista previa"
                data-ayuda="duplicar-vista"
                data-anterior={anterior || undefined}
                data-revisando={revisando || undefined}
              >
                {enPantalla.plan.destinos.map((d) => (
                  <FilaDeDestino
                    key={d.microcycleId}
                    d={d}
                    lineas={enPantalla.plan!.lineas[d.microcycleId] ?? []}
                    escaleras={enPantalla.plan!.escaleras}
                    numeroDeOrigen={semana.numero}
                    origenDe={origenDe}
                    cargando={vigente == null}
                    deshabilitado={pendiente || anterior || revisando}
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
              {anterior || revisando ? (
                <div className="absolute inset-x-0 top-0 flex justify-center pt-6" data-testid="vista-previa-cargando">
                  <Loader2 className="size-5 animate-spin text-muted-foreground" aria-hidden="true" />
                </div>
              ) : null}
            </div>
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

/**
 * Lo que dijo la revisión, en UNA línea: corregida o sin cambios, su primera
 * frase (la entera, al tocarla); un fallo, tal cual y a la vista (la vista
 * previa es la del código: nunca se dice «sin cambios»); un error, como error.
 */
function LineaDeLaRevision({ r }: { r: { tipo: "corregida" | "sin_cambios" | "fallo" | "error"; mensaje: string } }) {
  if (r.tipo === "error") {
    return (
      <p role="alert" data-revision="error" className="text-xs text-destructive">
        {r.mensaje}
      </p>
    );
  }
  if (r.tipo === "fallo") {
    return (
      <p data-revision="fallo" className="rounded-md bg-amber-500/10 px-2 py-1 text-xs text-amber-900 dark:text-amber-100">
        {r.mensaje}
      </p>
    );
  }
  const primera = /^[^.]*\.?/.exec(r.mensaje)?.[0] ?? r.mensaje;
  const linea = (
    <span className="flex min-w-0 items-center gap-1.5 text-xs text-foreground">
      <MarcaDeIA />
      <span className="min-w-0">{primera}</span>
    </span>
  );
  return primera.trim() === r.mensaje.trim() ? (
    <div data-revision={r.tipo}>{linea}</div>
  ) : (
    <PorqueAlTocar data-revision={r.tipo} marcas={linea} porque={r.mensaje} />
  );
}

/** «Sustituir 14 huecos en 1 semana»: el interruptor y el botón final dicen lo mismo. */
function textoDeSustituir(huecos: number, semanas: number): string {
  return `Sustituir ${huecos} hueco${huecos === 1 ? "" : "s"} en ${semanas} semana${semanas === 1 ? "" : "s"}`;
}

/** Lo que cuenta el volumen de la semana (`escritaS`, duplicar-huecos.ts): la fuerza no. */
const DEPORTES_DEL_VOLUMEN: ReadonlySet<string> = new Set(["natacion", "ciclismo", "carrera"]);

function FilaDeDestino({
  d,
  lineas,
  escaleras,
  numeroDeOrigen,
  origenDe,
  cargando,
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
  /** El número de la semana que se duplica («+3 % vs sem 2»). */
  numeroDeOrigen: number;
  origenDe: (sourceId: string) => OrigenDeLaLinea | null;
  /** Aún no ha llegado la vista previa de lo último que se pidió. */
  cargando: boolean;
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
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5" data-testid="cabecera-del-destino">
        <span className="font-medium tabular-nums text-foreground">
          {formatShortDate(d.weekStart)}–{formatShortDate(shiftIso(d.weekStart, 6))}
        </span>
        {d.estado === "ocupada" ? <span>ya tiene {d.quitables}</span> : d.estado === "pasada" ? <span>pasada</span> : null}
        {d.cambiosIndividuales > 0 && d.estado !== "pasada" ? (
          <span className="text-violet-700 dark:text-violet-300">
            {d.cambiosIndividuales} cambio{d.cambiosIndividuales === 1 ? "" : "s"} individual{d.cambiosIndividuales === 1 ? "" : "es"}
          </span>
        ) : null}
        {d.descarga && d.estado !== "pasada" ? <span className="rounded border border-border px-1 text-muted-foreground">descarga</span> : null}
        {d.volumen ? <VolumenDeLaFila v={{ ...d.volumen, escritaS: d.volumen.escritaS + ajusteS }} numeroDeOrigen={numeroDeOrigen} /> : null}
        {d.nuevos.length > 0 ? (
          <span className="ml-auto flex items-baseline gap-2 text-muted-foreground" data-testid="sesiones-del-destino">
            <span>
              <span className="font-mono tabular-nums text-foreground">{d.nuevos.length}</span> sesi{d.nuevos.length === 1 ? "ón" : "ones"}
            </span>
            {d.progresados > 0 ? (
              <span className="flex items-baseline gap-1">
                <TrendingUp className="size-3 self-center" aria-hidden="true" />
                <span className="font-mono tabular-nums text-foreground">{d.progresados}</span> progresa{d.progresados === 1 ? "" : "n"}
              </span>
            ) : null}
          </span>
        ) : null}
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
          origenDe={origenDe}
          editando={editando}
          editor={
            enEdicion ? (
              <EditorDeLaCopia
                key={enEdicion.sourceId}
                linea={enEdicion}
                weekStart={d.weekStart}
                edicion={edicionDe(enEdicion.sourceId)}
                deOrigen={textoDeOrigen(origenDe(enEdicion.sourceId), escaleras, enEdicion)}
                cargando={cargando}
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

/** El texto de la sesión de origen de una copia (su peldaño, si es de catálogo), para marcar lo que cambia. */
function textoDeOrigen(origen: OrigenDeLaLinea | null, escaleras: EscalerasParaElegir, l: LineaDeProyeccion): string | null {
  if (!origen) return null;
  if (origen.workoutId == null) return origen.texto;
  const escalera = l.escalera ? escaleras[l.escalera] : undefined;
  return escalera?.peldanos.find((p) => p.workoutId === origen.workoutId)?.texto ?? null;
}

/**
 * El editor de UNA copia, en el sitio: la propuesta, «Igual» (como la semana
 * de origen), «Quitar» / «Poner»; el ENTRENO en vivo (lo que cambia frente a
 * su origen, marcado) con sus retoques rápidos debajo; y detrás de «Texto», su
 * texto, duración y distancia (se aplican con «Hecho» o al salir del campo: la
 * vista previa se recalcula con cada cambio, no con cada tecla).
 */
function EditorDeLaCopia({
  linea,
  weekStart,
  edicion,
  deOrigen,
  cargando,
  deshabilitado,
  onCambiar,
  onCerrar,
}: {
  linea: LineaDeProyeccion;
  /** El lunes de su semana destino (para su fila de días). */
  weekStart: string;
  edicion: EdicionDeLaCopia | null;
  /** El texto de su sesión de origen; null = no lo hay (una «nueva»). */
  deOrigen: string | null;
  /** Aún no ha llegado la vista previa de lo último que se pidió. */
  cargando: boolean;
  deshabilitado: boolean;
  onCambiar: (e: Omit<EdicionDeLaCopia, "semana" | "origen"> | null) => void;
  onCerrar: () => void;
}) {
  const disciplina = linea.disciplina ?? "carrera";
  /*
   * LO QUE SE VE ES LO QUE SE ESCRIBE (2-nov-2026, validador): la línea de la
   * vista previa manda. Lo escrito o retocado aquí es un BORRADOR sobre la
   * línea en la que se hizo (`de`): en cuanto llega otra línea (la vista previa
   * ya lo trae, o «Igual» / «Propuesta» la cambiaron), el borrador deja de
   * valer. «Igual», «Propuesta» y «Quitar» lo tiran en el acto, y mientras su
   * vista previa no llega el entreno se ve en espera y los ± no actúan sobre
   * un texto que ya no es el que se va a escribir. «Hecho» solo manda lo que
   * escribió él (un borrador vivo), nunca lo de antes.
   */
  const deLaLinea = {
    texto: linea.texto ?? linea.titulo ?? "",
    duracionTxt: relojLargo(linea.duracionS),
    distanciaTxt: distanciaEnTexto(linea.distanciaM, disciplina),
  };
  const firma = `${deLaLinea.texto}|${deLaLinea.duracionTxt}|${deLaLinea.distanciaTxt}`;
  const [borrador, setBorrador] = React.useState<(typeof deLaLinea & { de: string }) | null>(null);
  const vivo = borrador?.de === firma ? borrador : null;
  const { texto, duracionTxt, distanciaTxt } = vivo ?? deLaLinea;
  const escribir = (cambio: Partial<typeof deLaLinea>) => setBorrador({ ...(vivo ?? deLaLinea), ...cambio, de: firma });
  /** La línea que había al pedir «Igual» / «Propuesta» / otra alternativa: hasta que cambie, en espera. */
  const [esperando, setEsperando] = React.useState<string | null>(null);
  const enEspera = esperando === firma && cargando;
  const accion = edicion?.accion ?? null;
  const fuera = linea.fuera === true;
  /** El texto crudo y sus medidas, detrás de «Texto»: lo primero es el entreno. */
  const [verTexto, setVerTexto] = React.useState(false);
  const leidaS = leerDuracion(duracionTxt);
  const leidaM = leerDistancia(distanciaTxt, disciplina);

  /** Lo escrito, como edición «texto» (solo lo que cambió). */
  function aplicarLoEscrito() {
    // Sin nada escrito aquí no hay nada que mandar (lo demás ya viajó, o lo deshizo «Igual»).
    if (!vivo) return;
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
    if (enEspera) return;
    escribir({ texto: r.titulo, duracionTxt: relojLargo(r.duracionS), distanciaTxt: distanciaEnTexto(r.distanciaM, disciplina) });
    onCambiar({
      accion: "texto",
      titulo: r.titulo,
      duracionS: r.duracionS,
      distanciaM: r.distanciaM,
      ...(edicion?.dia !== undefined ? { dia: edicion.dia } : {}),
    });
  }

  /** «Propuesta», «Igual», «Quitar»: lo de aquí se tira y se espera a la vista previa que lo trae. */
  function decidir(e: Omit<EdicionDeLaCopia, "semana" | "origen"> | null) {
    setBorrador(null);
    setEsperando(firma);
    onCambiar(e);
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
          onClick={() => decidir(null)}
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
            onClick={() => decidir({ accion: "igual", ...(edicion?.dia !== undefined ? { dia: edicion.dia } : {}) })}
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
            onClick={() => decidir(accion === "quitar" ? null : { accion: "poner" })}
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
            onClick={() => decidir({ accion: "quitar" })}
          >
            Quitar
          </Button>
        )}
        <Button type="button" size="sm" variant="secondary" className={cn(BOTON, "ml-auto")} onClick={() => (aplicarLoEscrito(), onCerrar())}>
          Hecho
        </Button>
      </div>
      {fuera || accion === "quitar" ? null : (
        <>
          {/* Lo que se va a escribir, EN VIVO: cada retoque se ve en el entreno. */}
          <TarjetaDeEntreno
            data-testid="entreno-en-vivo"
            texto={texto}
            disciplina={disciplina}
            medida={medidaCorta({ disciplina, duracionS: leidaS || null, distanciaM: leidaM || null })}
            frente={deOrigen}
            data-en-espera={enEspera || undefined}
            aria-busy={enEspera || undefined}
            className={cn("bg-background", enEspera && "opacity-50")}
          />
          <RetoquesRapidos
            disciplina={disciplina}
            texto={texto}
            duracionTxt={duracionTxt}
            distanciaTxt={distanciaTxt}
            fecha={linea.fecha}
            weekStart={weekStart}
            deshabilitado={deshabilitado || enEspera}
            onRetocar={retocar}
            onMover={moverA}
          />
        </>
      )}
      {!fuera && linea.alternativas && linea.alternativas.length > 0 ? (
        <div
          role="radiogroup"
          aria-label="Alternativas"
          data-testid="alternativas-de-la-copia"
          className="grid gap-1 sm:grid-cols-[repeat(auto-fill,minmax(16rem,1fr))]"
        >
          {linea.alternativas.map((a, i) => {
            const puesta = (linea.texto ?? linea.titulo ?? "").trim() === a.titulo.trim();
            const elegir = () => {
              if (deshabilitado) return;
              // La primera es la propuesta: elegirla es quitar la edición.
              if (i === 0) {
                decidir(null);
                return;
              }
              escribir({ texto: a.titulo, duracionTxt: relojLargo(a.duracionS), distanciaTxt: distanciaEnTexto(a.distanciaM, disciplina) });
              onCambiar({ accion: "texto", titulo: a.titulo, duracionS: a.duracionS, distanciaM: a.distanciaM });
            };
            return (
              <TarjetaDeEntreno
                key={a.clave}
                role="radio"
                aria-checked={puesta}
                aria-disabled={deshabilitado || undefined}
                tabIndex={deshabilitado ? -1 : 0}
                onClick={elegir}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    elegir();
                  }
                }}
                texto={a.titulo}
                disciplina={disciplina}
                medida={medidaCorta({ disciplina, duracionS: a.duracionS, distanciaM: a.distanciaM })}
                cabecera={
                  <span className="text-[11px] text-muted-foreground">
                    {a.origen === "progresada" ? "progresada" : a.origen === "corpus" ? "TP" : "biblioteca"}
                  </span>
                }
                className={cn("min-h-11 cursor-pointer", puesta ? "border-primary bg-primary/10" : "hover:bg-muted")}
              />
            );
          })}
        </div>
      ) : null}
      {fuera ? null : (
        <div className="flex flex-col gap-2">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="min-h-11 w-fit gap-1 px-2 text-muted-foreground"
            aria-expanded={verTexto}
            onClick={() => setVerTexto((x) => !x)}
          >
            <ChevronDown className={cn("transition-transform", !verTexto && "-rotate-90")} aria-hidden="true" />
            Texto
          </Button>
          {verTexto ? (
            <>
          <Textarea
            aria-label="Texto"
            maxLength={200}
            className="min-h-16 font-mono text-xs"
            value={texto}
            disabled={deshabilitado}
            onChange={(e) => escribir({ texto: e.target.value })}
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
              onChange={(e) => escribir({ duracionTxt: e.target.value })}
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
              onChange={(e) => escribir({ distanciaTxt: e.target.value })}
              onBlur={aplicarLoEscrito}
            />
          </div>
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}

/** El bloque que se retoca de salida: la serie con más metros (si no hay series, la primera pieza). */
function bloquePrincipal(bloques: readonly BloqueARetocar[]): BloqueARetocar | undefined {
  const metros = (b: BloqueARetocar) => b.valor * Number(/[xX×]\s*(\d+)/.exec(b.etiqueta)?.[1] ?? 1);
  const series = bloques.filter((b) => b.tipo === "series");
  if (series.length > 0) return series.reduce((a, b) => (metros(b) > metros(a) ? b : a));
  return bloques[0];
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
  // Un nado: cada bloque con su − / + (repeticiones de una serie, metros de una pieza); él elige cuál.
  const bloques = React.useMemo(() => bloquesDelNado({ texto, disciplina, duracionS, distanciaM }), [texto, disciplina, duracionS, distanciaM]);
  const [elegido, setElegido] = React.useState<string | null>(null);
  const bloque = bloques.find((b) => b.clave === elegido) ?? bloquePrincipal(bloques);
  // En el agua, las series van por bloque: sin el − / + de la serie principal, que sería el mismo dos veces.
  const series = bloques.length > 0 ? null : c.series;
  // A qué trozo de su texto le cambia la zona el selector (o «todo», si las cambia todas).
  const piezaDeLaZona = React.useMemo(() => {
    const otra = c.zona?.opciones.find((o) => o.zona !== c.zona!.actual);
    return otra ? piezaQueCambiaDeZona(texto, otra.retoque.titulo) : null;
  }, [c.zona, texto]);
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
      {c.duracion || series || c.trozo ? (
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
          {series ? (
            <div role="group" aria-label="Series" className="flex items-center gap-1">
              <Button
                type="button"
                size="icon"
                variant="outline"
                className={MASMENOS}
                aria-label="Una serie menos"
                disabled={deshabilitado || !series.menos}
                onClick={() => series.menos && onRetocar(series.menos)}
              >
                <Minus aria-hidden="true" />
              </Button>
              <span data-testid="retoque-series" className="min-w-10 text-center font-mono text-sm text-foreground">
                {series.valor}x
              </span>
              <Button
                type="button"
                size="icon"
                variant="outline"
                className={MASMENOS}
                aria-label="Una serie más"
                disabled={deshabilitado || !series.mas}
                onClick={() => series.mas && onRetocar(series.mas)}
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
      {bloque ? (
        <div className="flex flex-wrap items-center gap-1">
          {bloques.length > 1 ? (
            <div role="radiogroup" aria-label="Bloque" className="flex flex-wrap gap-1">
              {bloques.map((b) => (
                <Button
                  key={b.clave}
                  type="button"
                  role="radio"
                  size="sm"
                  variant={b.clave === bloque.clave ? "default" : "outline"}
                  aria-checked={b.clave === bloque.clave}
                  className="min-h-11 px-2 font-mono text-xs"
                  disabled={deshabilitado}
                  onClick={() => setElegido(b.clave)}
                >
                  {b.etiqueta}
                </Button>
              ))}
            </div>
          ) : (
            <span data-testid="pieza-del-bloque" className="mr-1 whitespace-nowrap rounded bg-background px-1.5 py-0.5 font-mono text-xs text-foreground ring-1 ring-border">
              {bloque.etiqueta}
            </span>
          )}
          <div role="group" aria-label={`Bloque ${bloque.etiqueta}`} className="flex items-center gap-1">
            <Button
              type="button"
              size="icon"
              variant="outline"
              className={MASMENOS}
              aria-label={bloque.tipo === "series" ? "Una serie menos" : "Menos metros"}
              disabled={deshabilitado || !bloque.menos}
              onClick={() => bloque.menos && onRetocar(bloque.menos)}
            >
              <Minus aria-hidden="true" />
            </Button>
            <span
              data-testid={bloque.tipo === "series" ? "retoque-series" : "retoque-pieza"}
              className="min-w-12 text-center font-mono text-sm text-foreground"
            >
              {bloque.tipo === "series" ? `${bloque.valor}x` : `${bloque.valor} m`}
            </span>
            <Button
              type="button"
              size="icon"
              variant="outline"
              className={MASMENOS}
              aria-label={bloque.tipo === "series" ? "Una serie más" : "Más metros"}
              disabled={deshabilitado || !bloque.mas}
              onClick={() => bloque.mas && onRetocar(bloque.mas)}
            >
              <Plus aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : null}
      {c.zona ? (
        <div role="radiogroup" aria-label={piezaDeLaZona ? `Zona de ${piezaDeLaZona}` : "Zona"} className="flex flex-wrap items-center gap-1">
          {piezaDeLaZona ? (
            <span data-testid="pieza-de-la-zona" className="mr-1 whitespace-nowrap rounded bg-background px-1.5 py-0.5 font-mono text-xs text-foreground ring-1 ring-border">
              {piezaDeLaZona}
            </span>
          ) : null}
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

/** El volumen de una semana: «13h22 de 13h27 · +3 % vs sem 2» (lo que se escribe, su objetivo y frente a la de origen). */
function VolumenDeLaFila({ v, numeroDeOrigen }: { v: NonNullable<DestinoDelDuplicado["volumen"]>; numeroDeOrigen: number }) {
  const pct = v.origenS > 0 ? Math.round(((v.escritaS - v.origenS) / v.origenS) * 100) : 0;
  const lejos = v.objetivoS > 0 && Math.abs(v.escritaS - v.objetivoS) > v.objetivoS * 0.03;
  return (
    <span data-testid="volumen-de-la-semana" className="flex items-baseline gap-1.5 text-muted-foreground">
      <span className={cn("font-mono font-medium tabular-nums text-foreground", lejos && "text-amber-700 dark:text-amber-300")}>{horas(v.escritaS)}</span>
      {v.objetivoS > 0 ? (
        <span>
          de <span className="font-mono tabular-nums">{horas(v.objetivoS)}</span>
        </span>
      ) : null}
      {v.origenS > 0 ? (
        <span>
          · <span className="font-mono tabular-nums">{pct >= 0 ? `+${pct}` : pct}%</span> vs sem {numeroDeOrigen}
        </span>
      ) : null}
    </span>
  );
}
