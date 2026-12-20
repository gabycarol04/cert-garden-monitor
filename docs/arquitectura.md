# Arquitectura de Cert Garden Monitor

Este documento explica cómo está armada la aplicación: qué piezas tiene, cómo se conectan y qué datos viajan entre ellas. Está basado en el código de `src/` y `scripts/`.

## Vista general

La aplicación es un solo proyecto Next.js. La misma máquina sirve la **interfaz web**, que corre en el navegador, y la **API**, que corre en el servidor. El navegador no puede leer el certificado de otro sitio, así que se lo pide a la API, y la API se conecta al dominio.

```mermaid
flowchart LR
  subgraph Navegador
    UI["Interfaz web (React)"]
    LS[("localStorage")]
  end
  subgraph Servidor["Servidor Next.js (Node.js)"]
    API["POST /api/check"]
    CACHE[("Caché en memoria, 1 hora")]
  end
  CLI["npm run check (terminal)"]
  SITIO["Dominio:puerto (solo handshake TLS)"]

  UI <--> LS
  UI -- "{ domains }" --> API
  API -- "{ results }" --> UI
  API <--> CACHE
  API --> SITIO
  CLI --> SITIO
```

- **Interfaz web:** las pantallas Jardín, Lista, Mis dominios y Guía.
- **API:** recibe la lista de dominios, revisa cada uno y devuelve los resultados.
- **Comando de terminal:** hace lo mismo que la API, pero desde la terminal.
- **localStorage:** el lugar del navegador donde se guardan la lista y las preferencias.
- No hay base de datos ni servicios externos obligatorios. Lo único que se consulta afuera es el certificado de cada dominio. El Radar puede, si se configura `CT_SOURCE_URL`, recibir certificados de un servidor CertStream (ver la sección "Radar").

## Interfaz web

```mermaid
flowchart TD
  L["app/layout.tsx<br/>(script de modo claro/oscuro)"] --> S[AppShell]
  S --> I18N[I18nProvider<br/>idioma]
  I18N --> G[GardenProvider<br/>Mi lista y resultados]
  G --> SH[Shell]
  SH --> SB["Sidebar<br/>(DesktopSidebar / MobileSidebar)"]
  SH --> TB[TopBar]
  TB --> LANG[LanguageSelect]
  TB --> THEME[ThemeToggle]
  SH --> V{Ruta}
  V -->|/jardin| GV[GardenView]
  V -->|/lista| LV[ListView]
  V -->|/dominios| DV[DomainsView]
  DV --> AS[AddSummary]
  DV --> IP[ImportPreview]
  AS & IP --> DG[DomainGroups]
  V -->|/radar| RV[RadarView]
  RV --> RP[RadarProvider<br/>conexión de esta pestaña]
  RP --> RC[lib/client/radar-client.ts]
  RV --> RVC[SeedStrip · avisos · ConnectionStatus<br/>RadarCounters · ProtectedFlowersPanel · RadarFilters<br/>EventFeed · EventDetail · SproutHistory · EmissionToast]
  RVC --> WS[("cgm.radar.watchlist<br/>cgm.radar.threshold")]
  WS --> RP
  RP --> ES[("cgm.radar.emissions")]
  RVC --> ES
  ES --> SB[Sidebar: indicador de brotes]
  V -->|/guia| GU[GuideView]
  GV --> PC[PlantCard / LoadingCard]
  GV --> CD[CertDetail]
  GV --> LG[Legend]
  GU --> PC
  PC --> PA["plants/* (un dibujo por estado)"]
  LV --> RB[ReportButtons]
  DV --> RB
```

