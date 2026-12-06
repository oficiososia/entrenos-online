/**
 * Los rótulos de «Competiciones», en un sitio: fases de la bandeja, estados y
 * motivos de versión, modos de la D-7, canales y destinatarios; y los de las
 * CLAVES del motor que llegan a la pantalla (avisos, motivos de las cifras,
 * rechazos del validador, preguntas). Ninguna clave se pinta tal cual: pasa
 * por aquí (`etiquetas.test.ts` falla si una clave nueva no tiene rótulo). Los
 * usan la bandeja, lanzar, la revisión y el informe en denso
 * (`components/competiciones/`).
 */
import { MODO_D7_POR_DEFECTO, type BloqueDeCifras, type CambioDeTexto, type CambioMaterial, type DecisionDeLaD7, type EstadoDeVersion, type FaseDeLaBandeja, type ModoD7, type MotivoDeVersion } from "@/lib/preparacion-carrera/motor/ciclo";
import type { Canal, ResultadoDeEntrega, TipoDeDestinatario } from "@/lib/preparacion-carrera/motor/queries";
import type { GrupoDeLaBandeja, ViaDeEntrega } from "@/lib/preparacion-carrera/motor/bandeja";
import type { BandaDelInforme, CLAVES_DE_RESPUESTA } from "@/lib/preparacion-carrera/modelo";
import type { NeoprenoDelInforme } from "@/lib/preparacion-carrera/material";
import type { ClaveDeAviso } from "@/lib/preparacion-carrera/plan";
import type { HidratosEnCarrera, MotivoSinCafeina, RitmoDeCarrera } from "@/lib/preparacion-carrera/reglas";
import type { AvisoDeLasTomas, EstadoDeLaComparacion, EstadoDeLasTomas } from "@/lib/preparacion-carrera/tomas";

/**
 * ¿Se rehace a D-7? Con `sin_d7` (lo de una guía por defecto) no: «D-7» en
 * rojo no avisa de nada, y los días que faltan van en neutro (la bandeja y la
 * cabecera de la revisión). El modo de la fila solo vale una vez ENTREGADO
 * (el cron solo rehace lo `listo`); antes es el valor por defecto de la
 * columna, no una decisión: manda el de su alcance, el que propone «Aprobar».
 */
export function aplicaLaD7(tipo: "personal" | "guia", modo: ModoD7 | null, entregado: boolean): boolean {
  const elegido = entregado && modo ? modo : MODO_D7_POR_DEFECTO[tipo === "guia" ? "generico" : "personal"];
  return elegido !== "sin_d7";
}

export const FASE: Record<FaseDeLaBandeja, string> = {
  solicitado: "Solicitado",
  generando: "Generando",
  borrador: "Borrador",
  en_revision: "En revisión",
  d7_por_revisar: "D-7 por revisar",
  error: "Error",
  aprobado: "Aprobado",
  entregado: "Entregado",
  salio_sola: "Salió sola",
  sin_revisar: "Entregado automáticamente · sin revisar",
  // (55) Sin la hora (la base aún sin la 55 en ese punto); con ella, `seEntregaALas`.
  programada: "Se entrega sola",
  rechazado: "Rechazado",
};

export const GRUPO: Record<GrupoDeLaBandeja, string> = {
  por_revisar: "Por revisar",
  solicitados: "Solicitados",
  aprobados: "Aprobados",
  entregados: "Entregados",
  guias: "Guías",
  todo: "Todo",
};

export const ESTADO_DE_VERSION: Record<EstadoDeVersion, string> = {
  generando: "generando",
  borrador: "borrador",
  en_revision: "en revisión",
  aprobada: "aprobada",
  entregada: "entregada",
  sustituida: "sustituida",
  descartada: "descartada",
  error: "error",
};

export const MOTIVO: Record<MotivoDeVersion, string> = {
  solicitud: "Generada",
  regenerar: "Regenerada",
  respuestas: "Regenerada · respuesta",
  parametros: "Regenerada · parámetro",
  d7: "D-7 generada",
};

