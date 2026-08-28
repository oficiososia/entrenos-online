"use client";

/**
 * ESCRIBIR UNA CASILLA DE LA REJILLA EN EL CATÁLOGO.
 *
 * ── Qué problema cierra ─────────────────────────────────────────────────────
 * La rejilla de la celda enseñaba trece formas posibles y no dejaba escribir
 * ninguna. Su diagnóstico, literal: «está muy hecho todo para que lo vea la IA
 * o los agentes y poco para el ojo humano… la veo poco accesible para que, si
 * quiero, entre a la celda y edite». Esto es la puerta: pinchas una casilla,
 * ves qué va a pasar, y guardas.
 *
 * ── LO QUE SE ENSEÑA ANTES DE GUARDAR, Y POR QUÉ ────────────────────────────
 * El entrenador de ojos nuevos: «no sé qué pasa cuando cambio algo… por eso no
 * voy a tocar nada; una biblioteca que da miedo tocar es una biblioteca
 * muerta». Así que antes del clic se dice, en tres líneas como mucho:
 *   · qué hay escrito HOY ahí (para saber qué se sustituye),
 *   · a cuántos niveles baja —o por qué no baja—,
 *   · cuántos entrenos ya puestos en el calendario salen de esta celda.
 * Ninguna de esas tres se calcula aquí: vienen de `getAdaptPreview` y de
 * `medirImpactoDeEscribirCelda`, las dos de LECTURA.
 *
 * ── NO SE ESCRIBE NADA POR ABRIR ────────────────────────────────────────────
 * Abrir, mirar y medir no tocan el catálogo. Lo único que escribe es
 * `upsertCatalogCell`, y solo cuando él pulsa Guardar. La medición vive en su
 * propia acción de lectura precisamente para que esto sea comprobable.
 *
 * ── QUIÉN GUARDA ────────────────────────────────────────────────────────────
 * `upsertCatalogCell` — la misma que la hoja del catálogo. No hay una segunda
 * ruta de escritura para la rejilla: dos caminos de guardado sobre la misma
 * celda es como se acaba arreglando el freno de pérdida en uno y no en el otro.
 * De ahí también `guardarAunquePierda`, que es quien enseña el número cuando
 * guardar reduciría lo que ya hay.
 *
 * ── LA VOZ ES DE TÚ ─────────────────────────────────────────────────────────
 * Quien mira esto ES el entrenador: «tu nivel», «tu entreno». Los COMENTARIOS
 * van en tercera persona, que los lee quien programa.
 */

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { NotationInput } from "@/components/library/notation-input";
import {
  adaptToAllLevels,
  getAdaptPreview,
  type AdaptPreviewData,
} from "@/app/(app)/library/adapt-levels-actions";
import {
  medirImpactoDeEscribirCelda,
  type ImpactoDeEscribirCelda,
} from "@/app/(app)/library/cell-edit-impact-actions";
import type { CoordenadaDeCelda } from "@/app/(app)/library/cell-matrix-actions";
import { upsertCatalogCell } from "@/app/(app)/library/catalog-cell-actions";
import { guardarAunquePierda } from "@/lib/library/guardar-aunque-pierda";

/** Cómo se llama cada disciplina cuando se escribe, no cuando se guarda. */
const NOMBRE_DISCIPLINA: Record<string, string> = {
  natacion: "Natación",
  ciclismo: "Ciclismo",
  carrera: "Carrera",
};

export interface CasillaParaEditar {
  /** Fila y columna, 1-indexadas. Solo sirven para dar identidad a lo abierto. */
  fila: number;
  col: number;
  /**
   * La notación de la casilla en su idioma (`7x200Z4`, `6x8'Z4`). Cadena vacía
   * cuando se abre un hueco: ahí no hay forma que proponer y escribe él.
   */
  notacion: string;
}

export interface EditorCasillaProps {
  abierto: boolean;
  onCerrar: () => void;
  /** La celda del catálogo donde se escribe (disciplina · zona · objetivo · nivel). */
  coordenada: CoordenadaDeCelda;
  casilla: CasillaParaEditar;
  /**
   * Lo que hay escrito HOY como entreno de esta celda en este nivel (el
   * peldaño 1). `null` si no hay. Se enseña para que se vea qué se sustituye:
   * es la mitad de la respuesta a «no sé qué pasa cuando cambio algo».
   */
  textoActual: string | null;
  /** Se ha guardado de verdad: quien monta esto tiene que releer. */
  onGuardado: () => void;
}

