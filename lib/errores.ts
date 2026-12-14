/**
 * errores.ts — LA PUERTA ÚNICA por la que un fallo se convierte en una frase
 * que el entrenador puede leer.
 *
 * ── Por qué existe ────────────────────────────────────────────────────────
 *
 * Había al menos CUATRO formas distintas de convertir un fallo en texto, cada
 * una escrita por su lado, y por eso una se saltó la traducción:
 *
 *   1. `app/api/chat/route.ts` → `onError` del stream: una frase en español.
 *   2. `lib/ai/swim-tools.ts` y `lib/ai/tools.ts` → prefijo en español +
 *      `err.message` CRUDO pegado detrás.
 *   3. `lib/ai/alternative-tools.ts` → `err.message` crudo, sin prefijo.
 *   4. `components/chat/chat-message.tsx` → `errorText` del AI SDK, tal cual.
 *
 * Los globos del chat salían de las cuatro, así que unos decían la frase buena
 * y otros escupían el error de OpenAI en inglés con su enlace de facturación.
 * Medido con un doble (`lib/errores.test.ts`), sin gastar una sola llamada:
 *
 *     No hemos podido generar la sesión de natación: You exceeded your current
 *     quota, please check your plan and billing details. For more information
 *     on this error, read the docs: https://platform.openai.com/docs/guides/
 *     error-codes/api-errors.
 *
 * La regla no es «traducir mejor», es que **no haya una quinta forma**.
 *
 * ── Qué tiene que conseguir el mensaje ────────────────────────────────────
 *
 * Que el entrenador pueda **DECIDIR**, que es exactamente una de tres cosas
 * (`QuienLoArregla`):
 *
 *   - `"tuyo"`     → es cosa suya y el mensaje dice CÓMO arreglarlo.
 *   - `"esperar"`  → no es de nadie, pasa solo; el mensaje dice cuánto.
 *   - `"nuestro"`  → es un fallo de la app; el mensaje se lo dice y le quita
 *                    de encima la sensación de haber roto algo.
 *
 * Un mensaje que no permite ninguna de las tres está mal escrito AUNQUE esté
 * en español. Por eso `quien` no es decorativo: es la prueba de que el texto
 * sirve, y los tests la comprueban familia por familia.
 *
 * ── El detalle técnico no se tira: se esconde ─────────────────────────────
 *
 * El SQLSTATE, el JSON de OpenAI y la traza siguen haciendo falta para
 * diagnosticar, así que van en `detalleTecnico` y de ahí al REGISTRO
 * (`registrarError`, que sí es de servidor), nunca a la pantalla.
 *
 * ── Por qué este fichero es PURO y no lleva `server-only` ─────────────────
 *
 * Lo tienen que poder llamar los dos lados: las server actions y las rutas de
 * API (servidor) y los `toast.error` y los globos del chat (cliente). Por eso
 * aquí no se importa `lib/logger.ts` (que sí lleva `server-only`) ni el SDK de
 * IA: las familias se reconocen por la FORMA del error (duck typing), no por
 * `instanceof`. Un `instanceof` obligaría a importar `ai` en el bundle del
 * navegador y, peor, fallaría en cuanto el error cruzara la frontera
 * servidor→cliente serializado, que es justo lo que hace el chat.
 * El registro vive aparte, en `lib/errores-registro.ts`.
 */

/* -------------------------------------------------------------------------- */
/* El vocabulario                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Quién puede arreglar el fallo. Gobierna el tono y —sobre todo— lo que el
 * entrenador tiene que hacer a continuación.
 */
export type QuienLoArregla = "tuyo" | "esperar" | "nuestro";

/**
 * Familia del fallo. No es una taxonomía exhaustiva de errores: es la lista de
 * cosas que le pasan a ESTA app y que exigen del entrenador una reacción
 * distinta. Dos errores que se arreglan igual son la misma familia.
 */
export type FamiliaDeError =
  /**
   * El proveedor de IA sin crédito: Anthropic (Claude, todo el texto desde el
   * 14-dic) u OpenAI (embeddings y voz). Recarga SUYA, no un bug.
   */
  | "ia-sin-credito"
  /** El proveedor saturado (429 de ritmo, 529 `overloaded_error` de Anthropic). Se pasa solo. */
  | "ia-saturada"
  /** La clave de la IA no vale (401/403). Cosa nuestra. */
  | "ia-sin-acceso"
  /** La IA tardó más que el presupuesto y se abortó. */
  | "ia-tardo-demasiado"
  /** La IA contestó algo que no encaja con lo que se le pidió. */
  | "ia-respuesta-inservible"
  /** La sesión de Supabase caducó o fue rechazada (JWT). Volver a entrar. */
  | "sesion-caducada"
  /** La RLS/los permisos niegan la operación. */
  | "sin-permiso"
  /** Ya existe una fila con esos datos (unique_violation). */
  | "ya-existe"
  /** Los datos no cuadran con lo que la base acepta (FK/check/not null). */
  | "dato-invalido"
  /** La consulta tardó más de lo que la base aguanta (57014). */
  | "base-tardo-demasiado"
  /** Lo que se pedía ya no está (404): borrado, o movido. */
  | "ya-no-existe"
  /** No se pudo ni conectar (red, DNS, fetch failed). */
  | "sin-conexion"
  /** Lo que se mandó no pasa la validación (Zod). */
  | "formulario-invalido"
  /** No encaja en ninguna de las anteriores. */
  | "desconocido";

/** Lo que devuelve la puerta: la frase, quién lo arregla, y el detalle oculto. */
export interface ErrorParaElCoach {
  /**
   * La frase que se pinta. Español, sin jerga, y SIEMPRE dice qué hacer
   * ahora. Nunca contiene el error original.
   */
  mensaje: string;
  /** Quién puede arreglarlo. Ver `QuienLoArregla`. */
  quien: QuienLoArregla;
  /** La familia reconocida. Para tests, métricas y para no repintar. */
  familia: FamiliaDeError;
  /**
   * TODO lo que hace falta para diagnosticar: SQLSTATE, cuerpo de OpenAI,
   * status HTTP, mensaje original en inglés. **Nunca se pinta.** Va al
   * registro (`registrarError`).
   */
  detalleTecnico: string;
}