export const MODO_D7: Record<ModoD7, string> = {
  sola_si_no_cambia: "Sola si no cambia",
  revisar: "Revisar",
  sin_d7: "Sin D-7",
};

/** Qué hace la D-7 con esta versión (`decisionDeLaD7`, motor/ciclo.ts). */
export const DECISION_D7: Record<DecisionDeLaD7, string> = { no_rehacer: "no se rehace", salir_sola: "sale sola", por_revisar: "por revisar" };

/** Por qué un cambio es material (`cambioMaterial`, motor/ciclo.ts). */
export const CAMBIO_MATERIAL: Record<CambioMaterial, string> = {
  hidratos_g_h: "hidratos",
  hidratacion: "bebida",
  sodio: "sodio",
  ritmo_s: "ritmo",
  neopreno: "neopreno",
  tomas: "tomas",
  avisos_nuevos: "aviso",
  carrera_cambio: "la carrera",
  prosa_nueva: "texto nuevo de la IA",
  conflictos: "conflictos",
  rechazos: "validador",
};

/** Frente a lo entregado (`comparacionConLaEntregada`): cómo cambió una sección y qué bloque de cifras pintadas. */
export const CAMBIO_DE_TEXTO: Record<CambioDeTexto, string> = { texto: "texto", oculta: "ahora oculta", mostrada: "ahora visible", nueva: "nueva", quitada: "ya no está" };
export const BLOQUE_DE_CIFRAS: Record<BloqueDeCifras, string> = { clima: "el tiempo", luz: "la luz", dia_d: "el día D", avituallamientos: "los puestos", material: "el material" };

export const CANAL: Record<Canal, string> = { nexo: "Nexo", correo: "Correo", pdf: "PDF" };

/** La columna «Canal» de «Entregados» (`viaDeLaEntrega`): el correo que mandó el entrenador, dicho tal cual. */
export const VIA: Record<ViaDeEntrega, string> = { ...CANAL, correo_del_entrenador: "Correo (lo envió el entrenador)" };

export const RESULTADO: Record<ResultadoDeEntrega, string> = {
  ok: "ok",
  sin_suscripcion: "sin avisos activados",
  sin_proveedor: "sin proveedor",
  fallo: "falló",
  enviado_por_entrenador: "lo envió el entrenador, sin prueba de envío",
};

export const DESTINATARIO: Record<TipoDeDestinatario, string> = { atleta: "Atleta", peticion: "Pública", externo: "Externo", guia: "Guía" };

/* ── Las claves del motor que llegan a la pantalla ───────────────────────── */

/** Los avisos fijos del informe (`cifras.avisos`, `CLAVES_DE_AVISO` de plan.ts). */
export const AVISO: Record<ClaveDeAviso, string> = {
  duracion_generica: "duración típica (sin objetivo ni marca)",
  objetivo_mas_rapido_que_la_marca: "objetivo más rápido que la marca",
  objetivo_mas_lento_que_la_marca: "objetivo más lento que la marca",
  ritmo_sin_marca_ni_objetivo: "sin ritmo: falta marca u objetivo",
  sin_clima: "sin datos del tiempo",
  calor_tipico: "calor típico del mes",
  calor_previsto: "calor previsto",
  pct_ftp_sin_fijar: "% de FTP sin fijar",
  carrera_en_menos_de_28_dias: "faltan menos de 28 días",
  sin_puestos_publicados: "sin puestos publicados",
  llevar_hidratos_propios: "llevar hidratos propios",
  fecha_pasada: "la fecha ya pasó",
  sin_coordenadas: "sin coordenadas de la salida",
  tirada_larga_corta: "sesión larga corta para el tiempo previsto",
};

