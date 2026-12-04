/**
 * scripts/guia-carrera/crear-guia.ts — GENERAR LA VERSIÓN YA ABIERTA DE UNA
 * GUÍA sin la sesión del entrenador (MOTOR-UNICO.md): rellena la versión que
 * `informe_version_abrir` dejó `generando` con el MISMO motor que «Generar» en
 * Competiciones (`rellenarConEstructura`, motor/servidor.ts) y con la IA
 * (`DEPENDENCIAS`: el redactor de `race_report_prose`, el tope diario de
 * `redactorConTope` y el gasto a `ai_usage` del entrenador dueño). Con
 * `--apply` guarda con el secreto `preparar_carrera` (`PREPARAR_CARRERA_DB_SECRET`),
 * como «al recibir» (motor/al-recibir.ts). Después pasa la validación ENTERA
 * de aprobar (`validacionFinal`, con las enmiendas vigentes) y la enseña.
 *
 * NO CREA el expediente ni abre la versión: `informe_carrera_lanzar` e
 * `informe_version_abrir` exigen la sesión del entrenador (`auth.uid()`), y eso
 * lo hace el entrenador en la app (o quien él autorice). NO aprueba ni entrega:
 * la guía queda en BORRADOR para que la apruebe el entrenador en
 * `/competiciones/<id>`. Para verla antes: `generar.ts --informe=<id> --borrador`.
 *
 * Por defecto, EN SECO: lee y dice lo que haría (sin IA ni escrituras).
 *
 * `--salida-json=<fichero>` (sin el secreto): genera con el MISMO motor y la IA
 * pero NO guarda: lo que el motor mandaría a `informe_version_guardar` va al
 * fichero (fuera del repo), para que lo guarde quien tenga la sesión del
 * entrenador. El gasto de la IA sí va a `ai_usage` (lo apunta el motor).
 * `--comprobar=<fichero>` (solo lectura): la versión guardada en la base es la
 * del fichero, campo a campo, y pasa la validación entera de aprobar.
 *
 * USO:
 *   npx tsx --env-file=.env.local --tsconfig scripts/eval/tsconfig.json scripts/guia-carrera/crear-guia.ts \
 *     --informe=<id> [--apply | --salida-json=<fichero> | --comprobar=<fichero>]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";

import { leerEntradaDelCatalogo } from "@/lib/preparacion-carrera/catalogo-queries";
import { validacionFinal } from "@/lib/preparacion-carrera/motor/enmiendas";
import { leerEnmiendasVigentes, leerFilaDelExpediente, leerVersion, type Expediente } from "@/lib/preparacion-carrera/motor/queries";
import type { Redactor } from "@/lib/preparacion-carrera/motor/redaccion";
import { DEPENDENCIAS, estructuraDe, redactorConTope, rellenarConEstructura, RPC_MOTOR, type ClienteDelServidor } from "@/lib/preparacion-carrera/motor/servidor";

import { clienteDeServicio } from "./leer";
import { dentroDelRepo } from "./salida";

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const aplicar = process.argv.includes("--apply");
const salidaJson = arg("salida-json");
const comprobar = arg("comprobar");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Los campos de la versión que escribe `informe_version_guardar` (los que se comparan con el fichero). */
const CAMPOS = ["estado", "entradas", "entradas_ia", "cifras", "secciones", "cambios", "validacion", "reglas_version", "motor_version", "clima_origen", "modelo", "coste_usd", "error_mensaje"] as const;

type Servicio = ReturnType<typeof clienteDeServicio>;
type Pedido = Parameters<typeof rellenarConEstructura>[0];