/* -------------------------------------------------------------------------- */
/* Lectura del error crudo, venga en la forma que venga                        */
/* -------------------------------------------------------------------------- */

/**
 * Lo que conseguimos leer de un error sea cual sea su origen: una excepción
 * del SDK de IA, un `PostgrestError`, un `ZodError`, un `DOMException` de
 * abort, o cualquier cosa que alguien haya lanzado con `throw "texto"`.
 */
interface ErrorLeido {
  /** `error.name` si lo hay (`"AI_APICallError"`, `"AbortError"`, `"ZodError"`…). */
  nombre: string;
  /** El texto del error, ya desenvuelto de los reintentos. */
  mensaje: string;
  /** SQLSTATE de Postgres (`"23505"`) o código del proveedor (`"PGRST301"`). */
  codigo: string;
  /** Status HTTP si el error lo trae (`429`, `401`…). */
  status: number | undefined;
  /** Cuerpo de la respuesta del proveedor, si lo trae. */
  cuerpo: string;
  /** Todo lo anterior junto, en minúsculas, para buscar por substring. */
  buscable: string;
}

/** Lee un campo de un objeto sin que TypeScript se queje ni explote en null. */
function campo(valor: unknown, clave: string): unknown {
  if (valor === null || typeof valor !== "object") return undefined;
  return (valor as Record<string, unknown>)[clave];
}

function comoTexto(valor: unknown): string {
  if (valor === null || valor === undefined) return "";
  if (typeof valor === "string") return valor;
  if (typeof valor === "number" || typeof valor === "boolean") return String(valor);
  try {
    return JSON.stringify(valor);
  } catch {
    // Referencias circulares: mejor una pista que una excepción dentro del
    // manejador de excepciones.
    return "[objeto no serializable]";
  }
}

/**
 * Desenvuelve las capas que el AI SDK pone encima del error de verdad.
 *
 * `RetryError` guarda el error real en `lastError` y se presenta como
 * «Failed after 3 attempts. Last error: …». Si nos quedáramos en la capa de
 * fuera, un `insufficient_quota` tras dos reintentos parecería un fallo
 * genérico de reintentos y el entrenador no sabría que tiene que recargar.
 * `cause` cubre el caso general de errores encadenados.
 */
function desenvolver(error: unknown, profundidad = 0): unknown {
  if (profundidad > 5) return error;
  const interno = campo(error, "lastError") ?? campo(error, "cause");
  if (interno === undefined || interno === null) return error;
  // Solo bajamos si la capa de dentro tiene pinta de error: si no, la de fuera
  // ya es lo más concreto que hay.
  if (typeof interno !== "object" && typeof interno !== "string") return error;
  return desenvolver(interno, profundidad + 1);
}

function leerError(errorOriginal: unknown): ErrorLeido {
  const error = desenvolver(errorOriginal);

  const nombre = comoTexto(campo(error, "name"));
  const mensaje =
    typeof error === "string" ? error : comoTexto(campo(error, "message"));
  const codigo = comoTexto(
    campo(error, "code") ?? campo(campo(error, "data"), "code"),
  );
  const statusCrudo =
    campo(error, "statusCode") ?? campo(error, "status") ?? campo(error, "httpStatus");
  const status = typeof statusCrudo === "number" ? statusCrudo : undefined;
  const cuerpo = comoTexto(campo(error, "responseBody") ?? campo(error, "data"));
  // `details`/`hint` los trae PostgREST y son justo lo que hace falta para
  // diagnosticar un fallo de escritura; no se pintan, pero sí se buscan y se
  // registran.
  const detalles = comoTexto(campo(error, "details"));
  const pista = comoTexto(campo(error, "hint"));

  // `type`: el tipo de error de Anthropic que el SDK oficial deja en el error
  // (`billing_error`, `rate_limit_error`…); `url`: a quién se llamó (el AI SDK
  // la guarda en `APICallError`), que es lo que dice de qué proveedor es.
  const tipo = comoTexto(campo(error, "type"));
  const url = comoTexto(campo(error, "url"));

  const buscable = [nombre, mensaje, codigo, tipo, url, cuerpo, detalles, pista]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  return {
    nombre,
    mensaje: mensaje || comoTexto(error),
    codigo,
    status,
    cuerpo: [cuerpo, detalles, pista].filter(Boolean).join(" · "),
    buscable,
  };
}

/* -------------------------------------------------------------------------- */
/* La clasificación                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Los textos, uno por familia. Separados de la lógica a propósito: así se leen
 * todos de un vistazo y se ve si alguno se ha quedado sin decir qué hacer.
 *
 * Reglas que cumplen TODOS (y los tests lo comprueban):
 *   - tutean al entrenador (la pantalla le habla de tú),
 *   - no contienen jerga (RLS, JWT, SQLSTATE, token, schema, quota…),
 *   - terminan diciendo qué hacer ahora.
 */
