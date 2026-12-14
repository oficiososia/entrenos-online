import { describe, it, expect } from "vitest";
import { APIError } from "@anthropic-ai/sdk";
import { APICallError, RetryError } from "ai";
import { z } from "zod";
import {
  clasificarError,
  describirParaElCoach,
  mensajeParaElCoach,
  mensajeDeFormulario,
  type FamiliaDeError,
} from "@/lib/errores";

/**
 * errores.test.ts — las pruebas de la puerta única.
 *
 * TODO se prueba con DOBLES: ni una llamada al modelo. Los errores de OpenAI
 * se construyen igual que los construye el proveedor de verdad —comprobado
 * leyendo `createJsonErrorResponseHandler` en
 * `node_modules/@ai-sdk/provider-utils`, que pone en `message` exactamente
 * `data.error.message` y guarda el cuerpo entero en `responseBody`—, así que
 * el texto que entra aquí es literalmente el que entraría en producción.
 */

/* -------------------------------------------------------------------------- */
/* Los dobles                                                                  */
/* -------------------------------------------------------------------------- */

/** El cuerpo LITERAL que devuelve OpenAI cuando la cuenta se queda sin saldo. */
const CUERPO_SIN_CREDITO = JSON.stringify({
  error: {
    message:
      "You exceeded your current quota, please check your plan and billing details. " +
      "For more information on this error, read the docs: " +
      "https://platform.openai.com/docs/guides/error-codes/api-errors.",
    type: "insufficient_quota",
    param: null,
    code: "insufficient_quota",
  },
});

/** Construye el error tal y como lo construye `@ai-sdk/openai`. */
function errorDeOpenAI(cuerpo: string, statusCode: number): APICallError {
  const data = JSON.parse(cuerpo);
  return new APICallError({
    message: data.error.message, // ← lo que hace `errorToMessage` del proveedor
    url: "https://api.openai.com/v1/responses",
    requestBodyValues: {},
    statusCode,
    responseBody: cuerpo,
    data,
  });
}

const CUERPO_RITMO = JSON.stringify({
  error: {
    message:
      "Rate limit reached for gpt-5-mini in organization org-xxx on tokens per min (TPM): " +
      "Limit 200000, Used 199821, Requested 1200. Please try again in 300ms.",
    type: "tokens",
    param: null,
    code: "rate_limit_exceeded",
  },
});

/** Un `PostgrestError` como el que devuelve supabase-js. */
function errorPostgrest(code: string, message: string, details = "", hint = "") {
  return { code, message, details, hint, name: "PostgrestError" };
}

/* -------------------------------------------------------------------------- */
/* El caso que destapó el encargo                                              */
/* -------------------------------------------------------------------------- */