async function main(): Promise<void> {
  const id = arg("informe");
  if (!id || !UUID.test(id)) throw new Error("Uso: --informe=<id de la guía> [--apply | --salida-json=<f> | --comprobar=<f>]");
  if ([aplicar, !!salidaJson, !!comprobar].filter(Boolean).length > 1) throw new Error("--apply, --salida-json y --comprobar van por separado");
  const sb = clienteDeServicio();
  const cliente = sb as unknown as ClienteDelServidor;

  // 1. El expediente y su versión abierta.
  const ex = await leerFilaDelExpediente(sb, id);
  if (!ex.ok || !ex.datos) throw new Error(ex.ok ? `no hay expediente ${id}` : "no se pudo leer el expediente");
  const e = ex.datos;
  if (e.tipo !== "guia") throw new Error("ese expediente no es una guía (tipo = 'guia')");
  if (!e.catalogo_id || !e.coach_id) throw new Error("la guía no tiene carrera del catálogo o entrenador");
  if (comprobar) return comprobarContraElFichero(sb, id, e.version_borrador, resolve(comprobar));
  const n = e.version_borrador;
  if (n === null) throw new Error("la guía no tiene versión abierta: ábrela antes (informe_version_abrir, con la sesión del entrenador)");
  const v = await leerVersion(sb, id, n);
  if (!v.ok || !v.datos) throw new Error(`no se pudo leer la versión ${n}`);
  if (v.datos.estado !== "generando") throw new Error(`la versión ${n} está «${v.datos.estado}», no «generando»: no hay nada que rellenar`);
  const carrera = await leerEntradaDelCatalogo(sb, e.catalogo_id);
  if (!carrera.ok || !carrera.datos) throw new Error("no se pudo leer la carrera del catálogo");
  const c = carrera.datos;

  // 2. Lo que hace falta: el secreto de la base (solo --apply) y el tope de la IA de hoy (el mismo que «Generar»).
  const secreto = process.env.PREPARAR_CARRERA_DB_SECRET?.trim() ?? "";
  if (aplicar && secreto.length < 24) throw new Error("falta PREPARAR_CARRERA_DB_SECRET (con --env-file=.env.local)");
  if (salidaJson && dentroDelRepo(resolve(salidaJson))) throw new Error("--salida-json va fuera del repo");
  const tope = await redactorConTope(cliente, id, DEPENDENCIAS);

  console.log(`guía ${id}`);
  console.log(`  · carrera: ${c.nombre} ${c.edicion} (${c.clave}) · ${c.fecha ?? "sin fecha"}`);
  console.log(`  · entrenador: ${e.coach_id} · estado del expediente: ${e.estado}`);
  console.log(`  · versión ${n}: ${v.datos.estado} (${v.datos.motivo}), abierta ${v.datos.creada_at}`);
  console.log(`  · IA: ${tope.redactor ? "SÍ (race_report_prose, una llamada)" : "NO, por reglas"}${tope.aviso ? ` — ${tope.aviso}` : ""}`);
  const motivo = v.datos.motivo;
  if (salidaJson) return generarAlFichero({ cliente, id, n, motivo, e, tope, fichero: resolve(salidaJson) });
  if (!aplicar) {
    console.log("\nEN SECO: no se llama a la IA ni se escribe nada. Con --apply (o --salida-json) se rellena; queda como BORRADOR (sin aprobar ni entregar).");
    return;
  }

  // 3. Rellenar con el motor (la IA, el validador por sección y el guardado como borrador).
  const r = await rellenarConEstructura({ cliente, coachId: e.coach_id, informeId: id, n, motivo, e, adulto: null, redactor: tope.redactor, aviso: tope.aviso, dep: DEPENDENCIAS, secreto });
  if (!r.resultado.ok || !r.estructura) throw new Error(`no se generó: ${r.resultado.ok ? "sin estructura" : r.resultado.error}`);
  console.log(`\nversión ${n} guardada como borrador (con IA: ${r.resultado.datos.conIa ? "sí" : "no"})`);
  await validarLaGuardada(sb, id, n);
  console.log(`\nQueda para que la APRUEBE el entrenador en /competiciones/${id}. Para verla: generar.ts --informe=${id} --borrador`);
}

/**
 * `--salida-json`: el motor entero (`rellenarConEstructura`) con un cliente que
 * deja pasar todo MENOS `informe_version_guardar`, que va al fichero. Si el
 * motor falla, el fichero es la versión en `error` y se dice: eso NO es un borrador.
 */