const TEXTOS: Record<FamiliaDeError, { mensaje: string; quien: QuienLoArregla }> = {
  "ia-sin-credito": {
    // El caso que destapó todo esto. Lo importante no es que esté en español:
    // es que entienda que NO es un fallo de la app y que la pelota está en su
    // tejado, con el sitio exacto al que ir.
    mensaje:
      "La inteligencia artificial se ha quedado sin saldo, así que ahora mismo no puede " +
      "generar nada. No es un fallo de la aplicación: es la cuenta de inteligencia artificial " +
      "que hay detrás (Anthropic, la de Claude; OpenAI solo para la voz y la búsqueda), y se " +
      "arregla añadiéndole crédito desde su panel de facturación. " +
      "Mientras tanto, todo lo que no use la IA sigue funcionando con normalidad.",
    quien: "tuyo",
  },
  "ia-saturada": {
    mensaje:
      "La inteligencia artificial está saturada en este momento y ha rechazado la petición. " +
      "No has hecho nada mal y no hay que tocar nada: espera un minuto y vuelve a pedírmelo.",
    quien: "esperar",
  },
  "ia-sin-acceso": {
    mensaje:
      "La aplicación no consigue identificarse ante la inteligencia artificial, así que no " +
      "puede pedirle nada. Esto es cosa nuestra, no tuya, y no se arregla desde la pantalla: " +
      "avísanos y lo miramos.",
    quien: "nuestro",
  },
  "ia-tardo-demasiado": {
    mensaje:
      "La inteligencia artificial ha tardado más de lo que esperamos y he cortado la espera " +
      "para no dejarte la pantalla colgada. No se ha guardado nada a medias. " +
      "Vuelve a pedírmelo; si insiste en tardar, pídemelo en trozos más pequeños.",
    quien: "esperar",
  },
  "ia-respuesta-inservible": {
    mensaje:
      "La inteligencia artificial ha contestado algo que no encaja con lo que le pedí, así que " +
      "lo he descartado en vez de enseñarte algo a medias. No se ha guardado nada. " +
      "Vuelve a pedírmelo, a ser posible concretando un poco más.",
    quien: "esperar",
  },
  "sesion-caducada": {
    mensaje:
      "Tu sesión ha caducado, por eso no he podido cargar los datos. " +
      "Vuelve a entrar con tu usuario y podrás seguir donde lo dejaste.",
    quien: "tuyo",
  },
  "sin-permiso": {
    mensaje:
      "No tienes permiso para hacer este cambio, así que no se ha guardado nada. " +
      "Si crees que deberías poder hacerlo, avísanos.",
    quien: "nuestro",
  },
  "ya-existe": {
    mensaje:
      "Ya existe algo registrado con esos mismos datos, y no se puede duplicar. " +
      "Cambia lo que lo distingue —el nombre, la fecha o el número— y vuelve a guardar.",
    quien: "tuyo",
  },
  "dato-invalido": {
    mensaje:
      "Alguno de los datos no es válido y por eso no se ha guardado nada. " +
      "Revisa lo que has rellenado, sobre todo lo que hayas elegido de una lista, " +
      "y vuelve a intentarlo.",
    quien: "tuyo",
  },
  "base-tardo-demasiado": {
    mensaje:
      "La consulta ha tardado demasiado y se ha cortado sola. No se ha guardado nada. " +
      "Vuelve a intentarlo; si estabas pidiendo un periodo muy largo, acórtalo.",
    quien: "esperar",
  },
  "ya-no-existe": {
    mensaje:
      "Eso que pedías ya no está: o se ha borrado, o ha cambiado de sitio desde que " +
      "abriste esta pantalla. Refresca la página para ver cómo está ahora y vuelve a intentarlo.",
    quien: "tuyo",
  },
  "sin-conexion": {
    mensaje:
      "No he conseguido conectar para hacer esa operación, así que no se ha guardado nada. " +
      "Comprueba tu conexión y vuelve a intentarlo en un momento.",
    quien: "esperar",
  },
  "formulario-invalido": {
    mensaje:
      "Faltan datos o alguno no tiene el formato que esperaba, así que no se ha guardado nada. " +
      "Revisa lo que has rellenado y vuelve a intentarlo.",
    quien: "tuyo",
  },
  desconocido: {
    // El más importante de escribir bien: es el que se lleva todo lo que no
    // supimos reconocer. No puede decir "inténtalo de nuevo" y callarse —
    // tiene que dejar claro que el fallo está fichado y que no es culpa suya.
    mensaje:
      "Algo ha fallado y no he sabido decirte qué. No se ha guardado nada a medias. " +
      "Ha quedado anotado por dentro con todo el detalle: vuelve a intentarlo y, " +
      "si te vuelve a pasar, avísanos y lo miramos con eso.",
    quien: "nuestro",
  },
};

/**
 * ¿Este texto YA salió de esta puerta?
 *
 * Hace falta porque la puerta se cruza dos veces a propósito: el servidor
 * traduce, el texto viaja por la red o se envuelve en un `new Error(...)`, y el
 * cliente vuelve a llamar por si acaso (el segundo cinturón de
 * `chat-thread.tsx`). Sin esto, la segunda pasada no reconocería su propia
 * frase —no lleva ningún código dentro—, la mandaría a "desconocido" y
 * sustituiría «la IA se ha quedado sin saldo» por «algo ha fallado y no he
 * sabido decirte qué». La traducción buena se perdería justo por traducir de
 * más.
 *
 * Se reconoce por el texto y no por un marcador oculto porque el texto es lo
 * único que sobrevive a `new Error(mensaje)`, que es como cruza de verdad.
 */
function familiaYaTraducida(error: unknown): FamiliaDeError | null {
  const texto =
    typeof error === "string" ? error : comoTexto(campo(error, "message"));
  if (!texto) return null;
  for (const familia of Object.keys(TEXTOS) as FamiliaDeError[]) {
    if (texto.includes(TEXTOS[familia].mensaje)) return familia;
  }
  return null;
}

/**
 * ¿Este texto parece una frase que alguien escribió PARA el entrenador?
 *
 * Existe por un fallo que se vio al cablear la puerta en 31 sitios: la app
 * tiene muchísimas frases buenas en español escritas a mano y lanzadas con
 * `throw new Error("…")` desde fuera de este módulo. Como no salen de aquí,
 * `familiaYaTraducida` no las reconoce, caían en "desconocido" y la puerta las
 * SUSTITUÍA por el genérico. O sea: traducir empeoraba el mensaje.
 *
 * El ejemplo que lo destapó, de `lib/knowledge/ingest.ts`:
 *
 *     "El documento no produjo ningún fragmento indexable. Revisa que tenga
 *      texto y encabezados."
 *
 * Eso es exactamente lo que el encargo pide —español, sin jerga, y le dice qué
 * mirar— y perderlo por pasarlo por la puerta sería el peor de los mundos.
 *
 * El criterio es deliberadamente CONSERVADOR: ante la duda, NO se conserva, y
 * el texto acaba en el genérico. Prefiero una frase genérica de más que dejar
 * escapar un `error.message` crudo, que es justo lo que vinimos a tapar.
 */