- **`layout.tsx`:** la base de todas las páginas. Antes de dibujar nada, un pequeño script aplica el modo claro u oscuro guardado, o el del sistema, para que no haya parpadeo.
- **`AppShell`:** la estructura común: menú, barra superior y contenido. Como no se vuelve a montar al cambiar de pantalla, los resultados se conservan y no se vuelven a pedir.
- **`I18nProvider`:** guarda el idioma (español o inglés) y entrega los textos de `lib/i18n/es.ts` o `en.ts`.
- **`GardenProvider`:** guarda Mi lista y los resultados de la última revisión. Revisa al abrir la aplicación, cada 6 horas, al pulsar "Revisar ahora" y al agregar dominios. Si Mi lista está vacía, usa la Lista de ejemplo.
- **`Sidebar`:** el menú lateral. Las opciones salen de `lib/client/views.ts`, así que para agregar una vista basta con sumar una entrada allí. La opción "Radar" muestra cuántos brotes en tu terreno quedan sin revisar, leídos de `cgm.radar.emissions`, desde cualquier vista y también con el menú colapsado; su nombre accesible lo dice ("Radar, 2 brotes sin revisar").
- **`TopBar`:** el título (el de la vista, o su `titleKey` si es distinto del nombre del menú, como "Radar del jardín"), la última revisión, el botón "Revisar ahora", el selector de idioma y el botón de modo. En el Radar (`hideGardenStatus` en `lib/client/views.ts`) no muestra la última revisión ni "Revisar ahora", porque son del jardín.
- **Piezas chicas de la interfaz del jardín:** `ExampleNotice` es el aviso de que se ve la Lista de ejemplo y la invitación a agregar dominios propios; `StatusBadge` es la etiqueta de cada estado, con su ícono y su texto; y `lib/client/api-client.ts` (`requestCheck`) es lo único que llama a `/api/check`: parte Mi lista en tandas del Límite por petición y avisa cada tanda que llega.
- **Vistas:**
  - **`GardenView`:** el jardín. Ordena las plantas de la más urgente a la más sana.
  - **`ListView`:** la tabla ordenable.
  - **`DomainsView`:** agregar, quitar, importar y exportar dominios.
    - **`planAdd`** (`lib/domains/plan-add.ts`): una función pura que decide qué se agrega y qué se omite (repetido, no válido o sin espacio). La comparten el campo de texto y la importación.
    - **`AddSummary`:** muestra el resultado, con una línea de números y un bloque desplegable por motivo (**`DomainGroups`**).
    - **`ImportPreview`:** al elegir un archivo `.txt`, muestra una vista previa sin guardar nada. Al confirmar, vuelve a calcular contra Mi lista actual y guarda.
    - Con Mi lista llena, el campo y el botón de importar se desactivan, sin desaparecer, y se muestra un aviso informativo.
  - **`GuideView`:** la explicación de los estados y un jardín de muestra con datos simulados (`lib/client/sample-garden.ts`).
  - **`RadarView`** (`/radar`, spec `cert-radar`): el Invernadero. `RadarProvider` solo existe mientras la vista está abierta, así que la conexión con el servidor se abre al entrar y se cierra al salir o al cerrar la pestaña.
    - **`radar-client.ts`:** crea la sesión, abre el stream, manda el ping cada 20 segundos (lo disparan los contadores que llegan cada segundo, con un temporizador de respaldo), reconecta con 1, 2, 4, 8, 16 y luego 30 segundos, y al salir manda el `DELETE` con `keepalive`.
    - **De arriba hacia abajo:** la franja de semillas (`SeedStrip`, decorativa y quieta con movimiento reducido; ámbar para malezas y celeste para brotes), el aviso de uso responsable (gris con borde ámbar), el aviso del Modo demo, la explicación de la primera visita (se recuerda en `cgm.radar.introDismissed`), el estado de la conexión (`ConnectionStatus`, con el selector de modo si hay Fuente CT, y `SourceOffer`, con los ofrecimientos de pasar al Invernadero o volver a "En vivo"), los contadores (`RadarCounters`), los filtros (`RadarFilters`), el flujo (`EventFeed`) y el historial de brotes (`SproutHistory`).
    - **Mi lista en el Radar:** `RadarProvider` envía Mi lista (`cgm.domains`, solo los dominios válidos y como máximo 50, con `radarMyDomains` de `lib/client/radar-emissions.ts`) al crear la sesión. Si cambia, también desde otra pestaña, la reenvía con `PUT /api/radar/session/<id>`. Con Mi lista vacía, el servidor usa la Lista de ejemplo.
    - **Brotes en tu terreno:** cada brote se suma al contador, se guarda en `cgm.radar.emissions` (las últimas 50, con `addEmission`) y abre una sola notificación (`EmissionToast`, abajo a la derecha, lejos del menú); si llega otro con la notificación visible, se agrupa en "N brotes nuevos en tu terreno". `SproutHistory` muestra los guardados, también de visitas anteriores, con "Esperada" y "Marcar todas como revisadas".
    - **`ProtectedFlowersPanel`:** "Flores protegidas", debajo de los contadores. Al abrirlo carga `tldts` con `import()` (así no pesa en el resto de la vista) y permite agregar, editar y quitar marcas con sus Dominios oficiales, y mover el Umbral de sospecha (50 a 95, de 5 en 5). La lógica está en `lib/client/radar-flowers.ts`. Al agregar una marca, sugiere como oficiales los dominios de Mi lista que la contienen, y solo los marca si el usuario confirma. Todo se guarda en `cgm.radar.watchlist` y `cgm.radar.threshold`; `RadarProvider` lo envía al crear la sesión y lo reenvía con un `PUT` cuando cambia, también desde otra pestaña. Con la lista vacía, `RadarCounters` avisa "No tienes flores protegidas" y ofrece "Restaurar lista inicial".
    - **Exportar (`lib/client/radar-csv.ts`):** el botón "Exportar hallazgos (CSV)" del flujo descarga los últimos 500 Hallazgos de la vista más los brotes guardados, sin repetir, con los encabezados, el tipo y los motivos en el idioma elegido. Usa `csvCell` y el BOM del reporte del MVP. Las malezas van neutralizadas; los brotes, con el dominio original.
    - **`RadarFilters`:** la búsqueda, "Solo hallazgos" (se recuerda en `cgm.radar.onlyFindings`) y el emisor. La búsqueda la hace el servidor: el navegador espera 300 ms sin escribir, no envía textos de menos de 3 caracteres y muestra solo las filas que llegaron como coincidencia de ese texto. "Solo hallazgos" y el emisor filtran en el navegador lo que ya llegó. Los contadores no cambian con ningún filtro. La búsqueda y el emisor se pierden al recargar.
    - **`EventDetail`:** un clic en una fila o Enter abre el detalle en un diálogo modal, que pausa el flujo. Pide al servidor los dominios, las fechas y el log; si ya no los tiene, muestra lo que se sabe con el aviso y el enlace a crt.sh, y si falla la red, "Reintentar". En una maleza muestra el puntaje, la marca, los motivos en lenguaje sencillo y "Copiar" (copia el dominio neutralizado); en un brote, por qué puede ser normal o preocupante, y lo marca como revisado.
    - **`EventFeed`:** como máximo 200 filas, las nuevas arriba (`pushRow` en `lib/client/radar-feed.ts`). Se pausa con el botón, con el cursor encima o con el foco del teclado, mostrando una foto fija mientras los contadores siguen. Las flechas recorren las filas. Las malezas van en ámbar con borde continuo y los brotes en celeste con borde punteado, cada uno con su ícono y su etiqueta.
    - **`MetaphorTerm`:** cada término de la metáfora (semillas, malezas imitadoras, brotes en tu terreno, invernadero) muestra su significado técnico con el cursor o con el foco.