async function generarAlFichero(x: { cliente: ClienteDelServidor; id: string; n: number; motivo: Pedido["motivo"]; e: Expediente; tope: { redactor: Redactor | null; aviso?: string }; fichero: string }): Promise<void> {
  let capturado: Record<string, unknown> | null = null;
  const interceptado = {
    from: (t: string) => x.cliente.from(t),
    rpc: (fn: string, args?: Record<string, unknown>) => {
      if (fn === RPC_MOTOR.guardar) {
        capturado = (args?.p_contenido ?? null) as Record<string, unknown> | null;
        return Promise.resolve({ data: x.n, error: null });
      }
      return x.cliente.rpc(fn, args);
    },
  } as unknown as ClienteDelServidor;
  const r = await rellenarConEstructura({ cliente: interceptado, coachId: x.e.coach_id!, informeId: x.id, n: x.n, motivo: x.motivo, e: x.e, adulto: null, redactor: x.tope.redactor, aviso: x.tope.aviso, dep: DEPENDENCIAS, secreto: null });
  const c = capturado as Record<string, unknown> | null;
  if (!c) throw new Error("el motor no llegó a guardar nada");
  const texto = JSON.stringify(c);
  writeFileSync(x.fichero, texto);
  console.log(`\n→ ${x.fichero} (${texto.length} caracteres, ${Buffer.byteLength(texto)} bytes; estado ${String(c.estado)}, modelo ${String(c.modelo ?? "—")}, coste ${String(c.coste_usd ?? "—")} $)`);
  if (texto.includes("$guia$")) console.log("  ! el contenido lleva «$guia$»: no se puede citar con ese delimitador");
  if (!r.resultado.ok || !r.estructura) {
    console.log(`  ! el motor FALLÓ (${r.resultado.ok ? "sin estructura" : r.resultado.error}): el fichero es la versión en error; NO es un borrador`);
    process.exitCode = 1;
    return;
  }
  const { validacion } = validacionFinal(r.estructura, []);
  console.log(`  · validación final (antes de guardar): ${validacion.ok ? "OK" : "NO PASA"} · ${validacion.validas}/${validacion.conTexto} · rechazos ${JSON.stringify(validacion.rechazos)}`);
  console.log(`  · secciones de la IA que no pasaron su validador: ${Object.keys((c.validacion as Record<string, unknown> | null) ?? {}).join(", ") || "ninguna"}`);
  console.log(`  · NO se ha guardado en la base: informe_version_guardar(null, '${x.id}', ${x.n}, <el fichero>) con la sesión del entrenador.`);
}

/** La validación ENTERA de aprobar sobre lo guardado, con las enmiendas vigentes. Solo lectura. */
async function validarLaGuardada(sb: Servicio, id: string, n: number): Promise<boolean> {
  const v = await leerVersion(sb, id, n);
  if (!v.ok || !v.datos) throw new Error(`no se pudo leer la versión ${n}`);
  const estructura = estructuraDe(v.datos);
  if (!estructura) throw new Error(`la versión ${n} (${v.datos.estado}) no tiene contenido`);
  const enmiendas = await leerEnmiendasVigentes(sb, id);
  if (!enmiendas.ok) throw new Error("no se pudieron leer las enmiendas");
  const { validacion } = validacionFinal(estructura, enmiendas.datos);
  console.log(`  · en la base: ${v.datos.estado} · modelo ${v.datos.modelo ?? "—"} · coste ${v.datos.coste_usd ?? "—"} $`);
  console.log(
    `  · validación final: ${validacion.ok ? "OK" : "NO PASA"} · ${validacion.validas}/${validacion.conTexto} secciones con texto válidas · conflictos ${validacion.conflictos.length} · entradas_ia limpias ${validacion.entradasIaLimpias} · rechazos ${JSON.stringify(validacion.rechazos)}`,
  );
  console.log(`  · secciones: ${estructura.secciones.map((s) => `${s.clave}${s.visible === false ? "(oculta)" : ""}`).join(" ")}`);
  console.log(`  · de la IA que no pasaron su validador (con el texto de las reglas): ${Object.keys(v.datos.validacion ?? {}).join(", ") || "ninguna"}`);
  return validacion.ok;
}

/** `--comprobar`: la versión de la base es la del fichero, campo a campo, y pasa la validación entera. Solo lectura. */
async function comprobarContraElFichero(sb: Servicio, id: string, n: number | null, fichero: string): Promise<void> {
  if (n === null) throw new Error("la guía no tiene versión abierta");
  const esperado = JSON.parse(readFileSync(fichero, "utf8")) as Record<string, unknown>;
  const v = await leerVersion(sb, id, n);
  if (!v.ok || !v.datos) throw new Error(`no se pudo leer la versión ${n}`);
  const guardada = v.datos as unknown as Record<string, unknown>;
  const distintos = CAMPOS.filter((k) => {
    const a = guardada[k] ?? null;
    const b = esperado[k] ?? null;
    return k === "coste_usd" ? Number(a) !== Number(b) : !isDeepStrictEqual(a, b);
  });
  console.log(`versión ${n}: igual al fichero: ${distintos.length === 0 ? `SÍ, los ${CAMPOS.length} campos` : `NO: ${distintos.join(", ")}`}`);
  const ok = await validarLaGuardada(sb, id, n);
  if (distintos.length > 0 || !ok) process.exitCode = 1;
}

main().catch((x) => {
  console.error(x instanceof Error ? x.message : x);
  process.exitCode = 1;
});