function pareceEscritoParaElCoach(texto: string): boolean {
  const t = texto.trim();
  // Demasiado corto para ser una frase ("Error", "Not found", "?").
  if (t.length < 20) return false;
  // PUNTUACIÓN: el discriminante que de verdad separa una frase escrita para
  // alguien de un mensaje técnico en español. Quien escribe para el entrenador
  // empieza en mayúscula y cierra con punto; quien lanza un error interno
  // escribe «el modelo no respondió» o «la consulta falló». Sin esta regla se
  // colaba justo eso — lo cazó `lib/ai/swim/edit-part.test.ts`, que exige que
  // el texto del modelo NO llegue al coach.
  if (!/^[A-ZÁÉÍÓÚÑ¿¡]/.test(t)) return false;
  if (!/[.!?]$/.test(t)) return false;
  // Marcas de que es un volcado técnico y no una frase.
  if (/[{}[\]]|https?:\/\/|\bat\s+\w+\.\w+|\b[A-Z]{2,}_[A-Z_]+\b/.test(t)) return false;
  // SQLSTATE, códigos de PostgREST, nombres de tabla entre comillas dobles.
  if (/\b(PGRST\d+|\d{5})\b|"\w+"|`\w+`/.test(t)) return false;
  // Frases típicas del inglés de los proveedores. Si aparece una, no es suya.
  if (
    /\b(error|failed|invalid|unexpected|cannot|could not|must|should|expected|received|violates|constraint|null|undefined|request|response|token|timeout)\b/i.test(
      t,
    ) &&
    !/[áéíóúñ¿¡]/i.test(t)
  ) {
    return false;
  }
  // Y tiene que parecer español: o lleva tildes/eñes, o lleva suficientes
  // palabras funcionales del idioma como para no ser una coincidencia.
  if (/[áéíóúñ¿¡]/i.test(t)) return true;
  const funcionales = t
    .toLowerCase()
    .match(/\b(el|la|los|las|un|una|de|del|que|no|se|con|para|por|en|y|o|su|tu|hay|está|este|esta)\b/g);
  return (funcionales?.length ?? 0) >= 3;
}

/**
 * ¿Es el 429 de «no te queda crédito» y no el de «vas muy rápido»?
 *
 * OpenAI lo dice de DOS formas: la clásica (`insufficient_quota`, «exceeded
 * your current quota») y la de las cuentas de prepago, que es la que llega hoy
 * («You have no credits remaining. Add credits to continue…», medido el
 * 11-oct). Sin la segunda, el copiloto se quedaba en «error del modelo» y el
 * entrenador no sabía que bastaba con recargar.
 */
function esSinCredito(leido: ErrorLeido): boolean {
  return (
    // Anthropic (formatos de su referencia de errores, no inventados): sin
    // crédito es `billing_error` (402) o un 400 `invalid_request_error` con
    // «Your credit balance is too low to access the Anthropic API» (el que se
    // ve hoy con prepago; el mensaje es la única señal en ese caso); el tope
    // de gasto mensual llega como 429 `rate_limit_error` con
    // `error.details.error_code = enforced_spend_limit_reached` y tampoco se
    // pasa esperando un minuto: es cosa de su cuenta.
    leido.buscable.includes("billing_error") ||
    leido.status === 402 ||
    leido.buscable.includes("credit balance is too low") ||
    leido.buscable.includes("enforced_spend_limit_reached") ||
    leido.buscable.includes("insufficient_quota") ||
    leido.buscable.includes("no credits remaining") ||
    leido.buscable.includes("add credits to continue") ||
    leido.buscable.includes("exceeded your current quota") ||
    leido.buscable.includes("billing_hard_limit_reached") ||
    leido.buscable.includes("check your plan and billing")
  );
}

/**
 * Reconoce la familia del fallo. Separada de los textos para poder probarla
 * sola, y ordenada de lo MÁS específico a lo más genérico: un 429 de OpenAI es
 * dos familias distintas según el cuerpo, así que el crédito se mira antes que
 * el ritmo.
 */