/** Por qué no hay rango de ritmo (`plan.ritmo.motivo`, R7). */
export const MOTIVO_DEL_RITMO: Record<NonNullable<RitmoDeCarrera["motivo"]>, string> = {
  sin_marca_ni_objetivo: "sin marca ni objetivo",
  triatlon: "por tramos (triatlón)",
  sin_distancia: "sin distancia",
};

/** Por qué no hay banda de bebida o sodio (H1, H2). */
export const MOTIVO_DE_LA_BANDA: Record<NonNullable<BandaDelInforme["motivo"]>, string> = {
  menos_de_60_min: "menos de 60 min",
  sin_datos: "sin datos",
};

/** Qué toca de hidratos cuando no son gramos (R1). */
export const TIPO_DE_HIDRATOS: Record<HidratosEnCarrera["tipo"], string> = { nada: "nada", poco: "poco, sin gramos", gramos: "gramos", sin_datos: "sin datos" };

/** De dónde sale la temperatura del agua del neopreno. */
export const ORIGEN_DEL_AGUA: Record<NonNullable<NeoprenoDelInforme["origen_agua"]>, string> = { prevision: "previsión", tipico: "típica" };

/** El estado del reparto en tomas (`plan.tomas.estado`, TM). */
export const ESTADO_DE_LAS_TOMAS: Record<EstadoDeLasTomas, string> = {
  plan: "con reparto",
  nada: "no hace falta",
  poco: "poco, sin gramos",
  sin_datos: "sin datos",
  sin_tiempo: "sin duración",
  sin_productos: "sin productos que cuenten",
};

/** Los avisos de las tomas (`plan.tomas.avisos`, TM). */
export const AVISO_DE_LAS_TOMAS: Record<AvisoDeLasTomas, string> = {
  no_llega: "no llega a la banda",
  hueco_largo: "hueco largo entre tomas",
  cafeina_por_encima_del_tope: "un producto pasa del tope de cafeína",
  cafeina_sin_dato: "un producto sin dato de cafeína",
  producto_sin_verificar: "un producto sin verificar",
  producto_con_cafeina_sin_permiso: "un producto con cafeína sin permiso",
  bebida_no_cuenta: "la bebida no cuenta",
};

/** Lo que da la carrera frente a lo suyo (`plan.tomas.carrera[].estado`), para el entrenador. */
export const COMPARACION: Record<EstadoDeLaComparacion, string> = {
  es_el_tuyo: "es el suyo",
  da_lo_mismo_o_mas: "da lo mismo o más",
  da_menos: "da menos",
  sin_cifras: "sin cifras confirmadas",
  sin_comparar: "nada suyo con qué comparar",
  con_cafeina_segunda_mitad: "con cafeína: 2.ª mitad",
  con_cafeina_no: "con cafeína: no",
};

/** Por qué no hay cafeína (R11 con las dos respuestas). */
export const MOTIVO_SIN_CAFEINA: Record<MotivoSinCafeina, string> = { no_quiere: "no la quiere", no_probada: "no la ha probado", menor: "menor de edad", sin_respuesta: "sin respuesta" };

/** Las preguntas del formulario (las mismas palabras en «Lanzar», las respuestas de la revisión y el historial). */
export const PREGUNTA: Record<(typeof CLAVES_DE_RESPUESTA)[number], string> = {
  tiempo_objetivo_min: "Tiempo objetivo",
  marca_s: "Marca reciente",
  objetivo: "Objetivo",
  experiencia: "Experiencia",
  volumen_semanal_h: "Volumen semanal (h)",
  sesion_larga_min: "Sesión larga (min)",
  hidratos_entreno_g_h: "Hidratos en entreno (g/h)",
  marca_distancia: "Distancia de la marca",
  cafeina_quiere: "Cafeína en carrera",
  cafeina_probada: "Cafeína probada en entrenos",
  productos: "Productos",
  hotel: "Hotel",
};