- **`PlantCard` y `LoadingCard`:** la tarjeta de cada dominio. Todas tienen la misma estructura y la misma altura:
  - el dibujo;
  - el nombre del dominio, con espacio reservado para dos líneas;
  - una etiqueta pequeña;
  - un valor en negrita.

  La función `cardCaption` (`lib/client/format.ts`) decide qué dicen la etiqueta y el valor: "Expira en / 74 días", "Vencido hace / 12 días", "Error / Timeout" o "Revisando… / —".
- **`plants/*`:** un dibujo SVG por estado: margarita lila, planta marchita, planta seca, planta podrida, maceta con alerta y maceta cargando.
- **`ReportButtons`:** descarga el reporte CSV o abre la ventana de imprimir con un reporte limpio, para guardarlo como PDF.

## Flujo de una revisión

```mermaid
sequenceDiagram
  participant UI as GardenProvider (navegador)
  participant R as app/api/check/route.ts
  participant H as handleCheckRequest
  participant C as CertChecker (service.ts)
  participant T as checkDomain (tls-check.ts)
  participant D as Dominio

  Note over UI: requestCheck divide Mi lista en tandas de REQUEST_DOMAIN_LIMIT (con 50 y 50, una sola)
  UI->>R: POST /api/check { domains }
  R->>H: cuerpo de la petición
  H->>H: valida JSON, de 1 a REQUEST_DOMAIN_LIMIT (50) dominios, formato de cada dominio
  H->>C: checkMany(dominios)
  loop cada dominio (máximo 10 a la vez)
    alt revisado hace menos de 1 hora
      C-->>H: resultado guardado (cached: true)
    else
      C->>T: checkDomain(host, puerto)
      T->>T: dns.lookup → isAllowedIp (rechaza IP internas)
      T->>D: tls.connect con SNI (reintenta si el servidor corta)
      D-->>T: certificado
      T->>T: X509Certificate → problemas → classifyCertificate
      T-->>C: CertResult
      C->>C: guarda en caché si no es ERROR
    end
  end
  H-->>R: 200 { results }
  R-->>UI: resultados
```

1. **`route.ts`:** recibe la petición y se la pasa a `handleCheckRequest`.
2. **`handleCheckRequest`** (`lib/checker/handle-request.ts`): revisa que el cuerpo sea válido. Responde:
   - **400** si el JSON está mal, si la lista está vacía, si tiene más dominios que el Límite por petición (`REQUEST_DOMAIN_LIMIT`, 50) o si algún dominio es inválido.
   - **413** si el cuerpo pasa de 20 KB.
3. **`CertChecker`** (`lib/checker/service.ts`): revisa varios dominios a la vez, con un máximo de 10 en paralelo. Si un dominio se revisó hace menos de una hora, devuelve el resultado guardado. Los errores no se guardan, porque suelen ser pasajeros. Si un dominio falla, los demás siguen.
4. **`checkDomain`** (`lib/checker/tls-check.ts`):
   - Resuelve el DNS.
   - Si alguna dirección es interna (privada, loopback, link-local, metadatos de la nube), rechaza el dominio con "Dirección no permitida" (`lib/checker/ip-guard.ts`).
   - Se conecta a la dirección ya validada, completa solo el handshake TLS, lee el certificado y cierra la conexión. Nunca envía HTTP.
   - Si el servidor corta la conexión, reintenta hasta 3 veces.
   - Todo tiene un límite de 10 segundos.
5. **`classifyCertificate`** (`lib/health/classify.ts`): decide el estado según la fecha de vencimiento y la hora actual en UTC.

## Límites

```mermaid
flowchart LR
  L["lib/config/limits.ts<br/>LIST_DOMAIN_LIMIT = 50<br/>REQUEST_DOMAIN_LIMIT = 50"]
  L -->|Límite de Mi lista| P[planAdd y DomainsView]
  L -->|Límite por petición| H[handleCheckRequest y comando de terminal]
  L -->|Límite por petición| A["requestCheck (tandas)"]
```

Los dos límites se definen en un solo archivo, `lib/config/limits.ts`:
- **Límite de Mi lista:** cuántos dominios se pueden guardar.
- **Límite por petición:** cuántos dominios acepta la API en una sola petición.

Si se cambia uno, todo lo demás se ajusta solo:
- **Tandas:** si Mi lista tuviera más dominios que el Límite por petición, `requestCheck` los manda en tandas, una tras otra, y la revisión se ve como una sola. Si una tanda falla, se conservan los resultados de las demás.
- **Tamaño de la petición:** el tamaño máximo del cuerpo (`MAX_BODY_BYTES`) se calcula a partir del Límite por petición, y nunca baja de 20 KB.

## Radar (en construcción)

El Radar (spec `cert-radar`) se construye por tareas. Por ahora existen sus piezas de base, el archivo del Modo demo, el servidor del Radar (`RadarHub`) y sus rutas de sesión. La vista `/radar` (sección "Interfaz web") las usa:

```mermaid
flowchart LR
  RL["lib/config/radar-limits.ts<br/>límites fijos + readRadarEnvLimits(env)"]
  ENV[("Variables opcionales<br/>CT_SOURCE_URL, RADAR_MAX_SESSIONS, RADAR_MAX_GROUPS,<br/>RADAR_SESSIONS_PER_IP_PER_MIN, RADAR_TRUST_PROXY, RADAR_DEMO_RATE")]
  T["types/radar.ts<br/>Eventos, Hallazgos, contadores,<br/>mensajes del stream y peticiones"]
  ENV -. "solo el servidor las lee" .-> RL
  RL --> F["(tareas siguientes)<br/>servidor e interfaz del Radar"]
  T --> F
```

- **`lib/config/radar-limits.ts`:** todos los límites del Radar en un solo lugar, por ejemplo 200 filas en el flujo, 10 Eventos normales por segundo o 1.000 Eventos en memoria. Cuatro se pueden cambiar con una variable de entorno del mismo nombre. Ninguna variable es obligatoria, y si una no es un número entero positivo, se usa el valor por defecto.
- **`types/radar.ts`:** el formato de los datos que viajarán entre el servidor del Radar y la interfaz.
- **Regla de ESLint:** como con `lib/checker`, nada de `lib/radar` se puede importar desde los componentes, `lib/client` ni `lib/storage`. Las dos protecciones están en el mismo bloque de `eslint.config.mjs`, y `tests/unit/radar-eslint.test.ts` lo comprueba.
- **Rutas de sesión y stream (`src/app/api/radar/session/...`, con la lógica en `lib/radar/api.ts`):**

  ```mermaid
  sequenceDiagram
    participant B as Navegador
    participant S as /api/radar/session
    participant H as RadarHub
    B->>S: POST { listas, umbral, modo guardado }
    S->>H: validar (validate.ts) y abrir la sesión
    S-->>B: 201 { sessionId, mode, liveAvailable } + cookie cgm_radar
    B->>S: GET /session/<id>/stream (con la cookie)
    S->>H: comprobar el secreto y conectar el stream
    H-->>B: ready, finding, sample (≤ 10/s), counters (1/s), latido (15 s)
    B->>S: PUT /session/<id> { watchlist | myDomains | threshold } (lo que cambió)
    B->>S: PUT /session/<id>/search { q } o { q: null } (300 ms después de escribir)
    H-->>B: match (≤ 20/s) y counters.matchesLastMinute
    B->>S: GET /session/<id>/event/<eventId> (detalle; 410 si ya no está)
    B->>S: POST /session/<id>/ping (renueva la cookie)
    B->>S: POST /session/<id>/replace (reconexión tras perder la sesión; si no hay cupo, 429)
    B->>S: DELETE /session/<id> (cierra y borra la cookie)
  ```

  - **Límites de capacidad (tarea 20):** antes de abrir una sesión, la API llama a `hub.checkCapacity`. Si no cabe, responde 429 con un motivo: `max_sessions` (radar lleno), `max_groups` (demasiadas configuraciones distintas de lista; avisa si se puede usar la lista inicial) o `rate_limited` (demasiadas sesiones seguidas desde la misma IP, con `Retry-After`). Una petición rechazada no gasta cupo. El cupo por IP lo lleva `lib/radar/rate-limit.ts` (ventana de 60 s); con `RADAR_TRUST_PROXY=true` usa la última IP de `X-Forwarded-For`. Un cambio de lista (PUT) que no cabe se rechaza entero. Una sesión sin ninguna petición válida durante 60 s se cierra: una limpieza cada 10 s revisa `lastSeenAt`.
  - **Pestañas ocultas (tarea 21):** el navegador cierra su sesión (DELETE) si la pestaña lleva 5 minutos oculta y la reabre sin espera al volver, con un aviso de 5 s ("Volviste…"). Si se pierde la sesión, reconecta con `POST /session/<id>/replace`. En el cliente, el estado `rejected` muestra `RejectedNotice` (con "Reintentar" manual, enlace a `/guia#radar-lleno` y nunca el Modo demo), `ListFullNotice` para la lista y `ReturnedNotice` para el regreso; la barra de estado dice "Radar lleno" (o "Demasiadas conexiones").  - **Cookie de sesión (`session-cookie.ts`):** al crear la sesión, el servidor manda un secreto aleatorio de 128 bits en la cookie `cgm_radar`, que es `HttpOnly`, `Secure` y `SameSite=Strict`, y vale solo para la ruta de esa sesión. Las URLs llevan el identificador público, que sin la cookie no sirve: el stream, el ping, los `PUT`, el detalle y el `DELETE` responden 404. Así el secreto nunca queda en los registros de acceso.
  - **Stream SSE:** sale sin compresión (`Cache-Control: no-cache, no-transform`) y empieza con 2 KB de relleno para Safari. Si el navegador lo cierra, la sesión se borra en el acto. Si una sesión no conecta su stream en 10 segundos, también se borra.
  - **Validación (`validate.ts`):** la forma y los límites de cantidad de las listas, Mi lista con las reglas del MVP (`parseTarget` y como máximo 50 dominios), el umbral (50 a 95, de 5 en 5, con `radar-shared/threshold.ts`), el modo y la búsqueda (3 a 100 caracteres). Un cuerpo de más de 384 KB recibe 413. El `PUT` acepta la Lista de vigilancia, Mi lista y el umbral; valida todo antes de aplicar, y una lista nueva cambia la sesión de grupo y vale para los certificados que llegan desde ese momento.
  - **Modo inicial (`radar-shared/initial-mode.ts`):** sin Fuente CT, la sesión es siempre en Modo demo.
  - **Búsqueda (`PUT /session/<id>/search`):** la sesión guarda el texto en minúsculas, solo en memoria y nunca en logs. El servidor lo busca con `includes` en todos los dominios de cada certificado que llega, no solo en la muestra, así que un texto como `(a+)+$` se busca tal cual y no puede bloquear el servidor. Envía como máximo 20 coincidencias por segundo y cuenta el total del último minuto en 60 casilleros. Mientras hay búsqueda, la sesión no recibe la muestra de certificados normales; los Hallazgos siguen llegando. Al cambiarla o borrarla, la anterior se descarta entera.
  - **Detalle (`GET /session/<id>/event/<eventId>`):** un Hallazgo de la sesión sale de su copia (hasta 100 dominios y el total), aunque el certificado ya no esté entre los últimos 1.000. Un certificado normal sale de esos 1.000; si ya salió, responde 410.