export function clasificarError(error: unknown): FamiliaDeError {
  // Antes que nada: si ya pasó por aquí, la familia es la que ya se decidió.
  const yaTraducida = familiaYaTraducida(error);
  if (yaTraducida) return yaTraducida;

  const leido = leerError(error);
  const b = leido.buscable;

  /* --- IA ---------------------------------------------------------------- */

  // Antes que nada: sin crédito. Llega como 429 igual que la saturación, pero
  // lo que tiene que hacer el entrenador es lo contrario (recargar, no esperar).
  if (esSinCredito(leido)) return "ia-sin-credito";

  if (
    leido.status === 429 ||
    b.includes("rate_limit") ||
    b.includes("rate limit") ||
    b.includes("too many requests") ||
    b.includes("overloaded") ||
    b.includes("server_error") ||
    leido.status === 503 ||
    leido.status === 529
  ) {
    return "ia-saturada";
  }

  // Un 401/403 del proveedor de IA es clave mala; el mismo status contra
  // Supabase es sesión caducada. Se distinguen por quién lo manda.
  const esDeLaIa =
    b.includes("api.openai.com") ||
    b.includes("api.anthropic.com") ||
    b.includes("anthropic") ||
    b.includes("authentication_error") ||
    b.includes("ai_apicallerror") ||
    b.includes("ai_loadapikeyerror") ||
    b.includes("openai") ||
    b.includes("api key");
  if (esDeLaIa && (leido.status === 401 || leido.status === 403)) return "ia-sin-acceso";
  if (b.includes("api key") || b.includes("apikey") || b.includes("invalid_api_key")) {
    return "ia-sin-acceso";
  }

  if (
    leido.nombre === "AbortError" ||
    leido.nombre === "TimeoutError" ||
    b.includes("presupuesto de") || // el texto de generate-object-guarded
    b.includes("aborted") ||
    b.includes("timeout") ||
    b.includes("timed out")
  ) {
    // Un 57014 es la BASE, no la IA: se mira después, pero hay que sacarlo de
    // aquí antes de responder «la IA tardó».
    if (leido.codigo === "57014" || b.includes("statement timeout")) {
      return "base-tardo-demasiado";
    }
    return "ia-tardo-demasiado";
  }

  if (
    b.includes("no object generated") ||
    b.includes("ai_noobjectgeneratederror") ||
    b.includes("ai_typevalidationerror") ||
    b.includes("ai_jsonparseerror") ||
    b.includes("could not parse the response")
  ) {
    return "ia-respuesta-inservible";
  }

  /* --- Base de datos ----------------------------------------------------- */

  if (leido.codigo === "57014" || b.includes("statement timeout")) {
    return "base-tardo-demasiado";
  }

  // PGRST301 = el JWT llegó y lo rechazaron. Ver lib/athletes/query-errors.ts,
  // que midió que una consulta `head: true` no deja ni mensaje ni código: por
  // eso el status también cuenta.
  if (
    leido.codigo === "PGRST301" ||
    b.includes("jwt expired") ||
    b.includes("jwt") ||
    b.includes("not authenticated") ||
    b.includes("no suitable key") ||
    // Las actions lo lanzan así, en español: «Sesión expirada. Vuelve a
    // iniciar sesión.», «Sesión caducada: vuelve a entrar…», «Sesión inválida.»
    b.includes("sesión caducada") ||
    b.includes("sesion caducada") ||
    b.includes("sesión expirada") ||
    b.includes("sesion expirada") ||
    b.includes("sesión inválida") ||
    b.includes("no autenticado") ||
    leido.status === 401
  ) {
    return "sesion-caducada";
  }

  // 42501 = insufficient_privilege. La RLS que NIEGA una escritura se presenta
  // como «new row violates row-level security policy».
  if (
    leido.codigo === "42501" ||
    b.includes("row-level security") ||
    b.includes("row level security") ||
    b.includes("violates row-level") ||
    b.includes("permission denied") ||
    b.includes("insufficient_privilege") ||
    // Lo lanzan a mano varias actions («Unauthorized: solo los entrenadores…»)
    // y sin esto caía en "desconocido".
    b.includes("unauthorized") ||
    b.includes("no autorizado") ||
    b.includes("sin permiso") ||
    leido.status === 403
  ) {
    return "sin-permiso";
  }

  if (
    leido.codigo === "23505" ||
    b.includes("duplicate key") ||
    b.includes("already exists") ||
    b.includes("unique constraint")
  ) {
    return "ya-existe";
  }

  if (
    leido.codigo === "23503" ||
    leido.codigo === "23514" ||
    leido.codigo === "23502" ||
    leido.codigo === "22P02" ||
    b.includes("foreign key") ||
    b.includes("violates check constraint") ||
    b.includes("not-null constraint") ||
    b.includes("invalid input syntax")
  ) {
    return "dato-invalido";
  }

  /* --- Red y validación -------------------------------------------------- */

  // 404 va DESPUÉS de los códigos de Postgres a propósito: un PGRST116 («no
  // rows») viaja con status 406/404 según la versión y no es lo mismo que una
  // ruta que no encuentra el recurso.
  if (leido.status === 404 || b.includes("no encontrado") || b.includes("not found")) {
    return "ya-no-existe";
  }

  if (
    b.includes("fetch failed") ||
    b.includes("econnrefused") ||
    b.includes("enotfound") ||
    b.includes("econnreset") ||
    b.includes("etimedout") ||
    b.includes("network error") ||
    b.includes("failed to fetch")
  ) {
    return "sin-conexion";
  }

  if (
    leido.nombre === "ZodError" ||
    b.includes("zoderror") ||
    b.includes("invalid_type") ||
    b.includes("required") ||
    b.includes("expected string") ||
    b.includes("expected number")
  ) {
    return "formulario-invalido";
  }

  return "desconocido";
}

/* -------------------------------------------------------------------------- */
/* La puerta                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * LA PUERTA. Convierte cualquier fallo en algo que el entrenador puede leer y
 * con lo que puede decidir, y deja el detalle crudo aparte para el registro.
 *
 * `queIntentaba` es opcional y va DELANTE de la frase, en su idioma y en
 * segunda persona, para que sepa qué se quedó sin hacer. Tiene que ser lo que
 * él estaba haciendo («No he podido crear la sesión de natación»), nunca el
 * nombre de la función ni de la tabla.
 */
export function describirParaElCoach(
  error: unknown,
  queIntentaba?: string,
): ErrorParaElCoach {
  const familia = clasificarError(error);
  const { mensaje, quien } = TEXTOS[familia];
  const leido = leerError(error);

  const prefijo = queIntentaba?.trim();

  // Segunda pasada por la puerta: el texto ya es bueno y puede traer YA su
  // propio «qué intentabas». Se devuelve intacto; volver a prefijarlo daría
  // «No he podido X. No he podido X. La IA se ha quedado sin saldo…».
  const yaTraducido = familiaYaTraducida(error) !== null;

  // Frase escrita a mano PARA el entrenador, fuera de este módulo. Se respeta
  // en vez de aplastarla con el genérico: la app está llena de ellas y son
  // MÁS concretas que cualquier cosa que pueda decir aquí una familia que, por
  // definición, no supo reconocer el error. Solo aplica a "desconocido": si la
  // familia se reconoció, su texto es mejor porque además dice qué hacer.
  const suya =
    !yaTraducido && familia === "desconocido" && pareceEscritoParaElCoach(leido.mensaje);

  const cuerpo = suya ? leido.mensaje.trim() : mensaje;
  const texto = yaTraducido
    ? leido.mensaje
    : prefijo
      ? `${prefijo.replace(/[.:]+$/, "")}. ${cuerpo}`
      : cuerpo;

  const detalle = [
    prefijo ? `intentaba=${prefijo}` : "",
    `familia=${familia}`,
    leido.nombre ? `nombre=${leido.nombre}` : "",
    leido.codigo ? `codigo=${leido.codigo}` : "",
    leido.status !== undefined ? `status=${leido.status}` : "",
    leido.mensaje ? `mensaje=${leido.mensaje}` : "",
    leido.cuerpo ? `cuerpo=${leido.cuerpo}` : "",
  ]
    .filter(Boolean)
    .join(" | ");

  return { mensaje: texto, quien, familia, detalleTecnico: detalle };
}