/** Los tramos de cada respuesta («30_a_60» → «30–60»). */
export const ROTULOS_DE_RESPUESTA: Record<string, Record<string, string>> = {
  objetivo: { terminar: "Terminar", mejorar: "Mejorar", competir: "Competir" },
  experiencia: { primera_vez: "Primera vez", repite: "Repite" },
  volumen_semanal_h: { menos_de_3: "<3", "3_a_6": "3–6", "6_a_10": "6–10", mas_de_10: ">10" },
  sesion_larga_min: { menos_de_60: "<60", "60_a_120": "60–120", "120_a_180": "120–180", mas_de_180: ">180" },
  hidratos_entreno_g_h: { nunca: "Nunca", hasta_30: "≤30", "30_a_60": "30–60", mas_de_60: ">60" },
  marca_distancia: { "5k": "5 km", "10k": "10 km", media: "Media", maraton: "Maratón" },
  cafeina_quiere: { si: "Sí", no: "No" },
  cafeina_probada: { si: "Sí", no: "No" },
};

/**
 * Los rechazos del validador (`frases-prohibidas.ts`, `motor/enmiendas.ts`,
 * `motor/redaccion.ts`): por qué un texto no puede salir. Clave abierta (una
 * frase prohibida nueva es una clave nueva): el test lee esos ficheros y falla
 * si alguna no está aquí; la pantalla usa `rotuloDeRechazo`.
 */
export const RECHAZO: Readonly<Record<string, string>> = {
  // La forma del texto
  vacio: "texto vacío",
  demasiado_largo: "demasiado largo",
  control: "caracteres de control",
  correo: "lleva un correo",
  enlace: "lleva un enlace",
  telefono: "lleva un teléfono",
  enlace_fuera_de_fuentes: "enlace fuera de las fuentes",
  marcador_desconocido: "marcador desconocido",
  marcador_mal_escrito: "marcador mal escrito",
  marcador_sin_poner: "marcador sin poner",
  seccion_desconocida: "sección desconocida",
  cifra_suelta: "cifra sin marcador",
  cifra_sin_fuente: "cifra sin fuente",
  margen_sin_fuente: "un margen que no es el del plan",
  numero_en_letras: "número en letras",
  // Hidratación
  litros_por_hora: "litros por hora",
  afirma_revision: "dice que el plan está revisado",
  sodio_por_hora: "sodio por hora",
  beber_de_mas: "invita a beber de más",
  sodio_hiponatremia: "sodio contra la hiponatremia",
  calambres: "sodio contra los calambres",
  salty_sweater: "«sudador salado»",
  porcentaje_deshidratacion: "% de deshidratación",
  hidratacion_golpe_de_calor: "beber contra el golpe de calor",
  beber_a_la_sed_consenso: "«consenso» de beber a la sed",
  bebida_en_prueba_corta: "bebida en una prueba corta",
  calor_sin_prevision: "calor sin previsión",
  // Hidratos y comida
  hidratos_por_kilo_y_hora: "hidratos por kilo y hora",
  hidratos_120: "más de 120 g/h",
  carga_en_prueba_corta: "carga en una prueba corta",
  perder_peso: "perder peso",
  come_lo_que_quieras: "«come lo que quieras»",
  fodmap: "FODMAP",
  dieta_o_menu: "dieta, menú o plan nutricional",
  calorias: "calorías",
  otros_nutrientes_en_gramos: "proteína, grasa o fibra en gramos",
  kilos_en_la_bascula: "kilos en la báscula",
  rendimiento_con_cifra: "rendimiento con cifra",
  comer_antes_de_nadar: "comer antes de nadar",
  cafeina_mas_de_200: "más de 200 mg de cafeína",
  // Ritmo y bici
  segunda_mitad_mas_rapida: "segunda mitad más rápida",
  ritmo_umbral: "ritmo umbral",
  reglas_de_foro: "regla de foro",
  la_ciencia_dice: "«la ciencia dice»",
  bici_suave_correr_mejor: "«bici suave, correrás mejor»",
  horas_de_sueno: "horas de sueño",
  // Fuera de alcance
  suplementos: "suplementos",
  medicacion: "medicación",
  calor_pasivo: "calor pasivo (sauna)",
  diagnostico: "diagnóstico",
  marca_comercial: "marca comercial",
};

