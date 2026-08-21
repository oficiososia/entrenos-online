"use client";

/**
 * CRECER LA REJILLA: el cartel que se ve ANTES de escribir nada.
 *
 * ── Qué encargo cierra ──────────────────────────────────────────────────────
 * *«Ver dónde está el botón de generar una nueva columna o progresar esta fila,
 * que conecten con los motores generadores. Es dar funcionalidad de verdad al
 * tema.»* (él, 2026-08-20)
 *
 * Los BOTONES viven en la rejilla (`cell-matrix-panel.tsx`), cada uno en el
 * sitio por donde la rejilla crece. Aquí vive lo que pasa al pulsarlos.
 *
 * ── TRES PANTALLAS, Y LAS DOS PRIMERAS NO ESCRIBEN NADA ─────────────────────
 *   1. EL PLAN — qué casillas se van a pedir, cuáles no y por qué, y cuántos
 *      sitios quedan en la celda. Sale de `planDeCrecimiento`, que ni llama al
 *      modelo ni toca el catálogo: se puede abrir, leer y cerrar sin que pase
 *      nada ni se gaste un token.
 *   2. LA PROPUESTA — lo que ha escrito el motor, casilla por casilla, con lo
 *      que no ha pasado la verificación marcado y dicho. Sigue sin escribirse
 *      nada. Aquí se desmarca lo que no convenza.
 *   3. LO ESCRITO — qué peldaños han entrado y con qué número, que es
 *      exactamente lo que hay que borrar para deshacerlo.
 *
 * ── EL TONO DEL CARTEL ─────────────────────────────────────────────────────
 * El de `/library/reparto`, que dice lo que va a pasar con su cifra delante y
 * termina diciendo cómo se deshace. Nada de «¿seguro?»: la pregunta no informa,
 * la frase sí.
 *
 * ── LA VOZ ES DE TÚ ────────────────────────────────────────────────────────
 * Quien mira esto es el entrenador: «tu celda», «lo tuyo no se toca». Los
 * comentarios van en tercera persona, que los lee quien programa.
 */

import * as React from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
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
import {
  escribirCrecimiento,
  planDeCrecimiento,
  proponerCrecimiento,
  rechazarForma,
  type CrecimientoPropuesto,
  type PlanDeCrecimiento,
} from "@/app/(app)/library/cell-matrix-write-actions";
import { notacionDeVolumen } from "@/lib/workouts/cell-matrix";

/**
 * QUÉ CRECIMIENTO SE ESTÁ MIRANDO. Es la misma forma que aceptan las tres
 * acciones, a propósito: el cliente no traduce nada — manda lo que pulsó y el
 * servidor resuelve contra la base cuáles son las casillas.
 */
export type PeticionDeCrecimiento =
  | { modo: "columna"; sentido: "arriba" | "abajo" }
  | { modo: "fila"; fila: number };

/**
 * LO QUE DE VERDAD SE MANDA AL SERVIDOR: lo que se pulsó en la rejilla, más la
 * dosis que puede haber escrito él aquí dentro.
 *
 * ── Por qué es un tipo APARTE y no una variante más de `PeticionDeCrecimiento`
 * Porque `PeticionDeCrecimiento` es el contrato con la REJILLA, y la rejilla no
 * sabe —ni tiene por qué— que existe una caja de dosis: los botones que pinta
 * son «otra columna arriba», «otra abajo» y «progresar esta fila». Meter la
 * variante en el tipo compartido obliga a la rejilla a estrechar un caso que
 * nunca va a construir. La dosis a mano NACE aquí y muere aquí.
 *
 * *«Y si yo luego entreno y le digo "oye, pues hazme una columna más", que la
 * haga.»* (él, 2026-08-21)
 */
type PeticionQueSeManda =
  | PeticionDeCrecimiento
  | { modo: "columna_a_mano"; volumenes: number[] };

