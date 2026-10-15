"use client";

/**
 * EL PANEL «ESCRIBIR UN ENTRENO» — la única puerta para meter un entreno en la
 * biblioteca.
 *
 * ── LO QUE DECIDIÓ EL ENTRENADOR (2026-10-14) ───────────────────────────────
 *  1. La puerta es la CASILLA de la rejilla [su «celda»]: la toca y se abre
 *     esto. Si no sabe en qué casilla va, «Escribir un entreno» abre lo mismo
 *     y la casilla se deduce del texto (`ubicarTextoEnLaRejilla`).
 *  2. Escribe, dicta o pega en UNA caja. La lectura es INSTANTÁNEA y sin IA:
 *     `leerEntreno` (el lector de TrainingPeaks, el mejor de los tres
 *     troceadores) a cada tecla. Lo que no entiende se pinta en ÁMBAR con el
 *     trozo literal.
 *  3. «Que lo lea la IA» solo existe si hay ámbar, y solo corre si él lo pulsa.
 *     La IA traduce a su notación; lo que se guarda lo vuelve a leer el lector.
 *  4. El calentamiento y la vuelta a la calma del texto se guardan como PIEZAS
 *     del nivel (si él lo deja marcado).
 *  5. Guardar escribe EN LA CASILLA TOCADA (`escribirEntreno` →
 *     `escribirPeldanoCore`), no en el peldaño 1 — el fallo que había.
 *  6. Guardar NO baja a otros niveles. En N10 se OFRECE, con su vista previa
 *     (`AdaptToLevelsDialog`), y él decide.
 *  7. Deshacer: el aviso corto con «Deshacer», como en el resto de la app.
 *  8. Varios entrenos pegados de golpe no se guardan aquí: van al importador.
 *  9. Desde la planificación («Escribir otro» del selector de peldaños de
 *     «Duplicar semana»): se guarda SOLO en el nivel del atleta, como peldaño
 *     nuevo, y el panel devuelve el peldaño a quien lo abrió (`onEscrito`) en
 *     vez de ofrecer bajar: lo que pasa después lo decide esa pantalla.
 *
 * Sustituye a cinco puertas que hacían lo mismo por caminos distintos: el
 * editor de la casilla (`editor-casilla.tsx`), «Crear N» de la pantalla del
 * nivel, «+ Nuevo › Bloque», la pestaña «Pegar un entreno» y «Dictar pieza».
 *
 * LA VOZ: la pantalla tutea al entrenador; los comentarios, en tercera persona.
 * Y sus palabras, no las del código: lo que el código llama «casilla» él lo
 * llama CELDA, y lo que el código llama «celda» él lo llama BLOQUE.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ClipboardPaste, Loader2, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { VoiceButton } from "@/components/voice/voice-button";
import { AdaptToLevelsDialog } from "@/components/library/adapt-to-levels-dialog";
import {
  deshacerEscribirEntreno,
  escribirEntreno,
  leerConIA,
} from "@/app/(app)/library/escribir-entreno-actions";
import {
  ubicarTextoEnLaRejilla,
  type UbicacionDeTexto,
} from "@/app/(app)/library/cell-matrix-actions";
import {
  medirImpactoDeEscribirCelda,
  type ImpactoDeEscribirCelda,
} from "@/app/(app)/library/cell-edit-impact-actions";
import { guardarAunquePierda } from "@/lib/library/guardar-aunque-pierda";
import {
  CLAVE_PEGADO_PARA_IMPORTAR,
  leerEntreno,
  piezasParaColgar,
  type LecturaDeEntreno,
} from "@/lib/library/lectura-de-entreno";
import {
  SCAFFOLD_LEVELS,
  SCAFFOLD_OBJECTIVES,
  SCAFFOLD_ZONE_CODES,
} from "@/lib/library/catalog-scaffold";
import type { DisciplineCode } from "@/lib/workouts/parser";
import { cn } from "@/lib/utils";

/* -------------------------------------------------------------------------- */
/* Lo que pide quien lo abre                                                   */
/* -------------------------------------------------------------------------- */