/**
 * La misma puerta cuando el llamante solo quiere la frase: un `toast.error`,
 * un `{ ok: false, error }`, un globo del chat.
 *
 * Existe para que nadie tenga la excusa de escribir su propia traducción por
 * no querer desestructurar. Si además hay que registrar el detalle (y en el
 * servidor SIEMPRE hay que), lo suyo es `registrarError` de
 * `lib/errores-registro.ts`, que hace las dos cosas.
 */
export function mensajeParaElCoach(error: unknown, queIntentaba?: string): string {
  return describirParaElCoach(error, queIntentaba).mensaje;
}

/* -------------------------------------------------------------------------- */
/* La puerta de los FORMULARIOS (lo que valida Zod)                            */
/* -------------------------------------------------------------------------- */

/**
 * ── El hecho medido ───────────────────────────────────────────────────────
 *
 * `ZodError.message` NO es una frase: es `JSON.stringify(issues, null, 2)`.
 * Comprobado contra el zod 4.4.3 que hay instalado —
 * `z.object({ id: z.string().uuid() }).safeParse({ id: "x" }).error.message`
 * devuelve, letra por letra:
 *
 *     [
 *       {
 *         "origin": "string",
 *         "code": "invalid_format",
 *         "format": "uuid",
 *         "pattern": "/^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-…)$/",
 *         "path": ["id"],
 *         "message": "Invalid UUID"
 *       }
 *     ]
 *
 * Y ESO es lo que salía por un `toast.error` en la cara del entrenador cada vez
 * que una server action hacía `return { ok: false, error: parsed.error.message }`
 * —unas setenta veces repartidas por periodización y biblioteca—: un array
 * JSON, en inglés, con la expresión regular del UUID dentro.
 *
 * ── Lo que esta función NO hace: traducir lo que ya estaba en español ──────
 *
 * Muchos schemas del proyecto ya traen su frase escrita a mano («ID inválido.»,
 * «Código de zona inválido.», «El énfasis de calidad va de -2 a +2.») y el JSON
 * se las comía exactamente igual que a las de Zod: el entrenador nunca las
 * llegó a leer. Así que aquí se RESPETAN, y solo se sustituye lo que Zod
 * escribe por su cuenta, en inglés.
 *
 * Esa lista de mensajes por defecto no está supuesta: sale de leer
 * `node_modules/zod/v4/locales/en.js`, que es el fichero que los produce, y
 * cubre sus doce ramas («Invalid input…», «Too big/small: expected…»,
 * «Invalid option: expected one of…», «Invalid UUID», «Unrecognized keys:…»…).
 * Todo lo que no case con esa lista se da por bueno: si alguien se molestó en
 * escribir un mensaje, sabe mejor que nosotros qué le pasa a ese campo.
 */

/** Lo que nos interesa de un issue de Zod, leído por su FORMA. */
interface IssueLeido {
  /** `"invalid_type"`, `"too_big"`, `"invalid_value"`… */
  codigo: string;
  /** El texto del issue: el de Zod en inglés, o el que escribió el schema. */
  mensaje: string;
  /** Dónde falló: `["changes", 0, "planned_duration_s"]`, o `[]` si es la raíz. */
  ruta: unknown[];
  /** `"string"`, `"number"`, `"array"`… para saber si un mínimo es de tamaño. */
  origen: string;
  /** `"uuid"`, `"regex"`, `"email"`… solo en `invalid_format`. */
  formato: string;
  minimo: unknown;
  maximo: unknown;
}

/**
 * ¿Esto es un `ZodError`? Se reconoce por la FORMA —un `issues` que es un array
 * con algo dentro— y no con `instanceof ZodError`, por la misma razón que el
 * resto de este fichero: el error puede venir serializado desde el servidor, y
 * además `instanceof` falla en cuanto hay dos copias de zod en el árbol.
 *
 * Acepta también el resultado entero de `safeParse` (`{ success, error }`),
 * porque es lo que el llamante tiene más a mano y confundirse ahí no debería
 * costarle al entrenador un JSON en pantalla.
 */
function leerIssues(error: unknown): IssueLeido[] | null {
  const crudos = campo(error, "issues") ?? campo(campo(error, "error"), "issues");
  if (!Array.isArray(crudos)) return null;

  const leidos: IssueLeido[] = [];
  for (const crudo of crudos) {
    if (crudo === null || typeof crudo !== "object") continue;
    const ruta = campo(crudo, "path");
    leidos.push({
      codigo: comoTexto(campo(crudo, "code")),
      mensaje: comoTexto(campo(crudo, "message")),
      ruta: Array.isArray(ruta) ? ruta : [],
      origen: comoTexto(campo(crudo, "origin")),
      formato: comoTexto(campo(crudo, "format")),
      minimo: campo(crudo, "minimum"),
      maximo: campo(crudo, "maximum"),
    });
  }
  return leidos.length > 0 ? leidos : null;
}

/**
 * Los mensajes que escribe Zod cuando el schema no dice nada. Copiados de sus
 * doce ramas en `node_modules/zod/v4/locales/en.js` (v4), más las de la v3 por
 * si alguna dependencia la arrastra a un rincón. Son los únicos que hay que
 * tapar.
 */
