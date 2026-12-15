import type { CertIssue, CheckErrorCode, HealthStatus } from '@/types/cert';

/** Textos en español. Es el idioma por defecto (Requirement 13.1) y define la forma del diccionario. */
/** "el número 1", "la letra l" o "las letras rn", para los motivos de sustitución (Requirement 7.5). */
function charName(c: string): string {
  if (/^\d$/.test(c)) return `el número ${c}`;
  return c.length === 1 ? `la letra ${c}` : `las letras ${c}`;
}

export const es = {
  /** Idioma para fechas y para el atributo lang de la página. */
  locale: 'es',
  appName: 'Cert Garden Monitor',
  skipToContent: 'Saltar al contenido',

  nav: {
    label: 'Menú principal',
    garden: 'Jardín',
    list: 'Lista',
    domains: 'Mis dominios',
    radar: 'Radar',
    radarTitle: 'Radar del jardín',
    radarUnreviewed: (n: number) => (n === 1 ? '1 brote sin revisar' : `${n} brotes sin revisar`),
    guide: 'Guía',
    collapse: 'Colapsar menú',
    expand: 'Expandir menú',
    open: 'Abrir menú',
    close: 'Cerrar menú',
  },

  topBar: {
    lastCheck: 'Última revisión:',
    never: 'todavía no',
    checking: 'Revisando…',
    checkNow: 'Revisar ahora',
  },

  theme: {
    toDark: 'Cambiar a modo oscuro',
    toLight: 'Cambiar a modo claro',
  },

  language: {
    label: 'Idioma',
    es: 'Español',
    en: 'English',
  },

  status: {
    HEALTHY: 'Sana',
    WILTING: 'Marchita',
    DRY: 'Seca',
    ROTTEN: 'Podrida',
    ERROR: 'Error',
  } satisfies Record<HealthStatus, string>,

  statusDescription: {
    HEALTHY: 'Faltan más de 30 días para que venza.',
    WILTING: 'Vence en 8 a 30 días.',
    DRY: 'Vence en 7 días o menos.',
    ROTTEN: 'El certificado ya venció.',
    ERROR: 'No se pudo leer el certificado.',
  } satisfies Record<HealthStatus, string>,

  errors: {
    timeout: 'Tiempo de espera agotado (timeout)',
    dns_error: 'El dominio no existe o no resuelve por DNS',
    connection_refused: 'El servidor rechazó la conexión',
    connection_error: 'No se pudo conectar con el servidor',
    tls_error: 'Falló la conexión segura (TLS)',
    address_not_allowed: 'Dirección no permitida',
    no_certificate: 'El servidor no entregó un certificado',
    internal_error: 'Error inesperado al revisar el dominio',
  } satisfies Record<CheckErrorCode, string>,

  /** Motivo corto para la tarjeta del jardín (Requirement 15.8). */
  errorsShort: {
    timeout: 'Timeout',
    dns_error: 'DNS',
    connection_refused: 'Rechazada',
    connection_error: 'Sin conexión',
    tls_error: 'TLS',
    address_not_allowed: 'IP no permitida',
    no_certificate: 'Sin certificado',
    internal_error: 'Interno',
  } satisfies Record<CheckErrorCode, string>,

  issues: {
    expired: 'Vencido',
    not_yet_valid: 'Todavía no es válido',
    self_signed: 'Autofirmado',
    hostname_mismatch: 'No coincide con el dominio',
    untrusted: 'Emisor no reconocido',
  } satisfies Record<CertIssue, string>,

  days: (n: number) => (n === 1 ? '1 día' : `${n} días`),
  expiredAgo: (n: number) => (n === 0 ? 'Vencido hoy' : n === 1 ? 'Vencido hace 1 día' : `Vencido hace ${n} días`),

  garden: {
    label: 'Jardín de certificados',
    loading: 'Revisando…',
    seeDetail: 'Ver detalle',
    expiresIn: 'Expira en',
    expiredCaption: 'Vencido hace',
    expiredTodayCaption: 'Vencido',
    today: 'hoy',
    expiredDaysValue: (n: number) => (n === 1 ? '1 día' : `${n} días`),
    errorCaption: 'Error',
    noValue: '—',
    legend: 'Leyenda',
    exampleNotice: 'Estás viendo una lista de ejemplo.',
    exampleCta: 'Agrega tus propios dominios',
    exampleSuffix: 'para armar tu jardín, o',
    guideCta: 'mira la guía con todos los estados',
  },

  guide: {
    intro:
      'Cada dominio es una planta. Su aspecto depende de cuántos días faltan para que venza el certificado HTTPS. Esta guía muestra todos los estados posibles.',
    statesTitle: 'Estados de las plantas',
    advice: {
      HEALTHY: 'No hace falta hacer nada.',
      WILTING: 'Conviene renovar el certificado pronto.',
      DRY: 'Renueva el certificado cuanto antes: está por vencer.',
      ROTTEN: 'Los navegadores ya muestran una advertencia a los visitantes. Renuévalo de inmediato.',
      ERROR: 'Revisa que el dominio esté bien escrito y que el sitio funcione con HTTPS.',
    } satisfies Record<HealthStatus, string>,
    sampleTitle: 'Jardín de muestra',
    sampleNote: 'Ejemplo con datos simulados: así se ve un jardín con plantas en todos los estados.',
    sampleBadge: 'Ejemplo',
  },

  detail: {
    close: 'Cerrar detalle',
    issuer: 'Emisor',
    commonName: 'Nombre común (CN)',
    validFrom: 'Válido desde',
    validTo: 'Válido hasta',
    san: 'Nombres alternativos (SAN)',
    issues: 'Problemas',
    reason: 'Motivo',
    lastCheck: 'Última revisión',
    cached: '(resultado guardado de la última hora)',
  },

  table: {
    domain: 'Dominio',
    issuer: 'Emisor',
    expires: 'Vence',
    days: 'Días restantes',
    status: 'Estado',
  },

  domains: {
    addLabel: 'Agregar dominio',
    placeholder: 'ejemplo.com, https://github.com/usuario, otro.com:8443',
    hint: (count: number, max: number) =>
      `Puedes pegar varios separados por comas, espacios o saltos de línea. Llevas ${count} de ${max}.`,
    add: 'Agregar',
    empty: 'Escribe al menos un dominio.',
    summaryAdded: (n: number) =>
      n === 0 ? 'No se agregó ningún dominio.' : n === 1 ? 'Se agregó 1 dominio.' : `Se agregaron ${n} dominios.`,
    summaryOmitted: (n: number) => (n === 1 ? 'Se omitió 1.' : `Se omitieron ${n}.`),
    groupDuplicates: (n: number) => `Repetidos (${n})`,
    groupInvalid: (n: number) => `No válidos (${n})`,
    groupOverLimit: (n: number) => `Sin espacio en Mi lista (${n})`,
    overLimitError: (n: number, max: number) =>
      n === 1
        ? `1 dominio no se agregó porque Mi lista llegó al máximo de ${max}.`
        : `${n} dominios no se agregaron porque Mi lista llegó al máximo de ${max}.`,
    fullInfo: (count: number, max: number) =>
      `Mi lista está llena (${count} de ${max}). Para agregar o importar dominios, quita alguno de la lista.`,
    previewTitle: (name: string) => `Vista previa de ${name}`,
    previewWillAdd: (n: number) => (n === 1 ? 'Se agregará 1 dominio.' : `Se agregarán ${n} dominios.`),
    importConfirm: (n: number) => (n === 1 ? 'Importar 1 dominio' : `Importar ${n} dominios`),
    cancel: 'Cancelar',
    previewNothing: 'Este archivo no tiene ningún dominio para agregar.',
    previewEmpty: 'El archivo está vacío.',
    myList: 'Mi lista',
    noDomains: 'Todavía no agregaste dominios.',
    remove: 'Quitar',
    removeLabel: (d: string) => `Quitar ${d}`,
    exampleIntro: (list: string) =>
      `Tu lista está vacía, así que el jardín muestra una lista de ejemplo (${list}). Agrega tus propios dominios para empezar.`,
    importTitle: 'Importar',
    import: 'Importar archivo .txt',
    importHint:
      'Acepta un archivo de texto (.txt) con un dominio por línea. También sirven comas o espacios. Es el mismo formato que descarga "Exportar lista (.txt)".',
    wrongFileType: (name: string) =>
      `"${name}" no es un archivo .txt. Solo se aceptan archivos de texto (.txt) con un dominio por línea.`,
    fileTooLarge: 'El archivo es demasiado grande.',
    exportTitle: 'Exportar',
    exportList: 'Exportar lista (.txt)',
  },

  report: {
    csv: 'Reporte CSV',
    pdf: 'Reporte PDF',
    title: 'Reporte de certificados',
    generatedAt: 'Generado el',
    fileName: 'reporte-certificados',
    columns: {
      domain: 'Dominio',
      status: 'Estado',
      days: 'Días restantes',
      validFrom: 'Válido desde',
      validTo: 'Válido hasta',
      issuer: 'Emisor',
      issues: 'Problemas',
      lastCheck: 'Última revisión',
    },
    pending: 'Sin revisar todavía',
  },

  api: {
    unreachable: 'No se pudo contactar con la API.',
    failed: (status: number) => `La API respondió con un error (${status}).`,
    invalidJson: 'El cuerpo de la petición no es JSON válido.',
    tooLarge: 'La petición es demasiado grande.',
    mustBeList: 'Envía un objeto con una lista "domains".',
    empty: 'La lista de dominios está vacía.',
    tooMany: (max: number) => `No se pueden revisar más de ${max} dominios por petición.`,
    invalidDomain: (d: string) => `Dominio no válido: ${d}`,
  },
  /** Vista Radar (spec cert-radar). Los términos de la metáfora usan los nombres del Requirement 15.1. */
  radar: {
    responsible: 'Los hallazgos son automáticos y pueden ser falsos positivos. No visites los dominios sospechosos.',
    demoNotice:
      'No hay una fuente de Certificate Transparency configurada, así que el radar reproduce certificados grabados. Para ver los reales, arranca el servidor con la variable CT_SOURCE_URL (ver el README).',
    intro: {
      title: 'Qué muestra el radar',
      body: 'Cada vez que una autoridad emite un certificado HTTPS, lo publica en un registro público llamado Certificate Transparency. El radar muestra esos certificados a medida que se publican.',
      colorsTitle: 'Qué significa cada color:',
      seed: 'gris: un certificado normal.',
      weed: 'ámbar, con borde continuo: un dominio que se parece a una de tus marcas.',
      sprout: 'celeste, con borde punteado: un certificado nuevo para uno de tus dominios.',
      guide: 'Ver la guía',
      close: 'Entendido',
    },
    status: {
      label: 'Estado de la conexión',
      connecting: 'Conectando…',
      live: 'En vivo',
      reconnecting: 'Reconectando',
      demo: 'Invernadero (modo demo)',
      failed: 'No se pudo abrir el radar. Recarga la página para intentarlo de nuevo.',
      lastLive: (time: string) => `Último certificado real: ${time}`,
    },
    lostFindings: 'Se recuperó la conexión. Los hallazgos del tiempo sin conexión no se recuperan.',
    dismiss: 'Cerrar aviso',
    counters: {
      label: 'Contadores',
      last60s: 'en los últimos 60 s',
      total: 'desde que abriste el radar',
      weeds: 'detectadas para ti',
      sprouts: 'detectados para ti',
      discarded: 'Certificados descartados por formato inválido:',
    },
    terms: {
      seeds: 'Semillas',
      weeds: 'Malezas imitadoras',
      sprouts: 'Brotes en tu terreno',
      seed: 'Semilla',
      weed: 'Maleza imitadora',
      sprout: 'Brote en tu terreno',
      greenhouse: 'Invernadero',
      seedHelp: 'Semilla: un certificado TLS recién publicado en los registros de Certificate Transparency.',
      weedHelp: 'Maleza imitadora: dominio que se parece a una marca de tu lista.',
      sproutHelp: 'Brote en tu terreno: certificado nuevo para uno de tus dominios.',
      greenhouseHelp: 'Invernadero: modo demo. El radar reproduce certificados grabados en lugar de los reales.',
    },
    feed: {
      label: 'Flujo de certificados',
      pause: 'Pausar',
      resume: 'Reanudar',
      paused: 'Flujo en pausa',
      empty: 'Esperando los primeros certificados…',
      more: (n: number) => `+${n}`,
      moreLabel: (n: number) => `y ${n} dominios más`,
      issuer: 'Emisor:',
      keyboardHint: 'Usa las flechas arriba y abajo para recorrer las filas.',
    },
    finding: {
      looksLike: (brand: string) => `Parecida a ${brand}`,
      announceWeed: (domain: string, brand: string) => `Nueva maleza imitadora: ${domain}, parecida a ${brand}`,
      announceSprout: (domain: string) => `Nuevo brote en tu terreno: ${domain}`,
      forDomain: (watched: string) => `en ${watched}`,
    },
    toast: {
      label: 'Brotes nuevos',
      issuer: 'Emisor:',
      grouped: (n: number) => `${n} brotes nuevos en tu terreno`,
      close: 'Cerrar notificación',
    },
    history: {
      title: 'Brotes recientes',
      hint: 'Se guardan los últimos 50 en este navegador, aunque cierres la app.',
      empty: 'Todavía no hay brotes en tu terreno. Aparecen aquí cuando alguien emite un certificado para uno de tus dominios.',
      unreviewed: 'Sin revisar',
      expectedBadge: 'Esperada',
      markExpected: 'Esperada',
      markExpectedLabel: (domain: string) => `Marcar ${domain} como esperada`,
      markAll: 'Marcar todas como revisadas',
      issuer: 'Emisor:',
    },
    filters: {
      label: 'Filtros',
      onlyFindings: 'Solo hallazgos',
      issuer: 'Emisor',
      issuerSelected: (n: number) => `Emisor (${n})`,
      noIssuers: 'Todavía no llegó ningún certificado.',
      active: (n: number) => (n === 1 ? '1 filtro activo' : `${n} filtros activos`),
      clear: 'Limpiar filtros',
      noMatches: 'Ningún certificado del flujo coincide con los filtros.',
      search: 'Buscar en los dominios',
      searchPlaceholder: 'Por ejemplo, paypal',
      searchMin: 'Escribe al menos 3 caracteres para buscar',
    },
    matches: {
      lastMinute: (n: string) => `Coincidencias en el último minuto: ${n}`,
      sample: 'El flujo muestra como máximo 20 por segundo, así que puede ser solo una muestra de ellas.',
    },
    detail: {
      title: 'Detalle del certificado',
      open: 'Abrir el detalle',
      loading: 'Cargando el detalle…',
      close: 'Cerrar',
      score: (n: number) => `Puntaje de sospecha: ${n} de 100`,
      reasonsTitle: 'Por qué se marcó',
      otherAlphabet: 'Usa letras de otro alfabeto',
      displayForm: 'Cómo se lee:',
      punycodeForm: 'Forma técnica (punycode):',
      received: 'Recibido',
      issuer: 'Emisor',
      notBefore: 'Válido desde',
      notAfter: 'Válido hasta',
      log: 'Log de Certificate Transparency',
      unknown: 'No informado',
      primary: 'Dominio principal',
      extra: 'Dominios adicionales',
      domains: 'Dominios del certificado',
      showingOf: (shown: string, total: string) => `Se muestran ${shown} de ${total} dominios`,
      crtsh: 'Buscar en crt.sh',
      crtshHint: '(se abre en una pestaña nueva)',
      copy: 'Copiar',
      copied: 'Copiado',
      copyFailed: 'No se pudo copiar',
      gone: 'Este certificado ya no está en la memoria del radar (se guardan los últimos 1.000), así que no se pueden mostrar todos sus dominios ni sus fechas. Puedes verlo completo en crt.sh',
      retry: 'Reintentar',
      sproutTitle: '¿Es normal este brote?',
      sproutNormal: 'Puede ser normal: muchos sitios renuevan su certificado de forma automática cada pocas semanas, y cada renovación es un certificado nuevo.',
      sproutWorrying: 'Puede ser preocupante si no reconoces al emisor, o si es un subdominio que tú no creaste.',
      sproutCheck: 'Qué revisar: si el emisor es el que usas siempre, si el subdominio existe y si alguien de tu equipo pidió el certificado. Si algo no cuadra, revisa quién tiene acceso a tu DNS y a tu proveedor de certificados.',
    },
    reasons: {
      contained: (brand: string) => `Contiene la marca ${brand}`,
      containedPartial: (brand: string) => `Contiene la marca ${brand} dentro de otra palabra`,
      substitution: (from: string, to: string) => `Usa ${charName(from)} en lugar de ${charName(to)}`,
      substitutionUnknown: 'Usa caracteres parecidos a los de la marca',
      typo: (word: string) => `"${word}" está a una letra de la marca`,
      idn: (skeleton: string) => `Usa letras de otro alfabeto que se leen como "${skeleton}"`,
      deception: (word: string) => `Combina la marca con la palabra ${word}`,
      manyLabels: 'Tiene muchos subdominios antes del nombre principal',
      manyHyphens: 'Tiene muchos guiones en una parte del nombre',
    },
  },
};

export type Dictionary = typeof es;
