import type { CertIssue, CheckErrorCode, HealthStatus } from '@/types/cert';

/** Todos los textos que ve el usuario. */
export const es = {
  appName: 'Cert Garden Monitor',
  skipToContent: 'Saltar al contenido',

  nav: {
    label: 'Menú principal',
    garden: 'Jardín',
    list: 'Lista',
    domains: 'Mis dominios',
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
    legend: 'Leyenda',
    exampleNotice: 'Estás viendo una lista de ejemplo.',
    exampleCta: 'Agrega tus propios dominios',
    exampleSuffix: 'para armar tu jardín.',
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
    sortBy: (col: string) => `Ordenar por ${col}`,
  },

  domains: {
    addLabel: 'Agregar dominio',
    placeholder: 'ejemplo.com, https://github.com/usuario, otro.com:8443',
    hint: (count: number, max: number) =>
      `Puedes pegar varios separados por comas, espacios o saltos de línea. Llevas ${count} de ${max}.`,
    add: 'Agregar',
    empty: 'Escribe al menos un dominio.',
    invalid: (list: string) => `No es un dominio válido: ${list}`,
    duplicate: (list: string) => `Ya está en Mi lista: ${list}`,
    overLimit: (max: number, list: string) => `Se alcanzó el máximo de ${max} dominios. No se agregó: ${list}`,
    full: (max: number) => `Llegaste al máximo de ${max} dominios. Quita alguno para poder agregar otro.`,
    added: (list: string) => `Agregado: ${list}`,
    myList: 'Mi lista',
    noDomains: 'Todavía no agregaste dominios.',
    remove: 'Quitar',
    removeLabel: (d: string) => `Quitar ${d}`,
    export: 'Exportar',
    import: 'Importar',
    fileTooLarge: 'El archivo es demasiado grande.',
    exampleIntro: (list: string) =>
      `Tu lista está vacía, así que el jardín muestra una lista de ejemplo (${list}). Agrega tus propios dominios para empezar.`,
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
} as const;