const ZOD_POR_DEFECTO: RegExp[] = [
  // v4
  /^Invalid input\b/, // invalid_type, invalid_value de un solo valor, invalid_union
  /^Invalid option: expected one of\b/, // los enum
  /^Too (big|small): expected\b/,
  /^Invalid string: must (start with|end with|include|match)\b/,
  /^Invalid number: must be a multiple of\b/,
  /^Unrecognized keys?:/,
  /^Invalid key in\b/,
  /^Invalid value in\b/,
  /^Invalid discriminator value\./,
  /^Invalid [A-Za-z0-9 .-]+$/, // "Invalid UUID", "Invalid email address", "Invalid ISO date"…
  // v3
  /^Required$/,
  /^Expected .+, received .+$/,
  /^(String|Number|Array|Date) must /,
  /^Invalid enum value\./,
];

/** Letras y signos que solo aparecen escribiendo en español. */
const RASGOS_DEL_ESPANOL = /[áéíóúüñÁÉÍÓÚÜÑ¿¡]/;

/**
 * ¿El mensaje de este issue lo escribió el proyecto (y por tanto vale tal
 * cual) o lo escribió Zod en inglés (y hay que taparlo)?
 *
 * Se da por bueno lo que lleve rasgos del español y lo que no case con ningún
 * patrón por defecto de Zod. El sesgo es deliberado: colar un «Invalid UUID»
 * se nota al instante, pero tirar un «ID inválido.» que alguien escribió a
 * mano deja al entrenador con menos información de la que ya tenía.
 */
function esMensajePropio(mensaje: string): boolean {
  const texto = mensaje.trim();
  if (!texto) return false;
  if (RASGOS_DEL_ESPANOL.test(texto)) return true;
  return !ZOD_POR_DEFECTO.some((patron) => patron.test(texto));
}

/**
 * Los nombres técnicos de los campos, dichos como se dicen en la pantalla.
 *
 * Solo están los que se ha podido comprobar. Los que no están salen con su
 * nombre crudo A PROPÓSITO: usar una palabra suya con un sentido que no es el
 * suyo confunde más que enseñar el nombre técnico —ya pasó con «celda» y
 * «bloque», que en el código significan otra cosa—, así que aquí no se
 * adivina. Para añadir uno: mirar primero cómo lo llama la pantalla.
 */
const NOMBRES_DE_CAMPO: Record<string, string> = {
  athlete_id: "el atleta",
  athleteId: "el atleta",
  coach_note: "la nota",
  coach_notes: "las notas",
  notes: "las notas",
  start_date: "la fecha de inicio",
  end_date: "la fecha de fin",
  event_date: "la fecha del evento",
  event_type: "el tipo de evento",
  target_event: "el evento objetivo",
  week_start: "el inicio de la semana",
  week_index: "el número de semana",
  weeks: "las semanas",
  meso_weeks: "las semanas",
  mesoWeeks: "las semanas",
  day_of_week: "el día de la semana",
  dayOfWeek: "el día de la semana",
  disciplineCode: "la disciplina",
  discipline_code: "la disciplina",
  methodology_code: "la metodología",
  phase_code: "la fase",
  plan_phase: "la fase",
  zone: "la zona",
  reps: "las repeticiones",
  duration_s: "la duración",
  planned_duration_s: "la duración",
  distance_m: "la distancia",
  planned_distance_m: "la distancia",
  planned_sessions_count: "el número de sesiones",
  deload_week: "la semana de descarga",
  deload_pct: "el porcentaje de descarga",
  load_factor: "el factor de carga",
  objectiveText: "el objetivo",
  intentText: "la intención",
  qualityEmphasis: "el énfasis de calidad",
};

/** Un número (o un bigint) como texto; `null` si no hay número que decir. */
function comoNumeroTexto(valor: unknown): string | null {
  if (typeof valor === "number" && Number.isFinite(valor)) return String(valor);
  if (typeof valor === "bigint") return valor.toString();
  return null;
}

/**
 * Nombra el campo a partir de la ruta del issue. Se coge el ÚLTIMO trozo que
 * sea texto porque es el más concreto: en `["changes", 0, "planned_duration_s"]`
 * lo que le importa al entrenador es la duración, no la lista que la contiene.
 */
function nombreDelCampo(ruta: unknown[]): string | null {
  let clave: string | null = null;
  for (const trozo of ruta) {
    if (typeof trozo === "string" && trozo.length > 0) clave = trozo;
  }
  if (clave === null) return null;

  const conocido = NOMBRES_DE_CAMPO[clave];
  if (conocido) return conocido;

  // Última red: el nombre crudo, al menos legible. Señalar el sitio equivocado
  // sería peor que enseñar el nombre de dentro.
  const legible = clave
    .replace(/_/g, " ")
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .toLowerCase();
  return `«${legible}»`;
}

/**
 * «de» + «el …» se dice «del …». Sin esto sale «el valor de el número de
 * sesiones», que es justo la clase de detalle por la que una frase escrita para
 * él suena a máquina.
 */
function de(donde: string): string {
  return donde.startsWith("el ") ? `del ${donde.slice(3)}` : `de ${donde}`;
}

/**
 * La frase concreta de un issue cuyo mensaje venía en inglés. Devuelve `null`
 * cuando no se puede decir nada más concreto que la frase genérica.
 */
