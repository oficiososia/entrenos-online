// ESPEJO en entrenos-atleta/lib/grupo-social/parametros.ts. Desde el 8-nov-2026 el ORIGINAL es el de Nexo; esta copia es idéntica salvo esta línea (lo vigila espejo-nexo.test.ts).
/**
 * LOS PARÁMETROS de la sección social del grupo: los umbrales que el dueño dijo
 * que son configurables y NO constantes enterradas (spec
 * `docs/specs/grupo-social/PLAN.md` §Insignias). UN concepto, UN sitio.
 *
 * Los que también usa la base de datos (los que deciden QUÉ se comparte o
 * quién entra en un ranking: edad mínima, franjas, semana cumplida, meta)
 * viven además en `private.grupo_social_parametros` (migración
 * `20261101160000_grupo_social.sql`), sembrados con ESTOS valores; el test
 * `parametros.test.ts` falla si se separan. La edad mínima y las franjas NO se
 * pasan como parámetro a las RPC: un cliente podría mandarlas a 0.
 *
 * Los usan `insignias.ts` (puro), `franja.ts`, `semana.ts`, `rankings.ts`, y
 * las pantallas de las dos apps (vitrina, consentimiento).
 */

/** Distancias de «primera vez» por deporte, en METROS. */
export interface HitosDeDistancia {
  natacion: readonly number[];
  carrera: readonly number[];
  ciclismo: readonly number[];
}

/** Desnivel positivo de UNA salida, en METROS (solo donde se sube: carrera y bici). */
export interface HitosDeDesnivel {
  carrera: readonly number[];
  ciclismo: readonly number[];
}

/** Hitos por deporte (natación, carrera, ciclismo) en la unidad que diga cada uno. */
export interface HitosPorDeporte {
  natacion: readonly number[];
  carrera: readonly number[];
  ciclismo: readonly number[];
}

/**
 * Los umbrales de las insignias de «logros» (8-nov-2026): lo que cuenta una
 * sola actividad, lo que se acumula en el mes o el año, y los conteos.
 * Los usa `logros.ts`. Lo que NO es un umbral (la hora de «madrugador», los
 * 30 min de cada pierna del «brick», el mínimo de 50 km de «gran fondo») vive
 * en la base (`grupo_estadisticas`, migración 20261108130000) y aquí solo se
 * documenta.
 */
export interface HitosDeLogros {
  /** «Salida larga»: segundos en movimiento de UNA actividad. */
  salidaLargaSegundos: HitosPorDeporte;
  /**
   * «Gran fondo»: una salida en bici con las dos cosas a la vez. Una escalera
   * (15-nov-2026): cada peldaño, su distancia Y su desnivel. El de 100 km +
   * 1.500 m es el de antes (las ganadas con periodo «ciclismo» son ese).
   */
  granFondo: readonly { distanciaM: number; desnivelM: number }[];
  /** «Brick»: nº de días con bici + carrera (≥ 30 min cada una). */
  brick: readonly number[];
  /** «Triatleta»: nº de semanas con nado + bici + carrera. */
  triatleta: readonly number[];
  /** «Aniversario»: años desde el alta. */
  aniversarioAnios: readonly number[];
  /** «Sesiones»: sesiones de su plan hechas, en total. */
  sesiones: readonly number[];
  /** «Alba» (antes de las 7:00) y «Noche» (desde las 21:00): días con actividad. */
  alba: readonly number[];
  noche: readonly number[];
  /**
   * «Días seguidos»: días consecutivos con actividad. RETIRADA el 15-nov-2026
   * (`rachaDiasSeOtorga: false`): premiaba no descansar (en el histórico, 3 de
   * 7 atletas encadenaban 73-153 días). Los umbrales se quedan para leer el
   * nivel de las ya ganadas; la constancia sana la mide la racha de semanas
   * cumplidas, que respeta el descanso del plan.
   */
  rachaDias: readonly number[];
  rachaDiasSeOtorga: boolean;
  /** «Animador»: aplausos dados y comentarios escritos a compañeros. */
  aplausos: readonly number[];
  comentarios: readonly number[];
  /** «Kilómetros del año» por deporte, en km. */
  kmAnio: HitosPorDeporte;
  /** «Desnivel del mes» (carrera y bici), en metros de D+. */
  desnivelMes: { carrera: readonly number[]; ciclismo: readonly number[] };
}