describe("la IA sin crédito (insufficient_quota)", () => {
  const error = errorDeOpenAI(CUERPO_SIN_CREDITO, 429);

  it("también con el texto de las cuentas de prepago («no credits remaining»)", () => {
    // Lo que devuelve OpenAI hoy (sonda del 11-oct), envuelto en el RetryError
    // del SDK tras sus reintentos: el copiloto lo pintaba como «error del modelo».
    const prepago = new Error(
      "Failed after 3 attempts. Last error: You have no credits remaining. " +
        "Add credits to continue using the API at https://platform.openai.com/settings/organization/billing/.",
    );
    expect(clasificarError(prepago)).toBe("ia-sin-credito");
    expect(describirParaElCoach(prepago).mensaje).toMatch(/sin saldo/i);
  });

  it("se reconoce como falta de saldo y no como saturación", () => {
    // Los dos llegan con status 429: si se mirara solo el status, el
    // entrenador leería «espera un minuto» y esperaría para siempre.
    expect(clasificarError(error)).toBe("ia-sin-credito");
    expect(clasificarError(errorDeOpenAI(CUERPO_RITMO, 429))).toBe("ia-saturada");
  });

  it("no deja escapar NI UNA palabra del error original", () => {
    const { mensaje } = describirParaElCoach(error);
    expect(mensaje).not.toMatch(/exceeded|quota|billing details|platform\.openai\.com/i);
    expect(mensaje).not.toContain("http");
    expect(mensaje).not.toContain("{");
  });

  it("le dice que la pelota está en su tejado y que NO es un bug", () => {
    const { mensaje, quien } = describirParaElCoach(error);
    expect(quien).toBe("tuyo");
    expect(mensaje).toMatch(/sin saldo/i);
    expect(mensaje).toMatch(/no es un fallo de la aplicación/i);
    expect(mensaje).toMatch(/crédito/i);
  });

  it("guarda el cuerpo entero de OpenAI en el detalle técnico, fuera de la pantalla", () => {
    const { detalleTecnico, mensaje } = describirParaElCoach(error);
    expect(detalleTecnico).toContain("insufficient_quota");
    expect(detalleTecnico).toContain("status=429");
    // Y lo que está en el detalle NO está en el mensaje.
    expect(mensaje).not.toContain("insufficient_quota");
  });

  it("lo reconoce aunque venga envuelto en los reintentos del SDK", () => {
    // `generateObjectGuarded` deja que el SDK reintente una vez. Cuando se
    // agotan, el AI SDK envuelve en `RetryError` y el mensaje de fuera pasa a
    // ser «Failed after 2 attempts…»: sin desenvolver, esto caería en
    // "desconocido" y el entrenador no sabría que tiene que recargar.
    const envuelto = new RetryError({
      message: "Failed after 2 attempts. Last error: You exceeded your current quota",
      reason: "maxRetriesExceeded",
      errors: [error, error],
    });
    expect(clasificarError(envuelto)).toBe("ia-sin-credito");
  });

  it("lo reconoce cuando ya viene serializado como texto (servidor → cliente)", () => {
    // El chat cruza la frontera: al globo le llega una cadena, no un Error.
    // Si la puerta solo entendiera instancias, el cliente se quedaría fuera.
    expect(clasificarError(CUERPO_SIN_CREDITO)).toBe("ia-sin-credito");
    expect(
      clasificarError(
        "No hemos podido generar la sesión de natación: You exceeded your current quota, " +
          "please check your plan and billing details.",
      ),
    ).toBe("ia-sin-credito");
  });
});

/* -------------------------------------------------------------------------- */
/* El resto de familias                                                        */
/* -------------------------------------------------------------------------- */

describe("clasificarError reconoce cada familia", () => {
  const casos: Array<[FamiliaDeError, unknown]> = [
    ["ia-saturada", errorDeOpenAI(CUERPO_RITMO, 429)],
    [
      "ia-sin-acceso",
      errorDeOpenAI(
        JSON.stringify({
          error: {
            message: "Incorrect API key provided: sk-xxx.",
            type: "invalid_request_error",
            code: "invalid_api_key",
          },
        }),
        401,
      ),
    ],
    ["ia-tardo-demasiado", Object.assign(new Error("The operation was aborted."), { name: "AbortError" })],
    [
      "ia-tardo-demasiado",
      // El texto exacto que lanza `generate-object-guarded.ts` al agotar el
      // presupuesto: la puerta tiene que reconocer también a los nuestros.
      new Error(
        "La llamada al modelo superó el presupuesto de 60 s y se abortó (evita colgar el flujo). " +
          "Reintenta o simplifica la petición.",
      ),
    ],
    ["ia-respuesta-inservible", Object.assign(new Error("No object generated: response did not match schema."), { name: "AI_NoObjectGeneratedError" })],
    ["sesion-caducada", errorPostgrest("PGRST301", "No suitable key or wrong key type", "None of the keys was able to decode the JWT")],
    ["sin-permiso", errorPostgrest("42501", 'new row violates row-level security policy for table "workouts"')],
    ["ya-existe", errorPostgrest("23505", 'duplicate key value violates unique constraint "workouts_title_key"')],
    ["dato-invalido", errorPostgrest("23503", 'insert or update on table "workouts" violates foreign key constraint')],
    ["dato-invalido", errorPostgrest("23502", 'null value in column "title" violates not-null constraint')],
    ["base-tardo-demasiado", errorPostgrest("57014", "canceling statement due to statement timeout")],
    ["sin-conexion", Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } })],
    // El cuerpo de las rutas de export: ya venía en español, pero se pintaba
    // como JSON a pantalla completa porque el `<a>` no llevaba `download`.
    ["ya-no-existe", { status: 404, message: "No encontrado." }],
    ["ya-no-existe", new Error("Not found")],
    ["desconocido", new Error("algo rarísimo que nadie ha visto nunca")],
    ["desconocido", undefined],
    ["desconocido", null],
    ["desconocido", {}],
  ];

  for (const [esperada, error] of casos) {
    it(`${esperada}: ${String(
      (error as { message?: string } | null)?.message ?? error,
    ).slice(0, 60)}`, () => {
      expect(clasificarError(error)).toBe(esperada);
    });
  }
});