- **Detección de malezas imitadoras (`lib/radar/detect/*` y `lib/radar-shared/*`):**

  ```mermaid
  flowchart LR
    EV["Evento (CN y SAN)"] --> PR["prepare.ts<br/>una vez por Evento:<br/>Dominio registrado, etiquetas,<br/>etiqueta tapada, forma canónica,<br/>esqueleto IDN"]
    EX["exceptions.ts<br/>Lista de excepciones"] --> PR
    PR --> SC["score.ts<br/>una vez por grupo de Lista de vigilancia"]
    SG["signals.ts<br/>señales a–f"] --> SC
    W["weights.ts<br/>pesos congelados"] --> SC
    EV --> EM["emission.ts<br/>¿es de Mi lista o un subdominio?<br/>(por sesión, antes que la sospecha)"]
    EM -->|"sí"| FE["finding emission → solo a esa sesión"]
    EM -->|"no"| SC
    SC -->|"puntaje ≥ umbral de la sesión"| F["finding → solo a esa sesión"]
    SC -->|"no"| S["sample (cupo de 10/s)"]
  ```

  - **`radar-shared/watchlist.ts`:** normaliza las marcas (minúsculas, sin tildes ni espacios, de 3 a 30 caracteres) y convierte cada Dominio oficial a su Dominio registrado con `tldts`. La usan el servidor y, desde la tarea 17, la interfaz. `initial-watchlist.ts` trae las 9 marcas iniciales con sus 28 Dominios oficiales, verificados el 2026-12-13 con RDAP y con un documento oficial de cada empresa.
  - **Reglas vigentes (2026-12-13):** `weights.ts` guarda los pesos: marca contenida 50, o 40 si está pegada a otra palabra y el dominio no tiene ninguna palabra de engaño; sustitución 75; error tipográfico 60, que solo no alcanza el umbral de 70 y no suma junto con la sustitución por el mismo cambio de letra; IDN 85; palabras de engaño +25; estructura +15. Las 26 palabras de engaño se buscan también pegadas a otras palabras y por su raíz (`verif` encuentra verificacion y verified).
  - **Lista de excepciones (`exceptions.ts`):** palabras reales que contienen una marca, como `pineapple`, `applebees`, `amazonas` o `googly`. `prepare.ts` las tapa con `*` antes de buscar la marca, así que no suman para la marca contenida, la sustitución ni el error tipográfico. El resto del dominio se sigue analizando. Para ampliarla basta con agregar la palabra en ese archivo.
  - **Grupos:** las sesiones con la misma Lista de vigilancia (mismas marcas en el mismo orden y mismos Dominios oficiales) comparten el cálculo. Cada sesión aplica su propio umbral.
  - **Brotes en tu terreno (`emission.ts`):** para cada sesión, el conjunto vigilado es Mi lista, o la Lista de ejemplo si está vacía, sin el puerto. Un dominio del certificado coincide si es igual a uno vigilado o es un subdominio suyo (un comodín `*.ejemplo.com` cuenta como subdominio). Si coincide, el certificado es un brote y no se calcula la sospecha, así que da una sola alerta (regla de prioridad).
  - **Hallazgos:** cada sesión guarda sus últimos 500, malezas y brotes, con hasta 100 dominios cada uno, para el detalle.
  - **Punycode (`display.ts`):** cada maleza lleva `displayDomain`, el dominio con las etiquetas `xn--` traducidas con `domainToUnicode` (en el servidor, porque el navegador no tiene esa función). El flujo muestra esa forma, neutralizada y con "Usa letras de otro alfabeto"; el detalle muestra las dos.
  - **En pantalla:** la fila de una maleza va en ámbar con borde continuo, con un ícono de alerta, "Maleza imitadora · Parecida a <marca>" y el dominio neutralizado (`NeutralizedName`, que usa `DomainName` con la opción `neutralized`). `FindingsAnnouncer` anuncia al lector de pantalla como máximo una maleza cada 10 segundos.