export interface ParametrosGrupoSocial {
  /** «Semana cumplida»: fracción de lo planificado hecho (0,8 = 80 %). */
  semanaCumplida: number;
  /** Sesiones planificadas mínimas para que una semana cuente (sin ellas, neutra). */
  minimoSesionesSemana: number;
  /** «Mes constante»: fracción del mes hecha (0,85 = 85 %). */
  mesConstante: number;
  /** Sesiones planificadas mínimas para que un mes cuente. */
  minimoSesionesMes: number;
  /** «Vuelta»: por debajo de esta fracción, la semana es «baja» (0,3 = 30 %). */
  vueltaBaja: number;
  /** «Vuelta»: semanas bajas seguidas que hacen falta antes (las lesiones no se miran). */
  vueltaSemanasBajas: number;
  /** «Vuelta»: semanas cumplidas seguidas que la cierran. */
  vueltaSemanasCumplidas: number;
  /**
   * Longitudes de racha (semanas cumplidas seguidas) que dan insignia. Cada una
   * es su clave (`racha_N`): un número nuevo necesita su clave en
   * `CLAVES_INSIGNIA` y en el CHECK de la base.
   */
  rachas: readonly number[];
  /**
   * «Semana cumplida» (15-nov-2026): ya no se da cada semana; se dan las
   * semanas cumplidas acumuladas en el AÑO natural, en estos peldaños.
   */
  semanasCumplidasAnio: readonly number[];
  /** «Mes constante» (15-nov-2026): meses constantes SEGUIDOS (los meses sin plan, neutros). */
  mesesConstantesSeguidos: readonly number[];
  /** «Meta del grupo» (15-nov-2026): semanas del año con la meta del grupo alcanzada y la tuya cumplida. */
  metaDelGrupoAnio: readonly number[];
  /** «Meta del mes» y «Récord del grupo»: se siguen dando cada mes; su NIVEL sale de cuántas veces se tienen. */
  vecesMetaDelMes: readonly number[];
  vecesRecordDelGrupo: readonly number[];
  /** «Agua constante»: nados hechos por semana… */
  aguaNadosPorSemana: number;
  /** …durante tantas semanas seguidas (cada peldaño, una insignia de esa racha). */
  aguaSemanas: readonly number[];
  /** «Primera distancia». */
  hitos: HitosDeDistancia;
  /** «Desnivel»: metros de desnivel positivo en una sola salida. */
  hitosDesnivel: HitosDeDesnivel;
  /** Insignias de logros: umbrales (ver `HitosDeLogros`). */
  logros: HitosDeLogros;
  /** «Mes récord»: meses de histórico ANTES del mes para que cuente. */
  mesRecordMinimoMeses: number;
  /** Meta común del grupo por defecto (0,85 = 85 %); cada grupo puede tener la suya. */
  metaDelGrupo: number;
  /**
   * Con menos miembros con plan esa semana, la meta común no enseña cifras
   * (planificadas, hechas, %), solo si se alcanzó: en un grupo de dos, el
   * agregado deja entrever lo de cada uno.
   */
  metaMinimoParticipantes: number;
  /** Como mucho un aviso de aplausos por destinatario cada tantas horas. */
  ventanaAplausosHoras: number;
  /** Como mucho un aviso de comentario por autor y destinatario cada tantos minutos (y cada comentario avisa una vez). */
  ventanaComentariosMinutos: number;
  /** Menores de esta edad fuera del feed y de los rankings. */
  edadMinima: number;
  /** Semanas anteriores con que se compara «Mejora». */
  semanasMejora: number;
  /** Franjas horarias (hora local de inicio, 0-23): mañana [5,14), tarde [14,21), noche el resto. */
  franjas: { mananaDesde: number; tardeDesde: number; nocheDesde: number };
  /** Caracteres máximos de un comentario. */
  maxComentario: number;
  /** Días hacia atrás que enseña el feed (y en los que se puede aplaudir, comentar y leer comentarios). */
  diasDelFeed: number;
  /**
   * Las insignias celebran lo que pasa DESDE el lanzamiento: un periodo que
   * acaba antes de esta fecha no se otorga (si no, la primera pasada del cron
   * repartiría años de histórico de golpe). `null` = todo el histórico.
   */
  inicioInsignias: string | null;
  /**
   * Versión del texto de consentimiento. Cambiarla obliga a volver a pedirlo
   * (la pantalla compara la guardada con esta).
   */
  versionConsentimiento: string;
}

