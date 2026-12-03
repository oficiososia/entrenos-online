// @vitest-environment node
// (el SDK de Anthropic se niega a crear un cliente en un entorno «de navegador» como jsdom)
import { describe, expect, it } from "vitest";

import { claudeDeMentira, textoDeMentira } from "@/lib/ai/claude-de-mentira";

import MUESTRAS from "./carreras-de-muestra.json";
import ENTORNO from "./entorno-de-muestra.json";
import { entradaDelCatalogoDeFila, type EntradaDelCatalogo } from "./modelo";
import { preparar, type EntradasDelMotor } from "./motor/preparar";
import { redactorDelCron } from "./redactar-con-ia";
import { bandasDeLaCalculadora, filasConMiPeso, tablaGeneralPorKilos } from "./informe";
import type { PlanDelInforme } from "./plan";

/**
 * LO QUE SALE DE VERDAD HACIA ANTHROPIC (auditoría legal 29-nov,
 * docs/legal/preparar-carrera/AUDITORIA-2026-11.md, hallazgo M-3; CHECKLIST
 * H-01): el cuerpo HTTP que manda el redactor (el mismo del cron de la D-7 y
 * de la revisión del entrenador), no un prompt de juguete. Las otras pruebas
 * miran la lista blanca (`modelo.test.ts`) y el prompt armado
 * (`motor/redaccion.test.ts`); esta mira el cable.
 */

function carrera(): EntradaDelCatalogo {
  const fila = (MUESTRAS as Array<Record<string, unknown>>).find((f) => f.clave === "maraton-sevilla")!;
  const m = ENTORNO["maraton-sevilla"] as { sede: { lat: number; lon: number }; logistica: unknown };
  return entradaDelCatalogoDeFila({ id: "cat-sevilla", ...fila, lat: m.sede.lat, lon: m.sede.lon, logistica: m.logistica });
}

const entradas = (o: Partial<EntradasDelMotor> = {}): EntradasDelMotor => ({
  carrera: carrera(),
  alcance: "personal",
  respuestas: {
    objetivo: "mejorar",
    experiencia: "repite",
    volumen_semanal_h: "6_a_10",
    sesion_larga_min: "60_a_120",
    hidratos_entreno_g_h: "30_a_60",
    marca_distancia: "media",
    marca_s: 6300,
    tiempo_objetivo_min: 210,
  } as EntradasDelMotor["respuestas"],
  adulto: true,
  prevision: null,
  entorno: [],
  hoy: "2027-01-10",
  ...o,
});

async function cuerpoQueSale(e: EntradasDelMotor): Promise<string> {
  const { cliente, peticiones } = claudeDeMentira([{ content: [textoDeMentira("{}")], stop_reason: "end_turn" }]);
  await preparar(e, redactorDelCron({ cliente }));
  expect(peticiones).toHaveLength(1);
  return JSON.stringify(peticiones[0]);
}

describe("el cuerpo que se manda a Anthropic (informe personal)", () => {
  it("no lleva identidad, contacto, ids, peso, fecha de nacimiento ni lesiones", async () => {
    const cuerpo = await cuerpoQueSale(entradas());
    expect(cuerpo).not.toMatch(/@/);
    expect(cuerpo).not.toMatch(/"(?:email|correo|nombre|first_name|last_name|etiqueta|athlete_id|atleta_id|coach_id|peticion_id|informe_id|user_id)"/);
    expect(cuerpo).not.toMatch(/"(?:peso|peso_kg|body_weight_kg|birthdate|fecha_nacimiento|tramo_edad|sexo|lesion(?:es)?|injur(?:y|ies)|medicacion|salud)"/i);
    expect(cuerpo).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    // Ni coordenadas de la sede (la logística y el entorno se quedan fuera del personal).
    expect(cuerpo).not.toMatch(/"(?:lat|lon)"/);
  });

  it("no pide que se guarde nada: sin metadatos de usuario ni herramientas del servidor", async () => {
    const cuerpo = JSON.parse(await cuerpoQueSale(entradas())) as Record<string, unknown>;
    expect(cuerpo.metadata).toBeUndefined();
    expect(cuerpo.tools).toBeUndefined();
    expect(cuerpo.container).toBeUndefined();
  });

  // Hallazgo M-3: REGISTRO §2.3 dice que a la IA no va NUNCA la edad; hasta el
  // 29-nov `cifrasParaLaIA` dejaba pasar `plan.cafeina.motivo = "menor"`.
  it("a un menor no se le delata ante la IA (sin el motivo «menor» en el cuerpo)", async () => {
    const respuestas = { ...entradas().respuestas, cafeina_quiere: "si", cafeina_probada: "si" } as EntradasDelMotor["respuestas"];
    const cuerpo = await cuerpoQueSale(entradas({ adulto: false, respuestas }));
    expect(cuerpo).not.toMatch(/\\?"menor\\?"/);
  });

  // VALIDACION-PESO §8.8: la calculadora de Nexo hace la cuenta con SU peso en el
  // navegador. Aunque se use en la misma sesión, al motor no le llega nada: ni el
  // peso, ni sus gramos, ni la tabla general por kilos (la pinta el código, nunca la IA).
  it("con la calculadora usada en la sesión, el cuerpo sigue sin ningún «kg» del atleta", async () => {
    const { cliente, peticiones } = claudeDeMentira([{ content: [textoDeMentira("{}")], stop_reason: "end_turn" }]);
    const hecho = await preparar(entradas(), redactorDelCron({ cliente }));
    const plan = hecho.estructura.cifras.plan as PlanDelInforme;
    // La persona escribe 70 kg en su informe: lo que ve en su pantalla.
    const conMiPeso = filasConMiPeso(70, bandasDeLaCalculadora(plan)!)!;
    expect(conMiPeso.filas.length).toBeGreaterThan(0);
    expect(tablaGeneralPorKilos(plan)).toHaveLength(5);
    expect(peticiones).toHaveLength(1);
    const cuerpo = JSON.stringify(peticiones[0]);
    expect(cuerpo).not.toMatch(/(?<![/\w])kg\b|\d\s*kg\b|\bkilos?\b|kilogramo/i);
    expect(cuerpo).not.toMatch(/"(?:peso|peso_kg|body_weight_kg|kg)"/i);
    // La tabla escalada (VALIDACION-PLAN-COMIDAS C8): ninguna de sus cifras ni de sus ejemplos va a la IA.
    for (const f of conMiPeso.filas) {
      expect(cuerpo).not.toContain(f.g);
      for (const ej of f.ejemplos) expect(cuerpo).not.toContain(ej);
    }
  });
});