export type OrigenDelTexto = "escrito" | "dictado" | "pegado" | "ia";

/** Disciplina · zona · objetivo · nivel: el bloque (su palabra) y el nivel. */
export interface CoordenadaFija {
  disciplina: DisciplineCode;
  zona: string;
  objetivo: string;
  objetivoNombre?: string;
  nivel: number;
  /** `workout_blocks.id` de ese nivel, si ya existe: para medir el calendario. */
  blockId?: number | null;
}

/** La casilla [su «celda»] que ha tocado, con los entrenos que ya la ocupan. */
export interface CasillaTocada {
  fila: number;
  col: number;
  /** Lo que se ve en ella: su texto, o la forma que propone la rejilla. */
  notacion: string;
  /** Peldaños guardados en esa casilla (`variation_index` + su texto). */
  peldanos: Array<{ indice: number; texto: string }>;
}

export interface PeticionDeEscribir {
  /** Sin coordenada: él la elige (o la trae el título de lo pegado). */
  coordenada?: CoordenadaFija;
  casilla?: CasillaTocada;
  /** El peldaño del que parte la rejilla en pantalla: para ubicar el texto. */
  semillaRejilla?: number | null;
  /** Texto con el que se abre (el copiloto lo trae relleno). */
  texto?: string;
  origen?: OrigenDelTexto;
  /** Una línea de quien lo abre (p. ej. el copiloto explicando qué ha puesto). */
  nota?: string;
  /** Se ha guardado (o deshecho): quien lo abrió tiene que releer. */
  onGuardado?: () => void;
  /**
   * Quien lo abre se queda con el peldaño recién escrito (la planificación lo
   * pone en su semana). Con esto, al guardar el panel se cierra y NO ofrece
   * bajar a otros niveles.
   */
  onEscrito?: (escrito: PeldanoEscritoEnElPanel) => void;
}

/** El peldaño que acaba de guardar el panel, con su celda y su nivel. */
export interface PeldanoEscritoEnElPanel {
  workoutId: number;
  blockId: number;
  variationIndex: number;
  disciplina: DisciplineCode;
  zona: string;
  objetivo: string;
  nivel: number;
}

const NOMBRE_DISCIPLINA: Record<DisciplineCode, string> = {
  natacion: "Natación",
  ciclismo: "Ciclismo",
  carrera: "Carrera",
};

/** El nivel de referencia: el único desde el que se ofrece bajar. */
const NIVEL_DE_REFERENCIA = Math.max(...(SCAFFOLD_LEVELS as readonly number[]));


/** «Fila 2 · columna 3» — la casilla con las palabras de la pantalla. */
function dondeEsLaCasilla(c: { fila: number; col: number }): string {
  return `fila ${c.fila} · columna ${c.col}`;
}

type Destino = number | "nuevo";

/* -------------------------------------------------------------------------- */
/* El panel                                                                    */
/* -------------------------------------------------------------------------- */