- **Modo demo y `RadarHub` (solo servidor):**

  ```mermaid
  flowchart LR
    F[("data/radar/demo-events.jsonl")] -->|"se lee una vez"| DS["DemoSource<br/>20 Eventos/s en tandas de 50 ms,<br/>vuelve a empezar al terminar"]
    DS -->|"Evento"| Q[("Cola de entrada<br/>1.000 Eventos")]
    Q -->|"se analizan todos"| HUB["RadarHub (uno por proceso)"]
    Q -. "si está llena: se descarta y se cuenta" .-> CD[("descartados por capacidad")]
    HUB -->|"tiempo de análisis"| LM["load.ts: carga 70 / 85 / 95 %"]
    LM -->|"niveles de pausa y rechazo"| HUB
    DS -->|"línea inválida"| HUB
    CS["CertStreamSource (con ws)<br/>solo si hay CT_SOURCE_URL"] -->|"Evento"| HUB
    CS -->|"estado: live, reconnecting,<br/>unavailable"| HUB
    CSS(("Servidor CertStream<br/>certstream-server-go, opcional")) -->|"certificate_update"| CS
    HUB --> ST[("Últimos 1.000 Eventos")]
    HUB --> CW[("Contadores: 60 s y total")]
    HUB -->|"muestra ≤ 10/s<br/>contadores cada 1 s<br/>latido cada 15 s<br/>status cuando cambia la fuente"| S1["Sesión 1 (en vivo)"]
    HUB --> S2["Sesión 2 (Modo demo)"]
    HUB -. "solo cifras" .-> LOG["log.ts"]
  ```

  - `lib/radar/source/ct-source.ts` define qué es una fuente de certificados. `demo-source.ts` es la del Modo demo: lee el archivo una sola vez, emite los certificados al ritmo configurado con la hora real del servidor y cuenta como descartadas las líneas inválidas.
  - `lib/radar/hub.ts` (`RadarHub`) arranca cada fuente con la primera sesión que la usa y la detiene con la última. Guarda en memoria los últimos 1.000 certificados y los contadores, y manda a cada sesión como máximo 10 certificados por segundo, los contadores cada segundo y un latido cada 15 segundos.
  - **Modo degradado y descartes por capacidad (tarea 22):** los Eventos esperan en una cola de entrada de 1.000 y se analizan todos; si el servidor ya analizó 20 ms seguidos, cede el turno y lo que llegue espera. Con la cola llena, el Evento nuevo se descarta sin analizar y suma a "descartados por capacidad" (distinto de los de formato inválido); una vez por minuto, solo si hubo descartes, se escribe `radar_capacity_dropped last_min=… total=…`. `lib/radar/load.ts` mide la carga cada segundo (tiempo de análisis dividido por 1 s): con 70 % durante 3 s se pausa la muestra de semillas, con 85 % también la búsqueda, y con 95 % se rechazan las conexiones nuevas (429 `overloaded`, con la línea `radar_overloaded_reject load_pct=… sessions=…`); cada nivel sale tras 10 s por debajo. Los Hallazgos y los contadores nunca se pausan. El nivel viaja en el mensaje `status` (`degraded: 0 | 1 | 2`) y la pantalla muestra `DegradedNotice`. Un lector lento (el búfer de su stream, de 64 mensajes, lleno) solo deja de recibir muestra y coincidencias; sus Hallazgos esperan en una cola de hasta 500 y, si se llena, se cierra su sesión y el navegador reconecta. `RadarCounters` muestra "N semillas sin analizar por saturación" solo si N es mayor que 0.
  - **Detección optimizada (tarea 23, sin cambiar ningún resultado):** `EventScorer` (en `detect/score.ts`) puntúa un Evento contra todos los grupos de una vez. Prepara cada dominio una sola vez (se quitan comodines y repetidos antes de analizar, y las etiquetas repetidas se comparten). Descarta rápido los pares dominio-marca que no pueden puntuar (la marca no está escrita en ninguna etiqueta, o no hay una etiqueta de largo parecido que comparta una letra de las puntas) y puntúa cada par que queda una sola vez, sin los Dominios oficiales, para reutilizarlo en todos los grupos; por grupo solo se aplican los Dominios oficiales y el umbral. Un par que ni con todas sus señales podría superar el mejor puntaje no se calcula. Un Evento grande se analiza por partes de 10 ms como máximo: el hub cede el control al servidor entre una parte y otra, así que ningún Evento lo bloquea más de 50 ms seguidos. `tests/unit/radar-detect-identical.test.ts` comprueba, contra un archivo guardado antes de optimizar, que cada puntaje, marca y señal sigue igual.
  - **Pantalla del flujo, rápida (tarea 23, Req 11.1):** `RadarProvider` junta los mensajes de semillas, coincidencias y Hallazgos y los aplica a la pantalla todos a la vez, como máximo cada 100 ms (`lib/client/radar-batch.ts`: el resultado es el mismo que aplicarlos de a uno, incluidos el anuncio al lector de pantalla, uno cada 10 s, y la notificación de brotes). Las filas del flujo (`EventRow`) están memorizadas, así que llegar una semilla nueva solo dibuja esa fila y no las 200; con el flujo en pausa la lista visible no se toca; y la hora se formatea con un solo formateador por idioma (`formatClock`). Medido en producción a 500 Eventos por segundo: la respuesta a un clic o una tecla pasó de una mediana de 134 ms a 39 ms.
  - **Otras piezas del Radar (revisión de la tarea 24):** `lib/radar/detect/confusables.ts` guarda la tabla parcial de caracteres que se confunden (señal d) y `detect/structure.ts` cuenta subdominios y guiones (señal f). En el navegador, `lib/client/radar-reasons.ts` convierte los motivos de sospecha en frases del idioma elegido, y `lib/client/radar-visibility.ts` decide cuándo cerrar y reabrir la conexión de una pestaña oculta. `components/radar/RadarNotices.tsx` reúne los avisos (uso responsable, Modo demo, explicación inicial con su botón de ayuda (?), radar lleno, saturación, vuelta de una pestaña oculta). `components/radar/GuideRadar.tsx` es la sección "Radar del jardín" de la Guía: Certificate Transparency, colores, términos con su término técnico, brotes, una señal por ejemplo neutralizado y el apartado `#radar-lleno`; el enlace "Ver la guía" de la explicación inicial lleva a `/guia#radar`.
  - **Barra superior, contadores y franja (tarea 6.7):** en `/radar` la barra superior no muestra "Última revisión" ni "Revisar ahora" (`hideGardenStatus` en `lib/client/views.ts`, que lee `TopBar`); las vistas del jardín sí. Los cuatro contadores van en 2 × 2 en el celular y en una fila de 4 en escritorio. `lib/client/seed-strip.ts` calcula la franja: cada semilla es un grupo de 1, 5, 25 o 100 Eventos (el menor que deja como máximo 12), siempre cruzan al menos 4, y tardan `máx(6, 14 − log2(ritmo + 1))` segundos.
  - **Cada sesión tiene su propio modo**, "En vivo" o "Invernadero" (Modo demo). Recibe solo los certificados de su fuente, y cambiar de modo (`PUT /session/<id>` con `mode`) no afecta a las demás sesiones ni a otras pestañas. Los contadores de la sesión no se reinician al cambiar.
  - **`lib/radar/source/certstream-source.ts` (`CertStreamSource`)** es la fuente en vivo. Se conecta con `ws` a la dirección de `CT_SOURCE_URL`, que es opcional y se lee una sola vez al arrancar el servidor (`readCtSourceConfig`). Es el único archivo del Radar que abre una conexión de red, y solo hacia esa dirección: nunca a los dominios de los certificados. Lee los mensajes `certificate_update` (dominios, emisor, fechas y log de origen), ignora los latidos y cuenta como descartado lo que no puede leer. Manda un ping cada 30 segundos, reintenta a los 1, 2, 4, 8, 16 y luego cada 30 segundos, y trata 60 segundos sin mensajes como conexión perdida.
  - **Estado de la fuente en vivo:** `live`, `reconnecting` o `unavailable` (más de 30 segundos sin conectar). `RadarHub` lo reparte a todas las sesiones en un mensaje `status`, junto con la hora del último certificado real, también a las de Modo demo. La interfaz usa `unavailable` para ofrecer pasar al Invernadero, y `live` para ofrecer volver a "En vivo"; nunca cambia el modo sola.
  - **Cierre de la fuente en vivo:** cuando no queda ninguna sesión en vivo, `RadarHub` espera 30 segundos antes de cerrar la conexión, por si alguien vuelve a abrir el Radar. Una sesión que pasó al Modo demo porque la fuente no respondía sigue pendiente de ella, para poder avisarle cuando vuelva.
  - `lib/radar/source/create-source.ts` crea la fuente de cada tipo. Sin `CT_SOURCE_URL` válida no existe la fuente en vivo, y todas las sesiones son de Modo demo.
  - `lib/radar/session.ts` guarda el estado de cada sesión. Al cerrarse, se borra entera.
  - `lib/radar/log.ts` es el único logger del Radar: solo acepta nombres de eventos fijos y cifras.