/** Lo que se ha podido medir antes de guardar. */
type EstadoMedida =
  | { fase: "midiendo" }
  | { fase: "medido"; impacto: ImpactoDeEscribirCelda; niveles: AdaptPreviewData | null; falloNiveles: string | null }
  | { fase: "fallo"; mensaje: string };

/** Lo que ha pasado DESPUÉS de guardar, cuando hace falta decir algo más. */
type Despues = { guardado: true; noBajo: boolean; mensajeBloqueo: string | null } | null;

export function EditorCasilla({
  abierto,
  onCerrar,
  coordenada,
  casilla,
  textoActual,
  onGuardado,
}: EditorCasillaProps) {
  const [texto, setTexto] = React.useState(casilla.notacion);
  const [medida, setMedida] = React.useState<EstadoMedida>({ fase: "midiendo" });
  const [guardando, setGuardando] = React.useState(false);
  const [despues, setDespues] = React.useState<Despues>(null);

  const blockId = coordenada.blockId;

  React.useEffect(() => {
    if (!abierto) return;
    let vivo = true;
    // Aquí NO se pone `medida` a «midiendo»: ya nace así, y un `setState`
    // síncrono dentro de un efecto dispara renders en cascada (mismo motivo por
    // el que el panel lleva el `para` dentro de su estado). La rejilla monta
    // este editor con `key` por casilla, así que cada apertura empieza limpia.
    // Las dos lecturas, a la vez. `getAdaptPreview` es de otro módulo a
    // propósito: el nivel en el que ancla la propagación lo sabe él y no se
    // vuelve a calcular aquí.
    Promise.all([
      medirImpactoDeEscribirCelda({ block_id: blockId }),
      getAdaptPreview({ block_id: blockId }),
    ])
      .then(([impactoRes, nivelesRes]) => {
        if (!vivo) return;
        if (!impactoRes.ok) {
          setMedida({ fase: "fallo", mensaje: impactoRes.error });
          return;
        }
        setMedida({
          fase: "medido",
          impacto: impactoRes.data,
          niveles: nivelesRes.ok ? nivelesRes.data : null,
          // Un fallo de lectura NUNCA se sirve como «no hay niveles».
          falloNiveles: nivelesRes.ok ? null : nivelesRes.error,
        });
      })
      .catch((err: unknown) => {
        if (!vivo) return;
        console.error("[EditorCasilla] fallo midiendo el impacto:", err);
        setMedida({
          fase: "fallo",
          mensaje: "No se ha podido mirar qué pasa al escribir aquí.",
        });
      });
    return () => {
      vivo = false;
    };
  }, [abierto, blockId]);

  /**
   * VER ANTES DE GUARDAR, y no solo poder verlo: mientras se mide, Guardar
   * espera. Es lo que separa «se le enseña el impacto» de «se le enseña si
   * llega a tiempo». Con la medida ya hecha manda ella; si la medida FALLÓ se
   * deja guardar, porque ya se le ha dicho que ha fallado y la decisión vuelve
   * a ser suya.
   */
  const puedeGuardar =
    texto.trim().length > 0 &&
    !guardando &&
    (medida.fase === "medido" ? medida.impacto.puedesEscribir : medida.fase === "fallo");

  async function guardar() {
    const limpio = texto.trim();
    if (!limpio) return;
    setGuardando(true);
    try {
      const res = await guardarAunquePierda((confirmar_perdida) =>
        upsertCatalogCell({
          discipline_code: coordenada.disciplina,
          zone_code: coordenada.zona,
          objective_code: coordenada.objetivo,
          level_n: coordenada.nivel,
          text: limpio,
          confirmar_perdida,
        }),
      );
      // `null` = ya ha contestado que no quiere perderlo. No se le riñe encima.
      if (!res) return;
      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      const familia = res.data?.family;
      if (familia) {
        toast.success(
          familia.levels_skipped > 0
            ? `Guardado en N${coordenada.nivel} · baja a ${familia.levels_written} niveles · ${familia.levels_skipped} fijados sin tocar`
            : `Guardado en N${coordenada.nivel} · baja a ${familia.levels_written} niveles`,
        );
      } else {
        toast.success(`Guardado en N${coordenada.nivel}`);
      }

      // SI EL TEXTO NO CAMBIA, MANDA LA GUARDADA: hay que decirlo.
      if (res.data?.aviso) toast.warning(res.data.aviso, { duration: 12000 });

      // La pantalla de detrás vuelve a leer SIEMPRE, haya bajado o no.
      onGuardado();

      // Se esperaba que bajara y no ha bajado: eso no se puede quedar en un
      // toast que desaparece. El diálogo se queda abierto con la salida.
      const esperabaBajar = esElNivelDelEntrenador(medida, coordenada.nivel);
      if (!familia && esperabaBajar) {
        setDespues({ guardado: true, noBajo: true, mensajeBloqueo: null });
        return;
      }
      onCerrar();
    } finally {
      setGuardando(false);
    }
  }

  /** «Bajar ahora» — el motor de siempre, disparado a mano. */
  async function bajarAhora() {
    setGuardando(true);
    try {
      const res = await adaptToAllLevels({ block_id: blockId });
      if (!res.ok) {
        // Sin regla calibrada no es un fallo: es una condición que él puede
        // resolver, y se dice EN la pantalla en vez de reventar con un toast.
        if (res.code === "no_scaling_rule") {
          setDespues({ guardado: true, noBajo: true, mensajeBloqueo: res.error });
          return;
        }
        toast.error(res.error);
        return;
      }
      toast.success(`Baja a ${res.data.family.levels_written} niveles`);
      onGuardado();
      onCerrar();
    } finally {
      setGuardando(false);
    }
  }

  const disciplina = NOMBRE_DISCIPLINA[coordenada.disciplina] ?? coordenada.disciplina;
  // Solo se enseña «ahora aquí pone» cuando de verdad va a cambiar algo.
  const sustituye =
    textoActual && textoActual.trim() && textoActual.trim() !== casilla.notacion.trim()
      ? textoActual.trim()
      : null;

  return (
    <Dialog open={abierto} onOpenChange={(v) => (v ? undefined : onCerrar())}>
      <DialogContent className="flex max-h-[90vh] w-full max-w-lg flex-col gap-3 overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-base">
            {coordenada.zona} · {coordenada.objetivoNombre} · N{coordenada.nivel}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {disciplina}. Lo que guardes aquí es el entreno de esta celda en N
            {coordenada.nivel}.
          </DialogDescription>
        </DialogHeader>

        {despues?.guardado ? (
          <YaGuardado
            nivel={coordenada.nivel}
            mensajeBloqueo={despues.mensajeBloqueo}
            trabajando={guardando}
            onBajar={() => void bajarAhora()}
            onCerrar={onCerrar}
          />
        ) : (
          <>
            {sustituye ? (
              <div className="rounded-md border bg-muted/30 px-2.5 py-2">
                <p className="text-xs text-muted-foreground">Ahora aquí pone</p>
                <code className="mt-0.5 block break-words font-mono text-xs leading-snug text-foreground">
                  {sustituye}
                </code>
              </div>
            ) : null}

            <NotationInput
              value={texto}
              onChange={setTexto}
              disciplineCode={coordenada.disciplina}
              rows={3}
              ariaLabel="Entreno de esta celda"
            />

            <QuePasaAlGuardar medida={medida} nivel={coordenada.nivel} />

            <DialogFooter>
              <Button variant="ghost" size="sm" onClick={onCerrar} disabled={guardando}>
                Cancelar
              </Button>
              <Button size="sm" onClick={() => void guardar()} disabled={!puedeGuardar}>
                {guardando ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                ) : null}
                {guardando ? "Guardando…" : "Guardar"}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */
/* Qué pasa al guardar — lo medido, en dos o tres líneas                       */
/* -------------------------------------------------------------------------- */

/** ¿El nivel de la celda es el nivel del entrenador (del que baja todo)? */
function esElNivelDelEntrenador(medida: EstadoMedida, nivel: number): boolean {
  if (medida.fase !== "medido") return false;
  return medida.niveles?.anchor_level === nivel;
}

function QuePasaAlGuardar({ medida, nivel }: { medida: EstadoMedida; nivel: number }) {
  if (medida.fase === "midiendo") {
    return (
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
        <Loader2 className="size-3 animate-spin" aria-hidden />
        Mirando a qué afecta…
      </p>
    );
  }

  if (medida.fase === "fallo") {
    return (
      <p className="rounded-md border border-amber-500/40 bg-amber-500/5 px-2.5 py-2 text-xs leading-snug text-amber-700 dark:text-amber-500">
        {medida.mensaje}
      </p>
    );
  }

  const { impacto, niveles, falloNiveles } = medida;

  if (!impacto.puedesEscribir) {
    return (
      <p className="rounded-md border border-amber-500/40 bg-amber-500/5 px-2.5 py-2 text-xs leading-snug text-amber-700 dark:text-amber-500">
        {impacto.motivo ?? "Aquí no se puede escribir."}
      </p>
    );
  }

  const lineas: string[] = [];

  /* ── A cuántos niveles llega ──────────────────────────────────────────── */
  if (falloNiveles) {
    lineas.push(`No se ha podido mirar los otros niveles: ${falloNiveles}`);
  } else if (niveles && niveles.anchor_level === nivel) {
    if (impacto.sabeBajarDeNivel) {
      const bajan = niveles.levels.filter((l) => !l.is_anchor && !l.locked).length;
      const fijados = niveles.levels.filter((l) => !l.is_anchor && l.locked).length;
      lineas.push(
        `Baja a los otros ${bajan} niveles.` +
          (fijados > 0 ? ` ${fijados} están fijados y no se tocan.` : ""),
      );
      if (niveles.pending_deletions.length > 0) {
        const n = niveles.pending_deletions.length;
        lineas.push(
          `Al bajar desaparece${n === 1 ? "" : "n"} ${n} peldaño${n === 1 ? "" : "s"} de otros niveles.`,
        );
      }
    } else {
      lineas.push(
        `Se queda en N${nivel}: todavía no está dicho cuánto cambia este entreno de un nivel al siguiente.`,
      );
    }
  } else if (niveles) {
    lineas.push(
      `Se guarda solo en N${nivel}, y N${nivel} deja de seguir a tu N${niveles.anchor_level}.`,
    );
  }

  /* ── A quién le cambia el entreno ─────────────────────────────────────── */
  if (impacto.enElCalendario === null) {
    lineas.push("No se ha podido mirar el calendario.");
  } else {
    const bajaTambien = Boolean(niveles && niveles.anchor_level === nivel && impacto.sabeBajarDeNivel);
    const total =
      impacto.enElCalendario + (bajaTambien ? (impacto.enElCalendarioOtrosNiveles ?? 0) : 0);
    if (total === 0) {
      lineas.push("Nadie lo tiene puesto todavía en el calendario.");
    } else {
      lineas.push(
        `${total} entreno${total === 1 ? "" : "s"} ya puesto${total === 1 ? "" : "s"} en el calendario sale${total === 1 ? "" : "n"} de aquí` +
          (impacto.proximaFecha ? `; el más próximo, el ${fecha(impacto.proximaFecha)}.` : "."),
      );
    }
  }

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

/** `2026-08-21` → `21 ago`. En castellano y corto. */
function fecha(iso: string): string {
  const [a, m, d] = iso.split("-").map((n) => Number.parseInt(n, 10));
  if (!a || !m || !d) return iso;
  return new Date(Date.UTC(a, m - 1, d)).toLocaleDateString("es-ES", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/* -------------------------------------------------------------------------- */
/* Guardado, pero no ha bajado — la salida, no un toast que se va              */
/* -------------------------------------------------------------------------- */

function YaGuardado({
  nivel,
  mensajeBloqueo,
  trabajando,
  onBajar,
  onCerrar,
}: {
  nivel: number;
  mensajeBloqueo: string | null;
  trabajando: boolean;
  onBajar: () => void;
  onCerrar: () => void;
}) {
  return (
    <>
      <div className="rounded-md border bg-muted/20 px-2.5 py-2">
        <p className="text-xs font-medium text-foreground">
          Guardado en N{nivel}, pero no ha bajado a los demás niveles.
        </p>
        {mensajeBloqueo ? (
          <p className="mt-1 text-xs leading-snug text-muted-foreground">{mensajeBloqueo}</p>
        ) : null}
      </div>
      <DialogFooter>
        <Button variant="ghost" size="sm" onClick={onCerrar} disabled={trabajando}>
          Cerrar
        </Button>
        {mensajeBloqueo ? null : (
          <Button size="sm" onClick={onBajar} disabled={trabajando}>
            {trabajando ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
            {trabajando ? "Bajando…" : "Bajar ahora"}
          </Button>
        )}
      </DialogFooter>
    </>
  );
}