describe("un 429 de la base no se confunde con uno de la IA", () => {
  it("el timeout de Postgres es de la base, no de la IA", () => {
    // 57014 trae la palabra «timeout» dentro, que es la misma pista que usa la
    // rama de la IA. El orden de la clasificación lo resuelve; si alguien lo
    // reordena, esto se pone rojo.
    expect(clasificarError(errorPostgrest("57014", "canceling statement due to statement timeout"))).toBe(
      "base-tardo-demasiado",
    );
  });
});

/* -------------------------------------------------------------------------- */
/* Las invariantes del texto: lo que hace que un mensaje SIRVA                 */
/* -------------------------------------------------------------------------- */

/** Un mensaje por familia, recorriendo todas sin olvidar ninguna. */
const UNA_POR_FAMILIA: Record<FamiliaDeError, unknown> = {
  "ia-sin-credito": errorDeOpenAI(CUERPO_SIN_CREDITO, 429),
  "ia-saturada": errorDeOpenAI(CUERPO_RITMO, 429),
  "ia-sin-acceso": new Error("Incorrect API key provided"),
  "ia-tardo-demasiado": Object.assign(new Error("aborted"), { name: "AbortError" }),
  "ia-respuesta-inservible": new Error("No object generated"),
  "sesion-caducada": errorPostgrest("PGRST301", "JWT expired"),
  "sin-permiso": errorPostgrest("42501", "violates row-level security policy"),
  "ya-existe": errorPostgrest("23505", "duplicate key value"),
  "dato-invalido": errorPostgrest("23503", "foreign key constraint"),
  "base-tardo-demasiado": errorPostgrest("57014", "statement timeout"),
  "ya-no-existe": { status: 404, message: "No encontrado." },
  "sin-conexion": new TypeError("fetch failed"),
  "formulario-invalido": Object.assign(new Error("Expected string, received number"), {
    name: "ZodError",
  }),
  desconocido: new Error("???"),
};