- **Archivo del Modo demo:** `npm run radar:demo-data` ejecuta `scripts/generate-demo-events.ts`, que usa `lib/radar/demo/generate.ts` para escribir `data/radar/demo-events.jsonl`.

  ```mermaid
  flowchart LR
    CMD["npm run radar:demo-data"] --> S["scripts/generate-demo-events.ts"]
    S --> G["lib/radar/demo/generate.ts<br/>semilla fija, sin reloj ni red"]
    G --> F[("data/radar/demo-events.jsonl<br/>1.096 líneas, una por certificado")]
    F -.-> D["DemoSource"]
  ```

  Cada línea es un certificado en JSON: sus dominios, el emisor, las fechas de validez y el log de origen. La hora de recepción no va en el archivo, porque el Modo demo usará la hora real. El archivo trae 1.000 certificados legítimos inventados, 68 imitaciones en `.example` o `.test`, que cubren las 6 señales de sospecha: 12 por cada señal de la (a) a la (d), 10 con la marca contenida sola y 10 con estructura anómala, emisiones para `github.com` y `wikipedia.org`, certificados con 1.000 dominios o más, dominios con HTML y 6 líneas con formato inválido. Siempre sale igual, y una prueba comprueba que el archivo guardado está al día.
- **Conjuntos de prueba de la detección (`tests/fixtures/radar/`):** `dataset-tuning.json` es el conjunto con el que se eligieron los pesos (60 imitaciones y 55 legítimos). `dataset-validation-v2.json` es el conjunto de validación vigente: lo completa la dueña del proyecto siguiendo `VALIDACION.md`. `dataset-validation.json` (la v1) quedó contaminado por los cambios del 2026-12-13 y se guarda solo como registro, sin probarse. `scripts/radar-validation.ts` (`npm run radar:validation-check` y `npm run radar:validation-hash -- --reason "<motivo>"`) revisa el formato de la v2 sin calcular puntajes, rechaza los dominios que ya están en el ajuste o en la v1, y guarda su huella en `dataset-validation-v2.sha256`. Son herramientas de desarrollo: no forman parte de la app.
- **Servidor CertStream opcional:** el proyecto no lo trae. En el README se explica cómo levantar uno propio con Docker (`certstream-server-go`, con la configuración mínima de `docs/certstream-server.yaml`) y cómo apuntar `CT_SOURCE_URL` a él, por ejemplo en `.env.local`.
- **Pruebas sin la Fuente CT real:** Vitest y Playwright arrancan con `CT_SOURCE_URL` vacía. Playwright, además, sube el cupo de conexiones por IP, porque abre el Radar muchas veces por minuto.