interface Props {
  /** El peldaño del que nace la rejilla. Es la coordenada de la celda. */
  workoutId: number;
  peticion: PeticionDeCrecimiento;
  onCerrar: () => void;
  /** Se ha escrito de verdad: quien monta esto tiene que releer. */
  onEscrito: () => void;
}

type EstadoPlan =
  | { fase: "cargando" }
  | { fase: "fallo"; mensaje: string }
  | { fase: "listo"; plan: PlanDeCrecimiento };

type EstadoPropuesta =
  | { fase: "sin_pedir" }
  | { fase: "generando" }
  | { fase: "fallo"; mensaje: string }
  | { fase: "listo"; propuesta: CrecimientoPropuesto };

/** `1:3` — identifica una casilla dentro del cartel. No se enseña. */
const clave = (c: { fila: number; col: number }) => `${c.fila}:${c.col}`;

export function CrecerRejillaDialog({ workoutId, peticion, onCerrar, onEscrito }: Props) {
  const [plan, setPlan] = React.useState<EstadoPlan>({ fase: "cargando" });
  const [propuesta, setPropuesta] = React.useState<EstadoPropuesta>({ fase: "sin_pedir" });
  /**
   * LAS CASILLAS QUE SE VAN A PEDIR. Se llena en cuanto llega el plan.
   *
   * Sale marcado todo lo que CABE: si la celda tiene un solo sitio libre y la
   * fila propone tres casillas, se marca una y él cambia cuál. Marcar las tres
   * sería ofrecer un botón que ya se sabe que va a fallar al generar.
   */
  const [delPlan, setDelPlan] = React.useState<Set<string>>(new Set());
  /** Las casillas marcadas para escribir. Se llena cuando llega la propuesta. */
  const [marcadas, setMarcadas] = React.useState<Set<string>>(new Set());
  const [escribiendo, setEscribiendo] = React.useState(false);
  /** El texto que se esta rechazando ahora mismo. `null` = ninguno. */
  const [rechazando, setRechazando] = React.useState<string | null>(null);
  /**
   * LAS DOSIS QUE HA ESCRITO ÉL, ya en números. `null` = no ha escrito ninguna
   * y manda el sentido con el que se abrió el cartel.
   */
  const [aMano, setAMano] = React.useState<number[] | null>(null);

  /**
   * LA PETICIÓN QUE DE VERDAD SE MANDA. Si él ha escrito una dosis, esa manda
   * sobre el sentido con el que se pulsó — es más concreta.
   */
  const peticionEfectiva: PeticionQueSeManda =
    aMano !== null && aMano.length > 0 ? { modo: "columna_a_mano", volumenes: aMano } : peticion;

  /**
   * QUÉ CRECIMIENTO ES, en una cadena estable. `peticion` es un objeto nuevo en
   * cada render del padre; lo que identifica esta petición son sus campos. Las
   * dosis escritas a mano entran en la identidad: cambiarlas es pedir OTRO
   * crecimiento, y el plan tiene que volver a calcularse.
   */
  const quePide =
    peticionEfectiva.modo === "fila"
      ? `fila:${peticionEfectiva.fila}`
      : peticionEfectiva.modo === "columna_a_mano"
        ? `mano:${peticionEfectiva.volumenes.join(",")}`
        : `col:${peticionEfectiva.sentido}`;

  React.useEffect(() => {
    let vivo = true;
    // NO se hace `setPlan({fase:"cargando"})` aquí: el estado ya nace así y el
    // componente se monta de nuevo por cada petición (quien lo pinta le pone
    // una `key` con el crecimiento). Un `setState` síncrono dentro del efecto
    // dispara renders en cascada — es la misma cura que ya lleva el panel.
    planDeCrecimiento({ workout_id: workoutId, ...peticionEfectiva })
      .then((res) => {
        if (!vivo) return;
        setPlan(res.ok ? { fase: "listo", plan: res.data } : { fase: "fallo", mensaje: res.error });
        if (res.ok) {
          setDelPlan(new Set(res.data.casillas.slice(0, res.data.plazasLibres).map(clave)));
        }
      })
      .catch((err: unknown) => {
        if (!vivo) return;
        // «La consulta falló» NUNCA se sirve como «no hay casillas».
        console.error("[CrecerRejillaDialog] fallo pidiendo el plan:", err);
        setPlan({ fase: "fallo", mensaje: "No se ha podido calcular qué casillas harían falta." });
      });
    return () => {
      vivo = false;
    };
    // `peticion` va fuera de las dependencias a propósito: su IDENTIDAD es
    // `quePide`, y meter el objeto volvería a pedir el plan en cada render del
    // padre — una llamada por render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workoutId, quePide]);

  async function generar() {
    setPropuesta({ fase: "generando" });
    try {
      const res = await proponerCrecimiento({
        workout_id: workoutId,
        ...peticionEfectiva,
        solo: [...delPlan].map((k) => {
          const [fila, col] = k.split(":");
          return { fila: Number(fila), col: Number(col) };
        }),
      });
      if (!res.ok) {
        setPropuesta({ fase: "fallo", mensaje: res.error });
        return;
      }
      setPropuesta({ fase: "listo", propuesta: res.data });
      // Marcadas de salida SOLO las que pasan la verificación. Una casilla con
      // una violación no se puede escribir aunque él la marque —la acción la
      // vuelve a rechazar—, así que ofrecerla marcada sería ofrecer un botón
      // que ya se sabe que no funciona.
      setMarcadas(
        new Set(res.data.casillas.filter((c) => c.violaciones.length === 0).map(clave)),
      );
    } catch (err: unknown) {
      console.error("[CrecerRejillaDialog] fallo generando:", err);
      setPropuesta({ fase: "fallo", mensaje: "El generador no ha respondido. Inténtalo otra vez." });
    }
  }

  /**
   * RECHAZAR UNA FORMA. Se quita de la lista al instante para que no se pueda
   * escribir por error, y el aviso dice hasta donde llega el veto: toda la
   * celda, no esta casilla.
   */
  async function rechazar(texto: string) {
    setRechazando(texto);
    try {
      const res = await rechazarForma({ workout_id: workoutId, texto });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (propuesta.fase === "listo") {
        const quedan = propuesta.propuesta.casillas.filter((c) => c.texto !== texto);
        setPropuesta({
          fase: "listo",
          propuesta: { ...propuesta.propuesta, casillas: quedan },
        });
        setMarcadas((antes) => {
          const ahora = new Set(antes);
          for (const c of propuesta.propuesta.casillas) {
            if (c.texto === texto) ahora.delete(clave(c));
          }
          return ahora;
        });
      }
      toast.success(res.data.alcance);
    } catch (err: unknown) {
      console.error("[CrecerRejillaDialog] fallo rechazando la forma:", err);
      toast.error("No se ha podido guardar el rechazo.");
    } finally {
      setRechazando(null);
    }
  }

  async function escribir() {
    if (propuesta.fase !== "listo") return;
    const aEscribir = propuesta.propuesta.casillas.filter(
      (c) => c.violaciones.length === 0 && marcadas.has(clave(c)),
    );
    if (aEscribir.length === 0) return;
    setEscribiendo(true);
    try {
      const res = await escribirCrecimiento({
        workout_id: workoutId,
        ...peticionEfectiva,
        casillas: aEscribir.map((c) => ({ fila: c.fila, col: c.col, texto: c.texto })),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const { escritas, peldanos, rechazadas } = res.data;
      // LO QUE NO ENTRÓ SE DICE. Un «5 escritos» cuando se pidieron 7 es un
      // dato parcial servido como si fuera el dato.
      toast.success(
        `${escritas} ${escritas === 1 ? "peldaño escrito" : "peldaños escritos"}: ` +
          `${peldanos.map((p) => p.variation_index).join(", ")}` +
          (rechazadas.length > 0
            ? `. ${rechazadas.length} no ha${rechazadas.length === 1 ? "" : "n"} pasado la comprobación de última hora: ${rechazadas[0]!.violaciones[0]}`
            : ""),
      );
      onEscrito();
      onCerrar();
    } catch (err: unknown) {
      console.error("[CrecerRejillaDialog] fallo escribiendo:", err);
      toast.error("No se ha podido escribir. No se ha guardado nada.");
    } finally {
      setEscribiendo(false);
    }
  }

  return (
    <Dialog open onOpenChange={(abierto) => (!abierto ? onCerrar() : undefined)}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {plan.fase === "listo" ? plan.plan.titulo : "Crecer la rejilla"}
          </DialogTitle>
          <DialogDescription>
            {propuesta.fase === "listo"
              ? "Esto es lo que ha escrito el generador. Todavía no se ha guardado nada."
              : "Nada de esto se escribe hasta que lo digas."}
          </DialogDescription>
        </DialogHeader>

        {plan.fase === "cargando" ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
            Mirando qué casillas harían falta…
          </p>
        ) : null}

        {plan.fase === "fallo" ? <Aviso mensaje={plan.mensaje} /> : null}

        {/* LA CAJA DE DOSIS. Solo en el eje de volumen: en el modo fila no se
            estrena dosis, y ofrecerla ahí sería un mando que no hace nada. */}
        {peticion.modo !== "fila" && propuesta.fase !== "listo" ? (
          <CajaDeDosis
            unidad={plan.fase === "listo" ? plan.plan.unidad : "m"}
            aMano={aMano}
            onPedir={(volumenes) => {
              setAMano(volumenes === null || volumenes.length === 0 ? null : volumenes);
              // La propuesta anterior era de OTRA dosis: dejarla en pantalla
              // sería enseñar casillas de una columna que ya no se está pidiendo.
              setPropuesta({ fase: "sin_pedir" });
              setMarcadas(new Set());
            }}
          />
        ) : null}

        {plan.fase === "listo" && propuesta.fase !== "listo" ? (
          <ElPlan
            plan={plan.plan}
            marcadas={delPlan}
            onMarcar={(k, v) =>
              setDelPlan((antes) => {
                const ahora = new Set(antes);
                if (v) ahora.add(k);
                else ahora.delete(k);
                return ahora;
              })
            }
          />
        ) : null}

        {propuesta.fase === "generando" ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
            El generador está componiendo cada casilla con tus piezas y tus salidas…
          </p>
        ) : null}

        {propuesta.fase === "fallo" ? <Aviso mensaje={propuesta.mensaje} /> : null}

        {propuesta.fase === "listo" && plan.fase === "listo" ? (
          <LaPropuesta
            propuesta={propuesta.propuesta}
            rechazando={rechazando}
            onRechazar={(texto) => void rechazar(texto)}
            marcadas={marcadas}
            onMarcar={(k, v) =>
              setMarcadas((antes) => {
                const ahora = new Set(antes);
                if (v) ahora.add(k);
                else ahora.delete(k);
                return ahora;
              })
            }
          />
        ) : null}

        <Pie
          plan={plan}
          propuesta={propuesta}
          marcadas={propuesta.fase === "listo" ? marcadas : delPlan}
          escribiendo={escribiendo}
          onCerrar={onCerrar}
          onGenerar={() => void generar()}
          onEscribir={() => void escribir()}
        />
      </DialogContent>
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */

function Aviso({ mensaje }: { mensaje: string }) {
  return (
    <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">
      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <span className="leading-snug">{mensaje}</span>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* LA CAJA DE DOSIS — «hazme una columna más», y la dosis la pones tú          */
/* -------------------------------------------------------------------------- */

/**
 * DONDE ÉL ESCRIBE LA DOSIS.
 *
 * Hasta hoy la dosis de una columna nueva la elegía siempre el motor y él solo
 * podía pulsar una flecha arriba o abajo. El parámetro que lo permite
 * (`dosisExtra`) existía desde el principio y admite cuatro dosis; **lo que no
 * existía era la manera de escribirlo**.
 *
 * No valida nada por su cuenta: convierte el texto en números y los manda. Quién
 * dice si una dosis vale es el servidor, contra la rejilla (`dosisAMano`), y
 * contesta con el motivo. Validar aquí sería tener dos criterios para la misma
 * regla, que es como el cartel y la escritura acaban discrepando sin que se vea.
 */
function CajaDeDosis({
  unidad,
  aMano,
  onPedir,
}: {
  unidad: "m" | "s";
  aMano: number[] | null;
  onPedir: (volumenes: number[] | null) => void;
}) {
  const [texto, setTexto] = React.useState("");

  const numeros = texto
    .split(/[\s,;+]+/)
    .map((t) => Number(t.replace(",", ".")))
    .filter((n) => Number.isFinite(n) && n > 0);

  return (
    <div className="space-y-1.5 rounded-md border border-border/60 bg-muted/30 px-3 py-2.5">
      <label htmlFor="dosis-a-mano" className="block text-xs font-medium text-foreground">
        ¿Qué dosis quieres? {unidad === "m" ? "En metros" : "En segundos"}, o déjalo en blanco y la
        pone el motor.
      </label>
      <div className="flex items-center gap-2">
        <input
          id="dosis-a-mano"
          type="text"
          inputMode="numeric"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && numeros.length > 0) {
              e.preventDefault();
              onPedir(numeros);
            }
          }}
          placeholder={unidad === "m" ? "1200" : "2400"}
          className="h-8 w-40 rounded-md border border-input bg-background px-2 font-mono text-sm tabular-nums"
        />
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={numeros.length === 0}
          onClick={() => onPedir(numeros)}
        >
          Pedir esta dosis
        </Button>
        {aMano !== null ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setTexto("");
              onPedir(null);
            }}
          >
            Volver a la del motor
          </Button>
        ) : null}
      </div>
      <p className="text-xs leading-snug text-muted-foreground">
        {aMano !== null
          ? `Estás pidiendo ${aMano.map((v) => notacionDeVolumen(v, unidad)).join(" · ")}.`
          : "Puedes escribir hasta cuatro, separadas por espacios."}
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 1. EL PLAN — antes de gastar un token                                      */
/* -------------------------------------------------------------------------- */

function ElPlan({
  plan,
  marcadas,
  onMarcar,
}: {
  plan: PlanDeCrecimiento;
  marcadas: Set<string>;
  onMarcar: (clave: string, valor: boolean) => void;
}) {
  const u = plan.unidad;
  const n = marcadas.size;
  const noCaben = plan.casillas.length > plan.plazasLibres;

  return (
    <div className="space-y-3 text-sm">
      {plan.casillas.length === 0 ? (
        <p className="leading-snug text-foreground">
          Aquí no hay ninguna casilla que escribir: o ya tienes un entreno en cada una, o la rejilla
          no propone forma en ninguna.
        </p>
      ) : (
        <>
          <p className="leading-snug text-foreground">
            Se le van a pedir al generador{" "}
            <span className="font-medium tabular-nums">{n}</span>{" "}
            {n === 1 ? "casilla" : "casillas"}. La forma la compone él con tus piezas y tus salidas de
            esta celda; el volumen y la fila se verifican y no se negocian.
          </p>
          {/* NO CABEN TODAS. Se dice con las dos cifras y elige él: la
              alternativa era ofrecer las tres y que el botón fallara después. */}
          {noCaben ? (
            <p className="leading-snug text-amber-700 dark:text-amber-500">
              La rejilla propone {plan.casillas.length} y en esta celda{" "}
              {plan.plazasLibres === 1 ? "queda" : "quedan"} {plan.plazasLibres}{" "}
              {plan.plazasLibres === 1 ? "sitio" : "sitios"}: elige cuáles.
            </p>
          ) : null}
          <ul className="space-y-0.5">
            {plan.casillas.map((c) => {
              const k = clave(c);
              return (
                <li key={k} className="flex items-baseline gap-2 text-xs">
                  <input
                    type="checkbox"
                    className="size-3.5 accent-primary"
                    checked={marcadas.has(k)}
                    onChange={(e) => onMarcar(k, e.target.checked)}
                    aria-label={`Pedir ${c.notacion}`}
                  />
                  <code className="font-mono font-medium text-foreground">{c.notacion}</code>
                  <span className="tabular-nums text-muted-foreground">
                    {notacionDeVolumen(c.volumen, u)}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <FueraDelPlan fuera={plan.fuera} />

      {plan.avisosDeLaDosis.length > 0 ? (
        <ul className="space-y-1">
          {plan.avisosDeLaDosis.map((a) => (
            <li key={a} className="text-xs leading-snug text-muted-foreground">
              {a}
            </li>
          ))}
        </ul>
      ) : null}

      <LaEspina peldanos={plan.peldanosActuales} libres={plan.plazasLibres} />
    </div>
  );
}

/**
 * LAS QUE NO ENTRAN, CON SU MOTIVO. Van con las que sí a propósito: una columna
 * de la que se dice «5 casillas» sin decir que otras 2 se han caído es un dato
 * parcial servido como si fuera el dato.
 */
function FueraDelPlan({ fuera }: { fuera: Array<{ fila: number; col: number; motivo: string }> }) {
  if (fuera.length === 0) return null;
  return (
    <div>
      <p className="text-xs font-medium text-muted-foreground">
        {fuera.length === 1 ? "1 casilla no entra" : `${fuera.length} casillas no entran`}
      </p>
      <ul className="mt-0.5 space-y-0.5">
        {fuera.map((f) => (
          <li key={clave(f)} className="text-xs leading-snug text-muted-foreground">
            {f.motivo}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * CUÁNTO SITIO QUEDA EN LA CELDA. Se dice siempre, también cuando sobra: es el
 * número que decide si el próximo crecimiento va a poder existir, y es doctrina
 * de la base de datos, no de la rejilla.
 */
function LaEspina({ peldanos, libres }: { peldanos: number; libres: number }) {
  return (
    <p className="text-xs leading-snug text-muted-foreground">
      Esta celda tiene <span className="tabular-nums text-foreground">{peldanos}</span>{" "}
      {peldanos === 1 ? "peldaño" : "peldaños"} y {libres === 1 ? "cabe" : "caben"}{" "}
      <span className="tabular-nums text-foreground">{libres}</span> más.
    </p>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. LA PROPUESTA — lo que ha escrito el motor                               */
/* -------------------------------------------------------------------------- */

function LaPropuesta({
  propuesta,
  marcadas,
  onMarcar,
  onRechazar,
  rechazando,
}: {
  propuesta: CrecimientoPropuesto;
  marcadas: Set<string>;
  onMarcar: (clave: string, valor: boolean) => void;
  /** Ha pulsado «no me la propongas más» en una casilla. */
  onRechazar: (texto: string) => void;
  /** La casilla que se está rechazando ahora mismo, para no pulsar dos veces. */
  rechazando: string | null;
}) {
  const u = propuesta.unidad;
  const buenas = propuesta.casillas.filter((c) => c.violaciones.length === 0);
  const malas = propuesta.casillas.filter((c) => c.violaciones.length > 0);

  return (
    <div className="space-y-3 text-sm">
      {/* CON QUÉ SE HA PEDIDO ESTA TANDA. Hoy: de dónde sale el reparto de
          series enganchadas cuando no sale de esta celda, y si los vetos no se
          han podido leer. Va ARRIBA porque cambia cómo se lee lo de abajo. */}
      {propuesta.avisos.length > 0 ? (
        <ul className="space-y-1 rounded-md border border-border/60 bg-muted/30 px-3 py-2">
          {propuesta.avisos.map((a) => (
            <li key={a} className="text-xs leading-snug text-muted-foreground">
              {a}
            </li>
          ))}
        </ul>
      ) : null}

      <ul className="space-y-1.5">
        {buenas.map((c) => {
          const k = clave(c);
          return (
            <li key={k} className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-primary"
                checked={marcadas.has(k)}
                onChange={(e) => onMarcar(k, e.target.checked)}
                aria-label={`Escribir ${c.texto}`}
              />
              <span className="min-w-0 flex-1">
                <code className="block break-words font-mono text-xs font-medium leading-snug text-foreground">
                  {c.texto}
                </code>
                <span className="block text-xs leading-snug text-muted-foreground">
                  <span className="tabular-nums">{notacionDeVolumen(c.volumen, u)}</span>
                  {c.forma ? ` · forma pedida ${c.forma}` : ""}
                </span>
                {/* AVISOS: no rechazan. Hoy solo sale el piso de descanso cuando
                    su propio entreno de esta celda también lo incumple — lo que
                    está en cuestión ahí es el parámetro, no la casilla. */}
                {c.avisos.map((a) => (
                  <span key={a} className="block text-xs leading-snug text-muted-foreground">
                    {a}
                  </span>
                ))}
                {/* RECHAZAR LA FORMA. Desmarcar la casilla la deja fuera de ESTA
                    tanda y se olvida al cerrar; esto la veta en toda la celda y
                    se queda. Son dos cosas distintas y por eso son dos mandos
                    distintos. El botón dice lo que hace y hasta dónde llega. */}
                <button
                  type="button"
                  onClick={() => onRechazar(c.texto)}
                  disabled={rechazando !== null}
                  title="No vuelve a proponerse en ninguna columna de esta celda. No borra nada: esta casilla todavía no está escrita."
                  className="mt-0.5 cursor-pointer rounded-sm text-xs leading-snug text-muted-foreground underline underline-offset-2 hover:text-destructive focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {rechazando === c.texto ? "Rechazando…" : "Esta forma no me la propongas más"}
                </button>
              </span>
            </li>
          );
        })}
      </ul>

      {/* LO QUE NO PASA LA VERIFICACIÓN SE ENSEÑA, NO SE ESCONDE. Sin esto, «el
          generador ha escrito 3 de 5» sería un número sin explicación — y con
          las violaciones delante él puede ver si el que está mal es el motor o
          el parámetro. */}
      {malas.length > 0 ? (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-2">
          <p className="text-xs font-medium text-amber-700 dark:text-amber-500">
            {malas.length === 1
              ? "1 casilla no se puede escribir"
              : `${malas.length} casillas no se pueden escribir`}
          </p>
          <ul className="mt-1 space-y-1">
            {malas.map((c) => (
              <li key={clave(c)} className="text-xs leading-snug text-muted-foreground">
                <code className="font-mono text-foreground">{c.texto}</code> — {c.violaciones[0]}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {propuesta.faltantes > 0 ? (
        <p className="text-xs leading-snug text-muted-foreground">
          {propuesta.faltantes === 1
            ? "1 casilla que se pidió no ha vuelto del generador."
            : `${propuesta.faltantes} casillas que se pidieron no han vuelto del generador.`}
        </p>
      ) : null}

      {/* EL CRITERIO DEL MOTOR, PLEGADO. No es un adorno —dice con qué regla ha
          puesto cada recupero, y es lo que él juzga— pero son párrafos: abierto
          empujaba el cartel y el botón de escribir fuera de la pantalla, que es
          justo lo que él cortó en la rejilla. A un clic, y no antes. */}
      {propuesta.rationale ? (
        <details className="group">
          <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">
            Con qué criterio ha puesto el recupero
          </summary>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {propuesta.rationale}
          </p>
        </details>
      ) : null}

      <FueraDelPlan fuera={propuesta.fuera} />
      <LaEspina peldanos={propuesta.peldanosActuales} libres={propuesta.plazasLibres} />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* El pie: el cartel de verdad va aquí, pegado al botón que escribe            */
/* -------------------------------------------------------------------------- */

function Pie({
  plan,
  propuesta,
  marcadas,
  escribiendo,
  onCerrar,
  onGenerar,
  onEscribir,
}: {
  plan: EstadoPlan;
  propuesta: EstadoPropuesta;
  marcadas: Set<string>;
  escribiendo: boolean;
  onCerrar: () => void;
  onGenerar: () => void;
  onEscribir: () => void;
}) {
  // ── PANTALLA 2: escribir ──────────────────────────────────────────────────
  if (propuesta.fase === "listo") {
    const cuantas = propuesta.propuesta.casillas.filter(
      (c) => c.violaciones.length === 0 && marcadas.has(clave(c)),
    ).length;
    const desde = propuesta.propuesta.peldanosActuales;
    return (
      <div className="space-y-3">
        {/* EL CARTEL. Dice lo que va a pasar con la cifra delante, qué NO toca,
            y cómo se deshace — el orden de `/library/reparto`. */}
        <p className="text-xs leading-relaxed text-muted-foreground">
          {cuantas === 0 ? (
            "No has marcado ninguna: no se va a escribir nada."
          ) : (
            <>
              Se escriben{" "}
              <span className="font-medium tabular-nums text-foreground">{cuantas}</span>{" "}
              {cuantas === 1 ? "peldaño nuevo" : "peldaños nuevos"} en esta celda del catálogo
              compartido, del{" "}
              <span className="tabular-nums text-foreground">{desde + 1}</span> al{" "}
              <span className="tabular-nums text-foreground">{desde + cuantas}</span>. No se toca
              ninguno de los que ya tienes, ni la ficha del bloque, ni los demás niveles. Para
              deshacerlo tendrías que borrar esos peldaños uno a uno.
            </>
          )}
        </p>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCerrar} disabled={escribiendo}>
            Cancelar
          </Button>
          <Button type="button" onClick={onEscribir} disabled={cuantas === 0 || escribiendo}>
            {escribiendo ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {escribiendo
              ? "Escribiendo…"
              : cuantas === 1
                ? "Sí, escribir el peldaño"
                : `Sí, escribir los ${cuantas} peldaños`}
          </Button>
        </DialogFooter>
      </div>
    );
  }

  // ── PANTALLA 1: generar ───────────────────────────────────────────────────
  const hayPlan = plan.fase === "listo" && plan.plan.casillas.length > 0;
  const libresDelPlan = plan.fase === "listo" ? plan.plan.plazasLibres : 0;
  const cuantas = marcadas.size;
  const sobran = cuantas > libresDelPlan;
  const puedeGenerar = hayPlan && cuantas > 0 && !sobran && propuesta.fase !== "generando";
  return (
    <div className="space-y-3">
      {hayPlan ? (
        <p className="text-xs leading-relaxed text-muted-foreground">
          {sobran
            ? `Has marcado ${cuantas} y en esta celda solo quedan ${libresDelPlan}: desmarca alguna.`
            : cuantas === 0
              ? "No has marcado ninguna: no hay nada que pedir."
              : "Generar no escribe nada en el catálogo: pide los textos, los verifica y te los enseña aquí."}
        </p>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCerrar}>
          {hayPlan ? "Cancelar" : "Cerrar"}
        </Button>
        {hayPlan ? (
          <Button type="button" onClick={onGenerar} disabled={!puedeGenerar}>
            {propuesta.fase === "generando" ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : null}
            {propuesta.fase === "generando"
              ? "Generando…"
              : cuantas === 1
                ? "Generar la casilla"
                : `Generar las ${cuantas} casillas`}
          </Button>
        ) : null}
      </DialogFooter>
    </div>
  );
}