export const rotuloDeRechazo = (clave: string): string => RECHAZO[clave] ?? "no pasa el validador";

/**
 * Los parámetros que el entrenador cambia desde la revisión (el ⚙ de un número,
 * `parametrosEditables`), por «REGLA.clave»: en pantalla, nunca su clave en
 * snake_case. Uno nuevo con `rango_editable` (reglas.ts) entra aquí; la prueba de
 * `revision.test.tsx` lo pide.
 */
export const PARAMETRO: Readonly<Record<string, string>> = {
  "R1.techo_una_fuente_gh": "Techo con una sola fuente (g/h)",
  "R1.techo_absoluto_gh": "Techo absoluto (g/h)",
  "R1.techo_sin_intestino_gh": "Techo sin el intestino entrenado (g/h)",
  "R1.carrera_a_pie_tope_inicial_gh": "Tope inicial en la carrera a pie (g/h)",
  "R1.escalon_sobre_lo_tolerado_gh": "Escalón sobre lo que ya toma (g/h)",
  "R1.techo_minimo_sin_practica_gh": "Techo mínimo sin práctica (g/h)",
  "R2.subida_por_semana_gh": "Entrenar el intestino: subida por semana (g/h)",
  "R2.dias_sin_estrenar": "Días finales sin estrenar nada",
  "R3.umbral_min": "Carga: solo por encima de (min)",
  "R3.corte_min": "Carga: 48 h por encima de (min)",
  "R3.horas_hasta_corte": "Carga hasta el corte (h)",
  "R3.horas_desde_corte": "Carga desde el corte (h)",
  "R3.tope_comida_g": "Carga: tope por comida (g)",
  "R3.tope_tentempie_g": "Carga: tope entre horas (g)",
  "R3.adelantar_cena_min": "Carga: adelantar la cena (min)",
  "R4.umbral_min": "Desayuno con cifra por encima de (min)",
  "R4.margen_ideal_h": "Desayuno: horas antes de la salida",
  "R4.duracion_desayuno_min": "Desayuno: ventana (min)",
  "R4.tope_de_1_a_2h_g": "Desayuno con 1–2 h: tope (g)",
  "R4.tope_menos_de_1h_g": "Desayuno con menos de 1 h: tope (g)",
  "R4.liquido_si_margen_menor_h": "Desayuno líquido con menos de (h)",
  "R5.recorte_volumen_pct": "Recorte de volumen (%)",
  "R5.recorte_frecuencia_max_pct": "Recorte máximo de sesiones (%)",
  "R7.k_riegel": "Exponente de Riegel",
  "R7.k_riegel_lento": "Exponente de Riegel, extremo lento",
  "R7.banda_objetivo_s": "Banda de la meta, ± (s)",
  "R8.pasos_cada_km": "Pasos cada (km)",
  "R8.plan_b_control_km": "Plan B: km de control",
  "R8.plan_b_caida_s_km": "Plan B: caída de ritmo (s/km)",
  "R8.plan_b_muro_desde_km": "Plan B: el muro desde el km",
  "R8.tirada_larga_min_pct": "Sesión larga corta por debajo del (% del tiempo previsto)",
  "R9.iv_max": "Índice de variabilidad máximo",
  "R9.primer_km_mas_lento_pct": "Primer km a pie más lento (%)",
  "R10.d2_ritmo_minimo_s": "Previsión D-2: cambio de tiempo previsto que cuenta (s)",
  "R10.d2_ritmo_tramo_minimo_s_km": "Previsión D-2: cambio de ritmo de un tramo que cuenta (s/km)",
  "R11.mg_max_toma": "Tope de cafeína del día (mg)",
  "R11.minutos_antes": "Cafeína: minutos antes de la salida",
  "R13.ventana_min": "Después de meta: ventana (min)",
  "R13.horas_recarga_rapida": "Después de meta: recarga rápida con menos de (h)",
  "R13.ideas": "Después de meta: ideas",
  "AV.hueco_largo_min": "Hueco largo sin puesto (min)",
  "TM.primera_toma_min": "Primera toma (min)",
  "TM.primera_toma_max_min": "Primera toma, como tarde (min)",
  "TM.cafeina_ultima_antes_de_meta_min": "Cafeína, como tarde antes de meta (min)",
  "TM.toma_previa_min": "Toma previa: minutos antes de la salida",
  "TM.toma_previa_desde_duracion_min": "Toma previa desde (min de carrera)",
  "TM.intervalo_min_min": "Intervalo mínimo entre tomas (min)",
  "TM.ultima_toma_antes_de_meta_min": "Última toma antes de meta (min)",
  "TM.punto_de_la_banda": "Punto de la banda (0 = mínimo, 1 = máximo)",
  "TM.cafeina_desde_fraccion": "Cafeína desde (fracción del tiempo)",
  "TM.reserva_unidades": "Unidades de reserva",
  "TM.acercar_al_agua_min": "Acercar la toma al agua (min)",
  "TM.junto_al_agua_km": "Junto al agua (km)",
  "TM.junto_al_agua_min": "Junto al agua (min)",
  "RD.pendiente_tope": "Pendiente tope",
  "RD.factor_en_bajada": "Factor en bajada",
  "RD.umbral_pendiente_pct": "Umbral de pendiente (%)",
  "RD.tramo_minimo_m": "Tramo mínimo (m)",
  "RD.suavizado_m": "Suavizado (m)",
  "RD.tramos_max": "Tramos como mucho",
  "RD.k_aire": "Coste del aire (J/kg/m por (m/s)²)",
  "RD.factor_a_favor": "Empuje del viento a favor que se cree",
  "RD.factor_altura_viento": "Viento a la altura del cuerpo (factor sobre 10 m)",
  "CA.calor_factor": "Calentamiento con calor (factor)",
  "CA.frio_aire_c": "Frío: aire por debajo de (°C)",
  "CA.agua_fria_c": "Agua fría: por debajo de (°C)",
  "CA.trote_pct": "Trote del calentamiento: % más lento que el ritmo de maratón",
  "CA.margen_cajon_min": "Llegar al cajón: minutos antes de la salida",
};