function nucleoDelIssue(issue: IssueLeido): string | null {
  const donde = nombreDelCampo(issue.ruta);

  switch (issue.codigo) {
    case "invalid_type": {
      // Zod no separa «falta» de «es de otro tipo»: los dos son `invalid_type`,
      // y lo que los distingue es el «received undefined» del propio mensaje.
      if (/received (undefined|null|nan)/i.test(issue.mensaje)) {
        return donde ? `Falta por rellenar ${donde}.` : "Falta un dato por rellenar.";
      }
      return donde
        ? `No he entendido el valor ${de(donde)}: no tiene la forma que esperaba.`
        : "Uno de los datos no tiene la forma que esperaba.";
    }

    case "too_small": {
      const minimo = comoNumeroTexto(issue.minimo);
      // Un mínimo de 0 o 1 sobre algo que se MIDE (un texto, una lista) no es
      // un rango: es «esto no puede ir vacío».
      const esTamano =
        issue.origen === "string" ||
        issue.origen === "array" ||
        issue.origen === "set" ||
        issue.origen === "map" ||
        issue.origen === "file";
      if (esTamano && (minimo === "0" || minimo === "1")) {
        return donde ? `Falta por rellenar ${donde}.` : "Falta un dato por rellenar.";
      }
      const tope = minimo ? ` (el mínimo es ${minimo})` : "";
      return donde
        ? `El valor ${de(donde)} se queda por debajo de lo permitido${tope}.`
        : `Uno de los valores se queda por debajo de lo permitido${tope}.`;
    }

    case "too_big": {
      const maximo = comoNumeroTexto(issue.maximo);
      const tope = maximo ? ` (el máximo es ${maximo})` : "";
      return donde
        ? `El valor ${de(donde)} se pasa de lo permitido${tope}.`
        : `Uno de los valores se pasa de lo permitido${tope}.`;
    }

    case "invalid_value":
      return donde
        ? `No puedo aceptar ${donde}: no es una de las opciones posibles.`
        : "Uno de los datos no es una de las opciones posibles.";

    case "invalid_format": {
      // Un identificador mal formado casi nunca lo ha escrito él: es la
      // pantalla la que ha mandado mal a qué ficha se refería. Por eso no se le
      // pide que «revise» un campo que no tiene delante.
      if (
        issue.formato.startsWith("uuid") ||
        issue.formato === "guid" ||
        issue.formato === "nanoid" ||
        issue.formato === "cuid" ||
        issue.formato === "cuid2" ||
        issue.formato === "ulid"
      ) {
        return "No he reconocido a qué elemento te referías, así que no me consta sobre qué tenía que trabajar.";
      }
      return donde
        ? `El formato ${de(donde)} no es el que esperaba.`
        : "Uno de los datos no tiene el formato que esperaba.";
    }

    case "unrecognized_keys":
      return "Me han llegado datos que no esperaba en este formulario.";

    case "not_multiple_of":
      return donde
        ? `El valor ${de(donde)} no es uno de los pasos permitidos.`
        : "Uno de los valores no es uno de los pasos permitidos.";

    default:
      return donde ? `No he entendido el valor ${de(donde)}.` : null;
  }
}

/** La coletilla: todo mensaje tiene que terminar diciendo qué hacer ahora. */
const COLA_DE_FORMULARIO = " No se ha guardado nada: revísalo y vuelve a intentarlo.";

/** Pone punto final si no lo trae, para poder encadenar frases sin pegotes. */
function puntuar(texto: string): string {
  const limpio = texto.trim();
  return /[.!?…]$/.test(limpio) ? limpio : `${limpio}.`;
}

/**
 * LA PUERTA DE LOS FORMULARIOS. Convierte un `ZodError` en una frase que el
 * entrenador entiende, y cualquier otra cosa en lo que diga la puerta general.
 *
 * Se usa justo donde antes se escribía `parsed.error.message`:
 *
 *     const parsed = Schema.safeParse(input);
 *     if (!parsed.success) {
 *       return { ok: false, error: mensajeDeFormulario(parsed.error) };
 *     }
 *
 * `siNoSabemos` es la frase del llamante para cuando no se puede decir nada
 * concreto (ni el schema escribió un mensaje, ni el issue deja nombrar el
 * campo). Sirve para poner en contexto lo que él estaba haciendo.
 *
 * Es idempotente con su propia salida —traducir dos veces devuelve el mismo
 * texto—, igual que el resto de esta puerta. Ojo a la frontera:
 * `mensajeParaElCoach` NO reconoce este texto como suyo (no es ninguna de las
 * doce frases de familia), así que estas frases se pintan, no se vuelven a
 * pasar por la puerta general.
 */
export function mensajeDeFormulario(error: unknown, siNoSabemos?: string): string {
  const alternativa = siNoSabemos?.trim();
  const issues = leerIssues(error);

  if (!issues) {
    // Segunda pasada: si el texto ya salió de aquí, se devuelve intacto.
    const texto = typeof error === "string" ? error : comoTexto(campo(error, "message"));
    if (texto.includes(COLA_DE_FORMULARIO.trim())) return texto;

    // No es un fallo de validación: es una caída de red, un permiso, la IA sin
    // saldo… La puerta general ya tiene una frase mejor para cada caso, y solo
    // se la sustituye si ni ella lo reconoce.
    const descrito = describirParaElCoach(error);
    if (descrito.familia === "desconocido" && alternativa) {
      return `${puntuar(alternativa)}${COLA_DE_FORMULARIO}`;
    }
    return descrito.mensaje;
  }

  const primero = issues[0];
  const nucleo = esMensajePropio(primero.mensaje)
    ? puntuar(primero.mensaje)
    : nucleoDelIssue(primero);

  // Decir cuántos quedan evita el juego de arreglar uno y volver a chocar con
  // el siguiente sin saber siquiera que estaba ahí.
  const restantes = issues.length - 1;
  const cuantos =
    restantes === 0
      ? ""
      : restantes === 1
        ? " Hay otro dato más que tampoco encaja."
        : ` Hay ${restantes} datos más que tampoco encajan.`;

  if (nucleo === null) {
    if (alternativa) return `${puntuar(alternativa)}${cuantos}${COLA_DE_FORMULARIO}`;
    // La frase genérica de la familia ya termina diciendo qué hacer: no lleva
    // coletilla encima, que sería decirlo dos veces.
    return TEXTOS["formulario-invalido"].mensaje;
  }

  return `${puntuar(nucleo)}${cuantos}${COLA_DE_FORMULARIO}`;
}