describe("invariantes: todo mensaje que pinte la app", () => {
  const familias = Object.keys(UNA_POR_FAMILIA) as FamiliaDeError[];

  it("cubre TODAS las familias declaradas (nadie se queda sin texto)", () => {
    for (const familia of familias) {
      expect(clasificarError(UNA_POR_FAMILIA[familia])).toBe(familia);
    }
  });

  for (const familia of familias) {
    describe(familia, () => {
      const { mensaje, quien } = describirParaElCoach(UNA_POR_FAMILIA[familia]);

      it("no lleva jerga técnica", () => {
        // La lista es literal a propósito: son las palabras que aparecían en
        // los mensajes que el entrenador no podía leer.
        const jerga =
          /\b(RLS|JWT|SQLSTATE|PGRST\d*|token|schema|constraint|foreign key|null|undefined|stack|trace|HTTP \d|[45]\d\d\b|quota|API|JSON|timeout|fetch)\b/i;
        expect(mensaje).not.toMatch(jerga);
      });

      it("está en español y tutea al entrenador", () => {
        expect(mensaje).toMatch(/[áéíóúñ¿¡]/i);
        // Nada de «usted»; la pantalla le habla de tú.
        expect(mensaje).not.toMatch(/\busted\b/i);
      });

      it("le deja DECIDIR: dice qué hacer ahora", () => {
        // Una de las tres salidas: haz esto tú, espera, o es cosa nuestra.
        expect(["tuyo", "esperar", "nuestro"]).toContain(quien);
        expect(mensaje).toMatch(
          /vuelve a|revisa|cambia|comprueba|avísanos|espera|añad|entra|acórtalo|pídemelo/i,
        );
      });

      it("no enseña el error original", () => {
        expect(mensaje).not.toMatch(/[{}]|\bhttps?:\/\//);
      });
    });
  }
});

/* -------------------------------------------------------------------------- */
/* El prefijo «qué intentabas»                                                 */
/* -------------------------------------------------------------------------- */

describe("el prefijo de contexto", () => {
  it("antepone lo que se quedó sin hacer, sin duplicar el punto", () => {
    const m = mensajeParaElCoach(
      errorDeOpenAI(CUERPO_SIN_CREDITO, 429),
      "No he podido generar la sesión de natación",
    );
    expect(m.startsWith("No he podido generar la sesión de natación. ")).toBe(true);
    expect(m).not.toContain("..");
  });

  it("aguanta que venga con punto o dos puntos al final", () => {
    for (const p of ["Hecho:", "Hecho.", "Hecho"]) {
      expect(mensajeParaElCoach(new Error("x"), p).startsWith("Hecho. ")).toBe(true);
    }
  });

  it("sin prefijo, el mensaje es el de la familia a secas", () => {
    const con = mensajeParaElCoach(new Error("x"), "Algo");
    const sin = mensajeParaElCoach(new Error("x"));
    expect(con).toBe(`Algo. ${sin}`);
  });

  it("el detalle técnico recuerda qué se intentaba", () => {
    const { detalleTecnico } = describirParaElCoach(new Error("boom"), "Guardar la celda");
    expect(detalleTecnico).toContain("intentaba=Guardar la celda");
    expect(detalleTecnico).toContain("mensaje=boom");
  });
});

/* -------------------------------------------------------------------------- */
/* Idempotencia: la puerta se cruza DOS veces a propósito                      */
/* -------------------------------------------------------------------------- */

describe("cruzar la puerta dos veces no estropea el mensaje", () => {
  // El servidor traduce, el texto viaja por la red, y el cliente vuelve a
  // llamar por si acaso. Si la segunda pasada no reconociera su propia frase,
  // sustituiría «la IA se ha quedado sin saldo» por el texto de "desconocido"
  // — y se perdería la traducción buena justo por traducir de más.
  const primera = mensajeParaElCoach(
    errorDeOpenAI(CUERPO_SIN_CREDITO, 429),
    "No he podido generar la sesión",
  );

  it("la segunda pasada devuelve exactamente lo mismo", () => {
    expect(mensajeParaElCoach(primera)).toBe(primera);
    expect(mensajeParaElCoach(new Error(primera))).toBe(primera);
  });

  it("no vuelve a pegar el prefijo", () => {
    const dos = mensajeParaElCoach(new Error(primera), "No he podido generar la sesión");
    expect(dos).toBe(primera);
    expect(dos.match(/No he podido generar la sesión/g)).toHaveLength(1);
  });

  it("conserva la familia, no la degrada a desconocido", () => {
    expect(clasificarError(primera)).toBe("ia-sin-credito");
    expect(clasificarError(new Error(primera))).toBe("ia-sin-credito");
  });

  it("y aguanta una tercera pasada igual", () => {
    expect(mensajeParaElCoach(mensajeParaElCoach(new Error(primera)))).toBe(primera);
  });
});

/* -------------------------------------------------------------------------- */
/* Las frases que ya estaban bien escritas NO se pierden                       */
/* -------------------------------------------------------------------------- */

describe("una frase escrita a mano para el entrenador se respeta", () => {
  // El fallo que esto guarda: al cablear la puerta en 31 sitios se vio que las
  // frases buenas en español lanzadas desde fuera de este módulo caían en
  // "desconocido" y se SUSTITUÍAN por el genérico. O sea: traducir empeoraba
  // el mensaje. Son más concretas que cualquier cosa que pueda decir una
  // familia que no supo reconocer el error.
  const suyas = [
    // lib/knowledge/ingest.ts
    "El documento no produjo ningún fragmento indexable. Revisa que tenga texto y encabezados.",
    // app/(app)/library/blocks/[blockId]/actions.ts
    "Un bloque no puede ser el entreno completo y llevar calentamiento a la vez.",
    // app/(app)/periodization/actions.ts
    "Esa semana ya pasó: no se puede sobrescribir lo que el atleta ya ha vivido.",
  ];

  for (const frase of suyas) {
    it(`conserva: «${frase.slice(0, 40)}…»`, () => {
      expect(mensajeParaElCoach(new Error(frase))).toBe(frase);
    });

    it(`y la prefija sin machacarla: «${frase.slice(0, 30)}…»`, () => {
      expect(mensajeParaElCoach(new Error(frase), "No he podido guardar")).toBe(
        `No he podido guardar. ${frase}`,
      );
    });
  }

  it("pero NO respeta un volcado técnico que casualmente lleve tildes", () => {
    // El criterio es conservador a propósito: ante la duda, genérico. Dejar
    // escapar un `error.message` crudo es peor que una frase de más.
    const crudos = [
      'new row violates row-level security policy for table "workouts"',
      "Error: connect ECONNREFUSED 127.0.0.1:54322",
      '{"error":{"message":"You exceeded your current quota"}}',
      "Not found",
      "PGRST116: no rows returned",
      // Español, sí, pero es un error interno: ni empieza en mayúscula ni
      // cierra con punto. Quien escribe PARA alguien puntúa.
      "el modelo no respondió",
      "la consulta de la pieza falló",
    ];
    for (const crudo of crudos) {
      expect(mensajeParaElCoach(new Error(crudo))).not.toContain(crudo);
    }
  });

  it("una frase reconocida por su familia gana a la escrita a mano", () => {
    // Si la familia se reconoce, su texto es mejor: además de nombrar el
    // fallo, dice qué hacer. Aquí el mensaje es español y bonito, pero la
    // puerta sabe que es falta de saldo y eso manda.
    const m = mensajeParaElCoach(errorDeOpenAI(CUERPO_SIN_CREDITO, 429));
    expect(m).toMatch(/sin saldo/i);
  });

  it("un mensaje de formulario sobrevive a volver a pasar por la puerta", () => {
    // La trampa: `mensajeDeFormulario` produce texto que NO es ninguna de las
    // frases de familia, así que `familiaYaTraducida` no lo reconoce. Cae en
    // "desconocido" — y sin `pareceEscritoParaElCoach` se convertiría en el
    // genérico. Pasa de verdad: las actions devuelven ese texto en
    // `{ ok:false, error }` y los componentes lo vuelven a pasar por la puerta
    // antes de enseñarlo en un toast.
    const r = z.object({ id: z.string().uuid("ID inválido.") }).safeParse({ id: "x" });
    const delFormulario = mensajeDeFormulario(r.error);
    expect(mensajeParaElCoach(delFormulario)).toBe(delFormulario);
    expect(mensajeParaElCoach(new Error(delFormulario))).toBe(delFormulario);
  });

  it("«Unauthorized» de las actions cae en sin-permiso, no en desconocido", () => {
    expect(
      clasificarError(new Error("Unauthorized: Solo los entrenadores pueden hacer esto.")),
    ).toBe("sin-permiso");
  });
});

describe("no explota con entradas raras", () => {
  it("aguanta referencias circulares", () => {
    const circular: Record<string, unknown> = { message: "vuelta" };
    circular.yo = circular;
    expect(() => describirParaElCoach(circular)).not.toThrow();
  });

  it("aguanta un throw de una cadena suelta", () => {
    expect(() => describirParaElCoach("me han lanzado un string")).not.toThrow();
    expect(mensajeParaElCoach("me han lanzado un string")).toBeTruthy();
  });

  it("aguanta cadenas de `cause` profundas sin colgarse", () => {
    let e: Error = new Error("fondo: insufficient_quota");
    for (let i = 0; i < 20; i++) e = new Error(`capa ${i}`, { cause: e });
    expect(() => clasificarError(e)).not.toThrow();
  });
});

/* -------------------------------------------------------------------------- */
/* La puerta de los formularios: que el JSON de Zod no llegue a la pantalla    */
/* -------------------------------------------------------------------------- */

/**
 * Los ZodError de aquí abajo son DE VERDAD: los construye `safeParse` con el
 * zod instalado, no un doble escrito a mano. Es lo único que prueba lo que hace
 * falta probar, porque el fallo original no estaba en la traducción sino en la
 * FORMA del error: `ZodError.message` es `JSON.stringify(issues, null, 2)`, un
 * array JSON en inglés, y eso es lo que iba a parar al `toast.error`.
 *
 * (Los `import` van al final del fichero a propósito: el encargo era añadir
 * este bloque sin tocar la cabecera, que se estaba editando en paralelo. Se
 * izan igual, así que funcionan desde la primera línea.)
 */

/** Hace fallar el schema y devuelve el ZodError crudo. */
function errorDe(schema: z.ZodType, valor: unknown): unknown {
  const resultado = schema.safeParse(valor);
  if (resultado.success) throw new Error("este schema tenía que haber fallado");
  return resultado.error;
}

/** Lo que NUNCA puede aparecer en pantalla: el JSON y el inglés de Zod. */
function noEsJsonNiIngles(mensaje: string): void {
  expect(mensaje).not.toMatch(/[[\]{}]/); // ni un corchete ni una llave
  expect(mensaje).not.toMatch(/"(path|code|message|origin|format|expected)"/);
  expect(mensaje).not.toMatch(
    /Invalid |Too (big|small)|Unrecognized key|Required$|expected one of/,
  );
  expect(mensaje).not.toMatch(/\b(zod|schema|uuid|issue|parse|string|number)\b/i);
}

describe("mensajeDeFormulario: el JSON de Zod no llega a la pantalla", () => {
  it("un UUID inválido deja de ser un array JSON con una expresión regular dentro", () => {
    const crudo = errorDe(z.object({ id: z.string().uuid() }), { id: "no-soy-uuid" });

    // El punto de partida, medido: esto es lo que se pintaba antes.
    expect((crudo as Error).message).toContain('"code": "invalid_format"');
    expect((crudo as Error).message).toContain("Invalid UUID");

    const mensaje = mensajeDeFormulario(crudo);
    expect(mensaje).toContain("No he reconocido a qué elemento te referías");
    noEsJsonNiIngles(mensaje);
  });

  it("un número fuera de rango dice el campo y el tope, no «Too big»", () => {
    const mensaje = mensajeDeFormulario(
      errorDe(z.object({ weeks: z.number().int().min(1).max(12) }), { weeks: 99 }),
    );

    expect(mensaje).toContain("las semanas");
    expect(mensaje).toContain("12"); // el tope, que es lo accionable
    expect(mensaje).not.toContain("Too big");
    noEsJsonNiIngles(mensaje);
  });

  it("un enum inválido no enseña la lista de códigos internos", () => {
    const mensaje = mensajeDeFormulario(
      errorDe(z.object({ disciplineCode: z.enum(["swim", "bike", "run"]) }), {
        disciplineCode: "patinaje",
      }),
    );

    expect(mensaje).toContain("la disciplina");
    expect(mensaje).toContain("opciones");
    expect(mensaje).not.toContain("swim"); // los códigos de dentro se quedan dentro
    noEsJsonNiIngles(mensaje);
  });

  it("un campo requerido que falta se dice como lo que es: falta rellenarlo", () => {
    const mensaje = mensajeDeFormulario(
      errorDe(z.object({ nombre: z.string(), edad: z.number() }), { edad: 3 }),
    );

    expect(mensaje).toContain("Falta por rellenar");
    expect(mensaje).toContain("nombre");
    expect(mensaje).not.toContain("expected string");
    noEsJsonNiIngles(mensaje);
  });

  it("y avisa de cuántos datos más quedan, para no ir de uno en uno", () => {
    const dos = mensajeDeFormulario(
      errorDe(z.object({ nombre: z.string(), edad: z.number() }), {}),
    );
    expect(dos).toContain("Hay otro dato más que tampoco encaja");

    const tres = mensajeDeFormulario(
      errorDe(z.object({ a: z.string(), b: z.string(), c: z.string() }), {}),
    );
    expect(tres).toContain("Hay 2 datos más que tampoco encajan");
  });
});

describe("mensajeDeFormulario respeta lo que el proyecto ya escribió en español", () => {
  it("conserva el mensaje propio del schema en vez de taparlo con el genérico", () => {
    const mensaje = mensajeDeFormulario(
      errorDe(
        z.object({
          nivel: z
            .number()
            .min(1, "Nivel fuera de rango")
            .max(10, "Nivel fuera de rango"),
        }),
        { nivel: 44 },
      ),
    );

    expect(mensaje).toContain("Nivel fuera de rango");
    expect(mensaje).not.toContain("se pasa de lo permitido"); // no lo reescribe
  });

  it("conserva el «ID inválido.» que usan de verdad las acciones de periodización", () => {
    // Copiado tal cual de app/(app)/periodization/[id]/foto-actions.ts.
    const UUID = z.string().uuid({ message: "ID inválido." });
    const mensaje = mensajeDeFormulario(errorDe(UUID, "esto-no-es-un-id"));

    expect(mensaje).toContain("ID inválido.");
    expect(mensaje).not.toContain("[");
  });

  it("conserva también un mensaje español SIN acentos, que es el caso peliagudo", () => {
    const mensaje = mensajeDeFormulario(
      errorDe(z.object({ texto: z.string().min(1, "Escribe un mensaje.") }), {
        texto: "",
      }),
    );

    expect(mensaje).toContain("Escribe un mensaje.");
    expect(mensaje).not.toContain("Falta por rellenar");
  });

  it("y el de un enum con su frase propia, que es donde más fácil se cuela el inglés", () => {
    const mensaje = mensajeDeFormulario(
      errorDe(
        z.object({ zona: z.enum(["Z1", "Z2"], { message: "Zona no válida." }) }),
        { zona: "Z9" },
      ),
    );

    expect(mensaje).toContain("Zona no válida.");
    expect(mensaje).not.toContain("expected one of");
  });
});

describe("mensajeDeFormulario: los bordes", () => {
  it("todo mensaje termina diciendo qué hacer ahora", () => {
    const casos: unknown[] = [
      errorDe(z.object({ id: z.string().uuid() }), { id: "x" }),
      errorDe(z.object({ weeks: z.number().max(12) }), { weeks: 99 }),
      errorDe(z.object({ zona: z.enum(["Z1"]) }), { zona: "Z9" }),
      errorDe(z.object({ nombre: z.string() }), {}),
      errorDe(z.string().uuid({ message: "ID inválido." }), "x"),
    ];
    for (const caso of casos) {
      const mensaje = mensajeDeFormulario(caso);
      expect(mensaje).toContain("No se ha guardado nada");
      expect(mensaje).toMatch(/revísalo y vuelve a intentarlo\.$/);
    }
  });

  it("acepta el resultado entero de safeParse, no solo el error", () => {
    const resultado = z.object({ id: z.string().uuid() }).safeParse({ id: "x" });
    expect(resultado.success).toBe(false);
    expect(mensajeDeFormulario(resultado)).toBe(
      mensajeDeFormulario(resultado.success ? null : resultado.error),
    );
  });

  it("lo que no es un fallo de validación lo manda a la puerta general", () => {
    const red = new Error("fetch failed");
    expect(mensajeDeFormulario(red)).toBe(mensajeParaElCoach(red));
    expect(clasificarError(red)).toBe("sin-conexion");
  });

  it("usa `siNoSabemos` solo cuando no puede decir nada concreto", () => {
    // Una unión que falla en la raíz: sin campo que nombrar y con el mensaje
    // más vacío que escribe Zod («Invalid input»).
    const union = errorDe(z.union([z.string(), z.number()]), true);

    expect(mensajeDeFormulario(union, "No he podido guardar el reparto")).toContain(
      "No he podido guardar el reparto",
    );
    // Sin la frase del llamante, la genérica de la familia (que ya dice qué
    // hacer) y ni una palabra de Zod.
    const sinPista = mensajeDeFormulario(union);
    expect(sinPista).toContain("no se ha guardado nada");
    noEsJsonNiIngles(sinPista);
  });

  it("traducir dos veces no estropea el texto", () => {
    const primera = mensajeDeFormulario(
      errorDe(z.object({ id: z.string().uuid() }), { id: "x" }),
    );
    expect(mensajeDeFormulario(primera)).toBe(primera);
    expect(mensajeDeFormulario(new Error(primera))).toBe(primera);
  });

  it("no explota con un ZodError de mentira ni con basura", () => {
    expect(() => mensajeDeFormulario({ issues: [] })).not.toThrow();
    expect(() => mensajeDeFormulario({ issues: "no soy un array" })).not.toThrow();
    expect(() => mensajeDeFormulario({ issues: [null, 3, "x"] })).not.toThrow();
    expect(mensajeDeFormulario(undefined)).toBeTruthy();
  });
});

/* -------------------------------------------------------------------------- */
/* Anthropic (Claude, todo el texto desde el 14-dic-2026)                      */
/* -------------------------------------------------------------------------- */

/**
 * Los cuerpos siguen la referencia de errores de Anthropic
 * (`{type:"error", error:{type, message}, request_id}`), y los errores se
 * construyen como los construyen los dos caminos de la app: `@ai-sdk/anthropic`
 * (`APICallError`, `message` = `data.error.message`, el cuerpo en
 * `responseBody`) y el SDK oficial `@anthropic-ai/sdk` (`APIError.generate`,
 * con `status` y `type`). Ni una llamada de verdad.
 */
function cuerpoAnthropic(tipo: string, mensaje: string, details?: Record<string, unknown>) {
  return JSON.stringify({
    type: "error",
    error: { type: tipo, message: mensaje, ...(details ? { details } : {}) },
    request_id: "req_prueba",
  });
}

function errorDelAiSdkAnthropic(cuerpo: string, statusCode: number): APICallError {
  const data = JSON.parse(cuerpo);
  return new APICallError({
    message: data.error.message,
    url: "https://api.anthropic.com/v1/messages",
    requestBodyValues: {},
    statusCode,
    responseBody: cuerpo,
    data,
  });
}

function errorDelSdkOficial(cuerpo: string, status: number) {
  return APIError.generate(status, JSON.parse(cuerpo), undefined, new Headers());
}

const SIN_CREDITO_ANTHROPIC = cuerpoAnthropic(
  "invalid_request_error",
  "Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.",
);
const FACTURACION_ANTHROPIC = cuerpoAnthropic("billing_error", "Billing problem.");
const TOPE_DE_GASTO_ANTHROPIC = cuerpoAnthropic("rate_limit_error", "Monthly spend limit reached.", {
  error_code: "enforced_spend_limit_reached",
});
const RITMO_ANTHROPIC = cuerpoAnthropic("rate_limit_error", "Number of request tokens has exceeded your per-minute rate limit.");
const SATURADO_ANTHROPIC = cuerpoAnthropic("overloaded_error", "Overloaded");
const CLAVE_MALA_ANTHROPIC = cuerpoAnthropic("authentication_error", "invalid x-api-key");

describe("Anthropic: los mismos fallos, las mismas familias", () => {
  for (const [camino, construir] of [
    ["@ai-sdk/anthropic", errorDelAiSdkAnthropic],
    ["@anthropic-ai/sdk", errorDelSdkOficial],
  ] as const) {
    describe(camino, () => {
      it("sin crédito (400 «credit balance is too low») es recarga SUYA, no un 400 cualquiera", () => {
        expect(clasificarError(construir(SIN_CREDITO_ANTHROPIC, 400))).toBe("ia-sin-credito");
      });
      it("`billing_error` (402) es sin crédito", () => {
        expect(clasificarError(construir(FACTURACION_ANTHROPIC, 402))).toBe("ia-sin-credito");
      });
      it("el tope de gasto mensual (429 + enforced_spend_limit_reached) NO es «espera un minuto»", () => {
        expect(clasificarError(construir(TOPE_DE_GASTO_ANTHROPIC, 429))).toBe("ia-sin-credito");
      });
      it("429 `rate_limit_error` y 529 `overloaded_error` son saturación, se pasan solos", () => {
        expect(clasificarError(construir(RITMO_ANTHROPIC, 429))).toBe("ia-saturada");
        expect(clasificarError(construir(SATURADO_ANTHROPIC, 529))).toBe("ia-saturada");
      });
      it("401 `authentication_error` es la clave de la app, no la sesión del entrenador", () => {
        expect(clasificarError(construir(CLAVE_MALA_ANTHROPIC, 401))).toBe("ia-sin-acceso");
      });
    });
  }

  it("también tras los reintentos del AI SDK (RetryError)", () => {
    const ultimo = errorDelAiSdkAnthropic(SIN_CREDITO_ANTHROPIC, 400);
    const reintentos = new RetryError({ message: "Failed after 3 attempts.", reason: "maxRetriesExceeded", errors: [ultimo] });
    expect(clasificarError(reintentos)).toBe("ia-sin-credito");
  });

  it("el texto no culpa a OpenAI de lo que es de Claude ni deja escapar el inglés", () => {
    const { mensaje, quien } = describirParaElCoach(errorDelSdkOficial(SIN_CREDITO_ANTHROPIC, 400));
    expect(quien).toBe("tuyo");
    expect(mensaje).toMatch(/sin saldo/i);
    expect(mensaje).toMatch(/Anthropic/);
    expect(mensaje).not.toMatch(/la cuenta de OpenAI/);
    expect(mensaje).not.toMatch(/credit balance|Plans & Billing|\{/i);
  });

  it("lo de OpenAI (embeddings y voz) se sigue reconociendo igual", () => {
    expect(clasificarError(errorDeOpenAI(CUERPO_SIN_CREDITO, 429))).toBe("ia-sin-credito");
    expect(clasificarError(errorDeOpenAI(CUERPO_RITMO, 429))).toBe("ia-saturada");
  });
});