export function EscribirEntrenoPanel({
  peticion,
  onCerrar,
}: {
  peticion: PeticionDeEscribir;
  onCerrar: () => void;
}) {
  const router = useRouter();
  const fija = peticion.coordenada ?? null;
  const casilla = peticion.casilla ?? null;

  const [texto, setTexto] = React.useState(peticion.texto ?? casilla?.notacion ?? "");
  const [origen, setOrigen] = React.useState<OrigenDelTexto>(peticion.origen ?? "escrito");
  const [prosaDeLaIA, setProsaDeLaIA] = React.useState<string | null>(null);
  const [leyendoIA, setLeyendoIA] = React.useState(false);
  const [guardando, setGuardando] = React.useState(false);
  /** Guardado en N10: el panel se queda abierto para OFRECER bajar. */
  const [ofrecerBajar, setOfrecerBajar] = React.useState<{ blockId: number } | null>(null);

  /* ── LA COORDENADA: fija, o elegida aquí ─────────────────────────────── */
  const [disciplina, setDisciplina] = React.useState<DisciplineCode>(fija?.disciplina ?? "natacion");
  const [zonaElegida, setZonaElegida] = React.useState<string | null>(fija?.zona ?? null);
  const [objetivoElegido, setObjetivoElegido] = React.useState<string | null>(fija?.objetivo ?? null);
  const [nivelElegido, setNivelElegido] = React.useState<number>(fija?.nivel ?? NIVEL_DE_REFERENCIA);

  /* ── LA LECTURA, A CADA TECLA ────────────────────────────────────────── */
  const lectura = React.useMemo<LecturaDeEntreno>(
    () => leerEntreno(texto, disciplina),
    [texto, disciplina],
  );
  const leida = lectura.estado === "uno" ? lectura : null;

  // Sin coordenada fija, lo que el texto dice manda MIENTRAS él no elija:
  // la zona de la principal y, si venía de un CSV con título, su coordenada.
  const zona = zonaElegida ?? leida?.coordenadaDelTitulo?.zoneCode ?? leida?.zona ?? null;
  const objetivo = objetivoElegido ?? leida?.coordenadaDelTitulo?.objectiveCode ?? null;
  const nivel = fija ? fija.nivel : nivelElegido;

  /* ── DÓNDE CAE EN LA REJILLA (solo si hay una en pantalla) ─────────────── */
  const principal = leida?.principal.trim() ?? "";
  const semilla = peticion.semillaRejilla ?? null;
  const [ubicacion, setUbicacion] = React.useState<{ para: string; u: UbicacionDeTexto } | null>(null);
  React.useEffect(() => {
    if (!semilla || !principal) return;
    let vivo = true;
    // Un respiro entre teclas: la lectura es local e instantánea; la casilla
    // necesita la rejilla del servidor y no merece una consulta por letra.
    const t = setTimeout(() => {
      ubicarTextoEnLaRejilla({ workout_id: semilla, texto: principal })
        .then((r) => {
          if (vivo && r.ok) setUbicacion({ para: principal, u: r.data });
        })
        .catch(() => undefined);
    }, 450);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [semilla, principal]);
  const ubicado = ubicacion && ubicacion.para === principal ? ubicacion.u : null;

  /* ── EL DESTINO: qué peldaño se escribe ──────────────────────────────── */
  const destinoInicial: Destino = casilla?.peldanos[0]?.indice ?? "nuevo";
  const [destinoElegido, setDestinoElegido] = React.useState<Destino | null>(null);
  // Sin casilla tocada, la ubicación propone: si cae en una casilla ocupada, se
  // ofrece sustituir, pero por defecto se AÑADE (no se pisa nada sin decirlo).
  const destino: Destino = destinoElegido ?? destinoInicial;
  const opcionesDeDestino: Array<{ indice: number; texto: string }> = casilla
    ? casilla.peldanos
    : (ubicado?.ocupadaPor ?? []);

  /* ── LO QUE YA HAY AHÍ Y A QUIÉN TOCA ────────────────────────────────── */
  const sustituye =
    typeof destino === "number" ? (opcionesDeDestino.find((o) => o.indice === destino)?.texto ?? null) : null;
  const blockId = fija?.blockId ?? null;
  const [impacto, setImpacto] = React.useState<ImpactoDeEscribirCelda | null>(null);
  React.useEffect(() => {
    if (!blockId) return;
    let vivo = true;
    medirImpactoDeEscribirCelda({ block_id: blockId })
      .then((r) => {
        if (vivo && r.ok) setImpacto(r.data);
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [blockId]);

  /* ── LAS PIEZAS ──────────────────────────────────────────────────────── */
  const piezas = leida ? piezasParaColgar(leida.accesorias) : { calentamiento: [], vuelta: [] };
  const [conCalentamiento, setConCalentamiento] = React.useState(true);
  const [conVuelta, setConVuelta] = React.useState(true);

  const coordenadaCompleta = Boolean(zona && objetivo);
  const puedeGuardar =
    !guardando && lectura.estado === "uno" && principal.length > 0 && coordenadaCompleta &&
    (impacto ? impacto.puedesEscribir : true);

  /* ── ACCIONES ────────────────────────────────────────────────────────── */
  async function pegar() {
    try {
      const t = await navigator.clipboard.readText();
      if (t.trim()) {
        setTexto(t);
        setOrigen("pegado");
        setProsaDeLaIA(null);
      }
    } catch {
      toast.error("No se ha podido leer el portapapeles. Pega con el teclado en la caja.");
    }
  }

  async function queLoLeaLaIA() {
    if (!texto.trim()) return;
    setLeyendoIA(true);
    try {
      const r = await leerConIA({ texto, discipline_code: disciplina });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setTexto(r.data.notacion);
      setOrigen("ia");
      setProsaDeLaIA(r.data.prosa.trim() || null);
    } finally {
      setLeyendoIA(false);
    }
  }

  function llevarAlImportador() {
    try {
      window.sessionStorage.setItem(CLAVE_PEGADO_PARA_IMPORTAR, texto);
    } catch {
      // Sin almacenamiento: el importador se abre vacío y él vuelve a pegar.
    }
    onCerrar();
    router.push("/library/new?kind=import_tp");
  }

  async function guardar() {
    if (!puedeGuardar || !zona || !objetivo) return;
    setGuardando(true);
    try {
      const res = await guardarAunquePierda((confirmar_perdida) =>
        escribirEntreno({
          discipline_code: disciplina,
          zone_code: zona,
          objective_code: objetivo,
          level_n: nivel,
          destino,
          texto: principal,
          origen,
          piezas: {
            calentamiento: conCalentamiento ? piezas.calentamiento : [],
            vuelta: conVuelta ? piezas.vuelta : [],
          },
          confirmar_perdida,
        }),
      );
      if (!res) return; // ya ha dicho que no quiere perderlo
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const hecho = res.data;
      const donde = casilla && typeof destino === "number" ? ` · ${dondeEsLaCasilla(casilla)}` : "";
      const conPiezas =
        hecho.piezas.length > 0
          ? ` · con ${hecho.piezas.map((p) => (p.kind === "warmup" ? "calentamiento" : "vuelta a la calma")).join(" y ")}`
          : "";
      toast.success(`Guardado en N${nivel}${donde}${conPiezas}.`, {
        duration: 15_000,
        action: {
          label: "Deshacer",
          onClick: () => {
            void deshacerEscribirEntreno(hecho.deshacer).then((d) => {
              if (!d.ok) toast.error(d.error);
              else toast.success("Deshecho: la celda está como antes.");
              peticion.onGuardado?.();
              router.refresh();
            });
          },
        },
      });
      if (hecho.aviso) toast.warning(hecho.aviso, { duration: 12_000 });
      peticion.onGuardado?.();
      router.refresh();
      if (peticion.onEscrito) {
        peticion.onEscrito({
          workoutId: hecho.workout_id,
          blockId: hecho.block_id,
          variationIndex: hecho.variation_index,
          disciplina,
          zona,
          objetivo,
          nivel,
        });
        onCerrar();
        return;
      }
      if (hecho.ofrecer_bajar) {
        setOfrecerBajar({ blockId: hecho.block_id });
        return;
      }
      onCerrar();
    } finally {
      setGuardando(false);
    }
  }

  /* ── PINTAR ──────────────────────────────────────────────────────────── */
  const titulo = fija
    ? `${NOMBRE_DISCIPLINA[fija.disciplina]} · ${fija.zona} · ${fija.objetivoNombre ?? nombreDeObjetivo(fija.objetivo)} · N${fija.nivel}`
    : "Escribir un entreno";
  const subtitulo = casilla
    ? `Celda de la ${dondeEsLaCasilla(casilla)}`
    : semilla
      ? "La celda la colocamos al leerlo"
      : fija
        ? `Entra como un entreno nuevo de N${fija.nivel}`
        : "Elige dónde va, o pega uno con su título de TrainingPeaks";

  return (
    <Sheet open onOpenChange={(v) => (v ? undefined : onCerrar())}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-lg">
        <div className="flex flex-col gap-3 p-4">
          <div className="pr-10">
            <SheetTitle className="text-base">{titulo}</SheetTitle>
            <SheetDescription className="text-xs">{subtitulo}</SheetDescription>
          </div>

          {ofrecerBajar ? (
            <OfrecerBajar blockId={ofrecerBajar.blockId} nivel={nivel} onCerrar={onCerrar} />
          ) : (
            <>
              {peticion.nota ? (
                <p className="rounded-md border bg-muted/30 px-2.5 py-2 text-xs leading-snug text-muted-foreground">
                  {peticion.nota}
                </p>
              ) : null}

              {!fija ? (
                <ElegirCoordenada
                  disciplina={disciplina}
                  zona={zona}
                  objetivo={objetivo}
                  nivel={nivel}
                  onDisciplina={setDisciplina}
                  onZona={setZonaElegida}
                  onObjetivo={setObjetivoElegido}
                  onNivel={setNivelElegido}
                />
              ) : null}

              <div className="flex flex-col gap-2">
                <Textarea
                  value={texto}
                  onChange={(e) => {
                    setTexto(e.target.value);
                    if (origen === "ia") setOrigen("escrito");
                  }}
                  onPaste={() => setOrigen("pegado")}
                  rows={5}
                  aria-label="El entreno: escríbelo, díctalo o pégalo"
                  placeholder={'Escribe, dicta o pega. Ej.: 400 suave + 6x200/20" Z2 + 200 suave'}
                  className="font-mono text-sm"
                />
                <div className="flex flex-wrap items-center gap-2">
                  {/* iPad: el micrófono llega a 44 px como el resto de botones. */}
                  <span className="contents pointer-coarse:[&_button]:min-h-11 pointer-coarse:[&_button]:min-w-11">
                    <VoiceButton
                      variant="inline"
                      onTranscript={(t) => {
                        setTexto((prev) => (prev.trim() ? `${prev.trim()}\n${t}` : t));
                        setOrigen("dictado");
                      }}
                    />
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="pointer-coarse:min-h-11"
                    onClick={() => void pegar()}
                  >
                    <ClipboardPaste className="size-3.5" aria-hidden />
                    Pegar
                  </Button>
                </div>
              </div>

              <Lectura lectura={lectura} />

              {prosaDeLaIA ? (
                <p className="text-xs leading-snug text-muted-foreground">
                  La IA ha dejado fuera de la notación: «{prosaDeLaIA}»
                </p>
              ) : null}

              {lectura.estado === "varios" ? (
                <div className="rounded-md border border-amber-500/40 bg-amber-500/5 px-2.5 py-2 text-xs leading-snug">
                  <p className="text-foreground">
                    Has pegado {lectura.cuantos} entrenos. Aquí se guarda uno; para meter varios a la
                    vez está el importador, que te enseña dónde cae cada uno antes de escribir.
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="mt-2 pointer-coarse:min-h-11"
                    onClick={llevarAlImportador}
                  >
                    Llevarlos al importador
                  </Button>
                </div>
              ) : null}

              {leida?.ambar ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="self-start pointer-coarse:min-h-11"
                  onClick={() => void queLoLeaLaIA()}
                  disabled={leyendoIA}
                >
                  {leyendoIA ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden />
                  ) : (
                    <Sparkles className="size-3.5" aria-hidden />
                  )}
                  {leyendoIA ? "Leyendo…" : "Que lo lea la IA (≈ 0,001 $)"}
                </Button>
              ) : null}

              {leida ? (
                <DondeCae
                  casilla={casilla}
                  ubicado={ubicado}
                  haySemilla={Boolean(semilla)}
                  opciones={opcionesDeDestino}
                  destino={destino}
                  onDestino={setDestinoElegido}
                />
              ) : null}

              {leida && (piezas.calentamiento.length > 0 || piezas.vuelta.length > 0) ? (
                <div className="flex flex-col gap-1 rounded-md border px-2.5 py-2">
                  <p className="text-xs font-medium text-foreground">
                    Lo que no va a la celda, como pieza de N{nivel}
                  </p>
                  {piezas.calentamiento.length > 0 ? (
                    <MarcarPieza
                      marcada={conCalentamiento}
                      onCambio={setConCalentamiento}
                      etiqueta="el calentamiento"
                      partes={piezas.calentamiento}
                    />
                  ) : null}
                  {piezas.vuelta.length > 0 ? (
                    <MarcarPieza
                      marcada={conVuelta}
                      onCambio={setConVuelta}
                      etiqueta="la vuelta a la calma"
                      partes={piezas.vuelta}
                    />
                  ) : null}
                </div>
              ) : null}

              <AlGuardar
                sustituye={sustituye}
                impacto={impacto}
                nivel={nivel}
                coordenadaCompleta={coordenadaCompleta}
                ofreceBajar={!peticion.onEscrito}
              />

              <div className="flex flex-wrap justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="pointer-coarse:min-h-11"
                  onClick={onCerrar}
                  disabled={guardando}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="pointer-coarse:min-h-11"
                  onClick={() => void guardar()}
                  disabled={!puedeGuardar}
                >
                  {guardando ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
                  {guardando ? "Guardando…" : casilla ? "Guardar en esta celda" : "Guardar"}
                </Button>
              </div>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function nombreDeObjetivo(code: string): string {
  return SCAFFOLD_OBJECTIVES.find((o) => o.code === code)?.name ?? code;
}

/* -------------------------------------------------------------------------- */
/* Piezas                                                                      */
/* -------------------------------------------------------------------------- */

const SELECT =
  "h-9 rounded-md border bg-background px-2 text-sm pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-ring";

function ElegirCoordenada({
  disciplina,
  zona,
  objetivo,
  nivel,
  onDisciplina,
  onZona,
  onObjetivo,
  onNivel,
}: {
  disciplina: DisciplineCode;
  zona: string | null;
  objetivo: string | null;
  nivel: number;
  onDisciplina: (d: DisciplineCode) => void;
  onZona: (z: string) => void;
  onObjetivo: (o: string) => void;
  onNivel: (n: number) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        Disciplina
        <select
          className={SELECT}
          value={disciplina}
          onChange={(e) => onDisciplina(e.target.value as DisciplineCode)}
        >
          {(Object.keys(NOMBRE_DISCIPLINA) as DisciplineCode[]).map((d) => (
            <option key={d} value={d}>
              {NOMBRE_DISCIPLINA[d]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        Zona
        <select className={SELECT} value={zona ?? ""} onChange={(e) => onZona(e.target.value)}>
          <option value="" disabled>
            Elige zona
          </option>
          {SCAFFOLD_ZONE_CODES.map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        Bloque
        <select className={SELECT} value={objetivo ?? ""} onChange={(e) => onObjetivo(e.target.value)}>
          <option value="" disabled>
            Elige el bloque
          </option>
          {SCAFFOLD_OBJECTIVES.map((o) => (
            <option key={o.code} value={o.code}>
              {o.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        Nivel
        <select className={SELECT} value={nivel} onChange={(e) => onNivel(Number(e.target.value))}>
          {[...SCAFFOLD_LEVELS].reverse().map((n) => (
            <option key={n} value={n}>
              N{n}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

/** La lectura, parte por parte. Lo que no se entiende, en ámbar y literal. */
function Lectura({ lectura }: { lectura: LecturaDeEntreno }) {
  if (lectura.estado !== "uno") return null;
  return (
    <div className="flex flex-col gap-1.5" aria-live="polite" data-testid="lectura-entreno">
      {lectura.partes.map((p, i) => (
        <div
          key={i}
          className={cn(
            "flex flex-col gap-0.5 border-l-2 pl-2",
            p.esPrincipal ? "border-foreground/50" : "border-border",
          )}
        >
          <span className="text-xs font-medium text-foreground">
            {p.esPrincipal ? "Serie principal · va a la celda" : p.etiqueta}
          </span>
          <code className="break-words font-mono text-xs leading-snug text-foreground">{p.texto}</code>
          {p.entendida !== "entera" ? (
            <span className="text-xs leading-snug text-amber-700 dark:text-amber-500" data-ambar>
              {p.atascoEn ? (
                <>
                  No entiendo «<span className="font-mono">{p.atascoEn}</span>»
                </>
              ) : (
                "Solo se ha podido leer una parte"
              )}
            </span>
          ) : null}
        </div>
      ))}
      <p className="flex flex-wrap gap-1.5 text-xs">
        {lectura.zona ? <span className="rounded-full border px-2 py-0.5">Zona {lectura.zona}</span> : null}
        {lectura.volumen ? (
          <span className="rounded-full border px-2 py-0.5 tabular-nums">{lectura.volumen} en zona</span>
        ) : null}
      </p>
      {lectura.notas.map((n) => (
        <p key={n} className="text-xs leading-snug text-muted-foreground">
          {n}
        </p>
      ))}
    </div>
  );
}

/** Dónde cae, qué peldaño se escribe y —si no coincide— decirlo. */
function DondeCae({
  casilla,
  ubicado,
  haySemilla,
  opciones,
  destino,
  onDestino,
}: {
  casilla: CasillaTocada | null;
  ubicado: UbicacionDeTexto | null;
  haySemilla: boolean;
  opciones: Array<{ indice: number; texto: string }>;
  destino: Destino;
  onDestino: (d: Destino) => void;
}) {
  const lineas: React.ReactNode[] = [];
  if (haySemilla && ubicado) {
    if (ubicado.casilla) {
      const coincide =
        !casilla || (ubicado.casilla.fila === casilla.fila && ubicado.casilla.col === casilla.col);
      lineas.push(
        <p key="u" className="text-xs leading-snug text-foreground">
          {coincide
            ? `Por lo que has escrito, cae en la ${dondeEsLaCasilla(ubicado.casilla)}.`
            : `Por lo que has escrito, cae en la ${dondeEsLaCasilla(ubicado.casilla)}, no en la que has tocado. Se guarda donde tú digas.`}
        </p>,
      );
    } else if (ubicado.motivo) {
      lineas.push(
        <p key="u" className="text-xs leading-snug text-muted-foreground">
          No cae en ninguna celda de esta rejilla: {ubicado.motivo}
        </p>,
      );
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      {lineas}
      {opciones.length > 0 ? (
        <fieldset className="flex flex-col gap-1">
          <legend className="text-xs text-muted-foreground">
            {casilla ? "En esta celda" : "En esa celda ya hay"}
          </legend>
          {opciones.map((o) => (
            <label key={o.indice} className="flex items-start gap-2 text-xs pointer-coarse:min-h-11">
              <input
                type="radio"
                name="destino"
                className="mt-0.5 size-4"
                checked={destino === o.indice}
                onChange={() => onDestino(o.indice)}
              />
              <span>
                Sustituir <code className="font-mono">{o.texto}</code>
              </span>
            </label>
          ))}
          <label className="flex items-start gap-2 text-xs pointer-coarse:min-h-11">
            <input
              type="radio"
              name="destino"
              className="mt-0.5 size-4"
              checked={destino === "nuevo"}
              onChange={() => onDestino("nuevo")}
            />
            <span>Añadirlo como un entreno nuevo, sin tocar nada</span>
          </label>
        </fieldset>
      ) : null}
    </div>
  );
}

function MarcarPieza({
  marcada,
  onCambio,
  etiqueta,
  partes,
}: {
  marcada: boolean;
  onCambio: (v: boolean) => void;
  etiqueta: string;
  partes: string[];
}) {
  return (
    <label className="flex items-start gap-2 text-xs pointer-coarse:min-h-11">
      <input
        type="checkbox"
        className="mt-0.5 size-4"
        checked={marcada}
        onChange={(e) => onCambio(e.target.checked)}
      />
      <span>
        Guardar {etiqueta} como pieza:{" "}
        <code className="font-mono">{partes.join(" + ")}</code>
      </span>
    </label>
  );
}

/** Antes de guardar: qué se sustituye y a quién le cambia el entreno. */
function AlGuardar({
  sustituye,
  impacto,
  nivel,
  coordenadaCompleta,
  ofreceBajar,
}: {
  sustituye: string | null;
  impacto: ImpactoDeEscribirCelda | null;
  nivel: number;
  coordenadaCompleta: boolean;
  /** Si al guardar en N10 se ofrece bajar a los otros niveles. */
  ofreceBajar: boolean;
}) {
  const lineas: string[] = [];
  if (!coordenadaCompleta) lineas.push("Falta decir la zona y el bloque.");
  if (impacto && !impacto.puedesEscribir) lineas.push(impacto.motivo ?? "Aquí no se puede escribir.");
  lineas.push(sustituye ? `Sustituye a «${sustituye}».` : "No pisa nada: entra como un entreno nuevo.");
  if (impacto) {
    if (impacto.enElCalendario === null) lineas.push("No se ha podido mirar el calendario.");
    else if (impacto.enElCalendario > 0 && sustituye)
      lineas.push(
        `${impacto.enElCalendario} entreno${impacto.enElCalendario === 1 ? "" : "s"} del calendario sale${impacto.enElCalendario === 1 ? "" : "n"} de este nivel.`,
      );
  }
  lineas.push(
    nivel === NIVEL_DE_REFERENCIA && ofreceBajar
      ? `No baja solo a los otros niveles: al guardar te lo ofrezco, con lo que se escribiría.`
      : `Se queda en N${nivel}: no toca otros niveles.`,
  );
  return (
    <div className="rounded-md border bg-muted/20 px-2.5 py-2">
      <p className="text-xs font-medium text-foreground">Al guardar</p>
      <ul className="mt-0.5 space-y-0.5">
        {lineas.map((l) => (
          <li key={l} className="text-xs leading-snug text-muted-foreground">
            {l}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Guardado en N10: bajar a los otros niveles se OFRECE, con su vista previa. */
function OfrecerBajar({
  blockId,
  nivel,
  onCerrar,
}: {
  blockId: number;
  nivel: number;
  onCerrar: () => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-md border bg-muted/20 px-2.5 py-2 text-xs leading-snug">
        <p className="font-medium text-foreground">Guardado en N{nivel}, tu nivel de referencia.</p>
        <p className="mt-1 text-muted-foreground">
          Los otros niveles no se han tocado. Si quieres bajarlo, mira antes qué se escribiría en
          cada uno; lo que hayas escrito tú se queda.
        </p>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" className="pointer-coarse:min-h-11" onClick={onCerrar}>
          No, déjalo así
        </Button>
        <AdaptToLevelsDialog
          blockId={blockId}
          anchorLevel={nivel}
          triggerLabel={`Bajar N${nivel} a los otros niveles`}
        />
      </div>
    </div>
  );
}