export const PARAMETROS_GRUPO_SOCIAL: ParametrosGrupoSocial = {
  semanaCumplida: 0.8,
  minimoSesionesSemana: 2,
  mesConstante: 0.85,
  minimoSesionesMes: 4,
  vueltaBaja: 0.3,
  vueltaSemanasBajas: 2,
  vueltaSemanasCumplidas: 2,
  // LA ESCALERA (15-nov-2026, `docs/specs/grupo-social/insignias/DIFICULTAD.md`):
  // cinco peldaños por familia, cobre · plata · oro · platino · aurora (el
  // peldaño k es el nivel k). El primero lo consigue en semanas un atleta
  // constante; el último, muy pocos en una temporada. Calibrado con el
  // histórico de los atletas (intervals.icu sin Strava + TrainingPeaks).
  rachas: [4, 8, 16, 26, 52],
  semanasCumplidasAnio: [6, 13, 26, 39, 48],
  mesesConstantesSeguidos: [2, 3, 6, 9, 12],
  metaDelGrupoAnio: [4, 10, 20, 30, 40],
  vecesMetaDelMes: [1, 3, 6, 9, 12],
  vecesRecordDelGrupo: [1, 2, 4, 6, 10],
  aguaNadosPorSemana: 3,
  aguaSemanas: [4, 8, 16, 26, 52],
  hitos: {
    // Natación, en UNA sola sesión: olímpico, 70.3, Ironman, 6 km y la maratón de 10 km.
    natacion: [1500, 1900, 3800, 6000, 10000],
    // 21100 y 42200 como siempre (las ganadas con esos periodos son las mismas).
    carrera: [10000, 15000, 21100, 30000, 42200],
    ciclismo: [60000, 100000, 150000, 200000, 250000],
  },
  // Desnivel positivo en UNA salida. El Everesting (8848) sale de la escalera:
  // nadie lo tenía; quien lo gane antes del cambio, lo conserva (aurora).
  hitosDesnivel: {
    carrera: [250, 500, 1000, 1500, 2500],
    ciclismo: [500, 1000, 2000, 3000, 4500],
  },
  logros: {
    salidaLargaSegundos: {
      natacion: [3600, 5400, 7200, 9000, 10800],
      carrera: [3600, 5400, 7200, 10800, 14400],
      ciclismo: [7200, 10800, 14400, 21600, 28800],
    },
    granFondo: [
      { distanciaM: 80000, desnivelM: 1000 },
      { distanciaM: 100000, desnivelM: 1500 },
      { distanciaM: 130000, desnivelM: 2000 },
      { distanciaM: 160000, desnivelM: 2500 },
      { distanciaM: 200000, desnivelM: 3500 },
    ],
    brick: [3, 10, 25, 50, 100],
    triatleta: [4, 12, 26, 52, 100],
    aniversarioAnios: [1, 2, 3, 5, 10],
    sesiones: [50, 150, 400, 800, 1500],
    alba: [10, 25, 50, 100, 200],
    noche: [10, 25, 50, 100, 200],
    rachaDias: [7, 14, 30],
    rachaDiasSeOtorga: false,
    aplausos: [25, 100, 250, 500, 1000],
    comentarios: [10, 50, 100, 250, 500],
    kmAnio: {
      natacion: [100, 250, 500, 750, 1000],
      carrera: [250, 500, 1000, 1500, 2000],
      ciclismo: [1000, 2500, 5000, 8000, 12000],
    },
    desnivelMes: { carrera: [1000, 2000, 3500, 5000, 8000], ciclismo: [3000, 6000, 10000, 15000, 20000] },
  },
  mesRecordMinimoMeses: 3,
  metaDelGrupo: 0.85,
  metaMinimoParticipantes: 3,
  ventanaAplausosHoras: 3,
  ventanaComentariosMinutos: 10,
  edadMinima: 16,
  semanasMejora: 4,
  franjas: { mananaDesde: 5, tardeDesde: 14, nocheDesde: 21 },
  maxComentario: 500,
  diasDelFeed: 90,
  inicioInsignias: "2026-11-02",
  versionConsentimiento: "2026-11-01",
};

/**
 * Las claves con que la base de datos guarda los parámetros que también usa
 * (`private.grupo_social_parametros`), y su valor aquí. El test de paridad lee
 * la migración y compara.
 */
export function parametrosParaLaBase(p: ParametrosGrupoSocial = PARAMETROS_GRUPO_SOCIAL): Record<string, number> {
  return {
    semana_cumplida: p.semanaCumplida,
    minimo_sesiones_semana: p.minimoSesionesSemana,
    meta_del_grupo: p.metaDelGrupo,
    ventana_aplausos_horas: p.ventanaAplausosHoras,
    ventana_comentarios_minutos: p.ventanaComentariosMinutos,
    edad_minima: p.edadMinima,
    franja_manana_desde: p.franjas.mananaDesde,
    franja_tarde_desde: p.franjas.tardeDesde,
    franja_noche_desde: p.franjas.nocheDesde,
    max_comentario: p.maxComentario,
    dias_del_feed: p.diasDelFeed,
    meta_minimo_participantes: p.metaMinimoParticipantes,
  };
}