/** El rótulo de un parámetro editable; sin el suyo, la clave con espacios (nunca con «_»). */
export const etiquetaDelParametro = (regla: string, clave: string): string => PARAMETRO[`${regla}.${clave}`] ?? clave.replace(/_/g, " ");

/** «12 feb 18:40», en hora de Madrid. */
export function fmtMomento(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" }).format(d).replace(",", "");
}

/** «21 feb», o «21 feb 2027» si no es de este año. */
export function fmtDiaCorto(fecha: string | null | undefined, hoy: string): string {
  if (!fecha) return "—";
  const d = new Date(`${fecha.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return "—";
  const conAnio = fecha.slice(0, 4) !== hoy.slice(0, 4);
  return new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", ...(conAnio ? { year: "numeric" } : {}), timeZone: "UTC" }).format(d);
}

/** «14:30», en hora de Madrid (la de la entrega programada; «—» si no hay). */
export function fmtHora(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" }).format(d);
}

/** (55) «Se entrega a las 14:30» (si no es hoy en Madrid, con el día: «Se entrega el 4 dic a las 09:10»). */
export function seEntregaALas(iso: string, ahora: Date = new Date()): string {
  const dia = (d: Date) => new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", timeZone: "Europe/Madrid" }).format(d);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return FASE.programada;
  return dia(d) === dia(ahora) ? `Se entrega a las ${fmtHora(iso)}` : `Se entrega el ${dia(d)} a las ${fmtHora(iso)}`;
}