## Comando de terminal

```mermaid
flowchart LR
  A["npm run check -- [--json] dominios"] --> B[scripts/check.ts]
  B --> C["runCheckCli (lib/checker/cli.ts)"]
  C --> H[handleCheckRequest]
  H --> S[CertChecker → checkDomain]
  C --> O["Tabla o JSON + código de salida 0, 1 o 2"]
```

El comando usa exactamente el mismo camino que la API. Sin dominios, revisa la Lista de ejemplo. Termina con:
- **0** si todo está Sana o Marchita;
- **1** si algún dominio está Seca, Podrida o Error;
- **2** si se usó mal, por ejemplo con un dominio inválido.

## Capturas del README

```mermaid
flowchart LR
  S["npm run screenshots<br/>(scripts/screenshots.ts)"] -->|si no responde| B["next build + next start :3100"]
  S --> F["examples/dominios-prueba.txt → planAdd"]
  F --> P["Playwright (Chromium)<br/>localStorage: Mi lista, idioma, modo"]
  B --> P
  P -->|espera fin de revisiones| I["docs/img/*.png (≤ 400 KB)"]
```

`scripts/screenshots.ts` genera las imágenes del README. Es una herramienta de desarrollo: no forma parte de la app.

1. Si ya hay un servidor en el puerto 3100, lo usa. Si no, compila la app y la arranca en modo producción.
2. Lee `examples/dominios-prueba.txt` con la misma función que la importación (`planAdd`).
3. Abre Chromium con Playwright y guarda en `localStorage` Mi lista, el idioma español y el modo de cada captura.
4. Espera a que termine la revisión real de los dominios, salvo en `jardin-muestra.png`, que solo captura la sección "Jardín de muestra" de la Guía, con datos simulados (`skipChecks` y `element`).
5. Guarda las siete capturas en `docs/img/`, y termina con error si alguna pesa más de 400 KB.
6. Si arrancó el servidor, lo detiene al terminar.

Con `npm run screenshots -- guia movil` se regeneran solo esas capturas.

## Datos que viajan entre la interfaz y la API

**Petición** (`POST /api/check`):

```json
{ "domains": ["github.com", "ejemplo.com:8443"] }
```

**Respuesta 200:** `{ "results": CertResult[] }`. Cada `CertResult` (`src/types/cert.ts`) trae:

| Campo | Qué es |
|---|---|
| `domain`, `host`, `port` | El dominio revisado ("host" o "host:puerto") |
| `status` | `HEALTHY`, `WILTING`, `DRY`, `ROTTEN` o `ERROR` (Sana, Marchita, Seca, Podrida, Error) |
| `daysRemaining` | Días enteros hasta el vencimiento, redondeados hacia abajo |
| `expiredDays` | Días desde que venció (solo Podrida) |
| `notBefore`, `notAfter` | Fechas de validez del certificado |
| `issuer`, `commonName`, `san` | Emisor, nombre común y nombres alternativos |
| `issues` | Problemas detectados: vencido, todavía no válido, autofirmado, no coincide con el dominio, emisor no reconocido |
| `error`, `errorMessage` | Código y texto del error, si no se pudo leer el certificado |
| `checkedAt`, `cached` | Cuándo se revisó y si el resultado viene de la caché |

**Respuestas de error:** `{ "error": "<motivo en español>" }`, con código 400 o 413.

La interfaz traduce los estados y los errores usando sus códigos, así que el idioma elegido no depende de la API.

## Qué se guarda en el navegador

Todo se guarda en `localStorage` (`lib/storage/local-store.ts` y `radar-store.ts`). Lo único que sale del navegador son Mi lista, las flores protegidas y el umbral, que el Radar envía a su propio servidor mientras la vista está abierta, y que el servidor solo guarda en memoria durante esa conexión.

| Clave | Qué guarda |
|---|---|
| `cgm.domains` | Mi lista, hasta `LIST_DOMAIN_LIMIT` dominios (50). Si el límite bajara, no se recorta: la lista queda llena |
| `cgm.sidebarCollapsed` | Si el menú está colapsado |
| `cgm.locale` | El idioma elegido (`es` o `en`) |
| `cgm.theme` | El modo elegido (`light` o `dark`); si no existe, se sigue el del sistema |
| `cgm.radar.introDismissed` | Si ya se cerró la explicación de la primera visita del Radar |
| `cgm.radar.emissions` | Los últimos 50 brotes en tu terreno, cada uno con "revisado" y "Esperada" |
| `cgm.radar.onlyFindings` | Si el filtro "Solo hallazgos" del Radar está activo |
| `cgm.radar.mode` | El último modo elegido, `live` o `demo`. Se lee una sola vez al abrir el Radar, así que cambiarlo en una pestaña no cambia las demás. Sin Fuente CT el Radar empieza en Modo demo, pero lo guardado no se borra |
| `cgm.radar.watchlist` | Las flores protegidas: hasta 50 marcas, cada una con hasta 20 Dominios oficiales. Si no existe o está dañada, se usa la Lista de vigilancia inicial |
| `cgm.radar.threshold` | El Umbral de sospecha, de 50 a 95 de 5 en 5; si el valor no es válido, 70 |

Los resultados de las revisiones no se guardan: viven en memoria mientras la pestaña está abierta.

---

Última actualización: 2026-12-19 — revisión spec-sync: `TopBar` sin la revisión del jardín en el Radar, y descripción de `ExampleNotice`, `StatusBadge` y `api-client.ts`.
