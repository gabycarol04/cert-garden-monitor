# Design Document — Cert Radar

## Overview

Cert Radar agrega la vista `/radar` al mismo proyecto Next.js del MVP. No hay un servicio aparte ni una base de datos. Tampoco hace falta ningún servicio externo para arrancar en local: sin configuración, el Radar usa el Modo demo (Req 1.2, 2.6; `tech.md` regla 1).

```mermaid
flowchart LR
  subgraph Navegador["Navegador (una pestaña = una Conexión del Radar)"]
    RV[RadarView]
    LS[("localStorage<br/>Mi lista, flores protegidas,<br/>umbral, emisiones")]
  end
  subgraph Servidor["Servidor Next.js (un solo proceso Node.js)"]
    API1["POST/PUT/DELETE /api/radar/session"]
    API2["GET /api/radar/session/:id/stream (SSE)<br/>con cookie de sesión"]
    HUB["RadarHub<br/>(sesiones en memoria)"]
    DET["Detección<br/>(lib/radar/detect)"]
    SRC{{"CtSource"}}
  end
  DEMO[("data/radar/demo-events.jsonl")]
  CS["Servicio CertStream<br/>(público o certstream-server-go)"]

  RV <--> LS
  RV -- "listas, búsqueda" --> API1
  API2 -- "Hallazgos, muestra ≤10/s,<br/>coincidencias ≤20/s,<br/>contadores 1/s, latido 15 s" --> RV
  API1 --> HUB
  HUB --> API2
  HUB --> DET
  SRC --> HUB
  DEMO -. "DemoSource (por defecto)" .-> SRC
  CS -. "CertStreamSource (si CT_SOURCE_URL)" .-> SRC
```

### Decisiones principales

| Tema | Decisión | Motivo |
|---|---|---|
| Fuente CT | Una interfaz `CtSource` con dos implementaciones: `DemoSource`, que es la que se usa por defecto, y `CertStreamSource`, que se activa con la variable `CT_SOURCE_URL`. | El Modo demo funciona siempre (Req 2.6). Para usar un servicio público o un `certstream-server-go` propio solo hay que cambiar la configuración (Req 1.2). |
| Servidor → navegador | Server-Sent Events (SSE) en un Route Handler, con un latido cada 15 s. | Funciona con `next start` sin un servidor propio. La documentación de Next.js incluida en el proyecto (`node_modules/next/dist/docs/app/guides/backend-for-frontend.md`) aclara que los WebSockets no funcionan en Route Handlers, y un servidor propio impide usar la salida `standalone` (`guides/custom-server.md`). |
| Navegador → servidor | POST, PUT y DELETE en JSON para las listas y la búsqueda. | Es el canal de vuelta que SSE no tiene. |
| Dónde se detecta | En el servidor, una vez por Evento y por Conexión del Radar, con las listas que envía cada navegador (Req 7.10). | Lo decidiste por el consumo de datos y batería en móviles y por el costo de transferencia al publicar. |
| Pesos | Tabla fija (sección "Puntaje de sospecha"). | Es fácil de explicar y da siempre el mismo resultado. Las pruebas imprimen las tasas para poder ajustarla. |
| Despliegue futuro | ECS Fargate, evaluando ECS Express Mode, con una sola tarea. App Runner queda descartado. | App Runner [ya no acepta clientes nuevos desde el 30 de abril de 2026](https://docs.aws.amazon.com/apprunner/latest/dg/apprunner-availability-change.html) y [corta cada petición HTTP a los 120 segundos](https://docs.aws.amazon.com/apprunner/latest/dg/develop.html), lo que cortaría las conexiones SSE. |

## Módulos

Siguen `structure.md`: código en inglés, componentes en `PascalCase.tsx` y el resto en `kebab-case.ts`. Igual que `lib/checker`, la carpeta `lib/radar` **solo se usa en el servidor**. Una regla de ESLint lo impone, como la que ya existe para `lib/checker`.

| Ruta | Qué hace | Requisitos |
|---|---|---|
| `src/types/radar.ts` | Tipos compartidos: `RadarEvent`, `Finding`, `Reason`, `Counters`, mensajes SSE y cuerpos de las peticiones | 1.8, 4, 7.5, 9 |
| `src/lib/config/radar-limits.ts` | Todos los límites del Radar, cada uno en una constante | 10.8 |
| `src/lib/radar-shared/neutralize.ts` | `neutralize(domain)`: reemplaza el último `.` por `[.]` | 4.9, 9.5, 14.3 |
| `src/lib/radar-shared/watchlist.ts` | Normaliza y valida marcas y Dominios oficiales, y convierte cada Dominio oficial a su Dominio registrado con `tldts` (ver "Dependencias nuevas"). Lo usan la interfaz y el servidor | 6.3, 6.5, 6.8, 10.10 |
| `src/lib/radar-shared/initial-watchlist.ts` | La Lista de vigilancia inicial, con sus Dominios oficiales | 6.1, 7.4 |
| `src/lib/radar/source/ct-source.ts` | La interfaz `CtSource`, los identificadores de Evento y `readCtSourceConfig(env)`, que lee `CT_SOURCE_URL`: vacía es "sin Fuente CT", `ws://` o `wss://` es válida y cualquier otra cosa se ignora (y se anota en el log, sin la dirección) | 1.1, 1.2, 2.6 |
| `src/lib/radar/source/create-source.ts` | `createSource(kind, deps)`: crea el `DemoSource` o el `CertStreamSource`. Está aparte de `ct-source.ts` para que ese archivo no dependa de las dos fuentes, que lo importan a él | 1.1 |
| `src/lib/radar/source/demo-source.ts` | Reproduce el archivo grabado a N Eventos por segundo y vuelve a empezar | 2.1 |
| `src/lib/radar/source/certstream-source.ts` | Adaptador del protocolo CertStream con `ws`: conexión, ping cada 30 s, reintentos, silencio y descartes. Es el único archivo de `lib/radar` que abre una conexión de red | 1.1–1.7, 2.4 |
| `src/lib/radar/hub.ts` | `RadarHub`: una sola instancia por proceso (`getRadarHub`, guardada en `globalThis` para que `next dev` no cree otra al recargar). Arranca y detiene una sola instancia de cada fuente, guarda las sesiones, los últimos 1.000 Eventos y los contadores, y reparte muestra, contadores y latido. Recibe el reloj y las fuentes como parámetros, para probarlo con relojes simulados | 1.3, 1.8, 10.6, 10.7, 10.9, 10.11 |
| `src/lib/radar/session.ts` | Estado de una Conexión del Radar: listas, búsqueda, cupos y Hallazgos | 4.2, 5.1–5.10, 10.9 |
| `src/lib/radar/detect/prepare.ts` | Trabajo común por Evento: normalización, Dominio registrado, palabras, etiquetas con las palabras de excepción tapadas y formas canónicas | 7.1, 7.6, 7.9, 7.11 |
| `src/lib/radar/detect/signals.ts` | Las señales a–f, cada una como una función pura | 7.2 |
| `src/lib/radar/detect/score.ts` | Suma, tope, regla de Dominios oficiales, empate y umbral | 7.1, 7.3, 7.4, 7.8 |
| `src/lib/radar/detect/structure.ts` | Señal (f): etiquetas y guiones, con los guiones de punycode contados sobre el nombre traducido | 7.2f |
| `src/lib/radar/detect/weights.ts` | La tabla de pesos, las 26 palabras de engaño y sus raíces | 7.2 |
| `src/lib/radar/detect/exceptions.ts` | La Lista de excepciones y `maskExceptions`, que tapa esas palabras antes de buscar la marca (sección "Lista de excepciones") | 7.11 |
| `src/lib/radar/detect/emission.ts` | Emisiones inesperadas y regla de prioridad | 8.1, 8.7 |
| `src/lib/radar/detect/display.ts` | `toDisplayDomain`: traduce las etiquetas `xn--` de una maleza con `domainToUnicode`, para el `displayDomain` del Hallazgo; un punycode inválido queda tal cual | 4.12 |
| `src/lib/radar/detect/confusables.ts` | Tabla de caracteres que se confunden con letras latinas | 7.2d |
| `src/lib/radar/log.ts` | El único logger del Radar: escribe solo cifras agregadas | 10.9 |
| `src/app/api/radar/session/route.ts` | `POST`: crea una sesión y pone su cookie | 10.9–10.12, 10.16, 10.18 |
| `src/lib/radar/api.ts` | La lógica de las rutas de sesión (crear, ping, `DELETE` y stream SSE), con el `RadarHub` como parámetro para probarla sin Next.js, igual que `lib/checker/handle-request.ts` del MVP | 1.8, 10.9, 10.14, 10.15 |
| `src/lib/radar/validate.ts` | Forma y límites del cuerpo de las peticiones. La normalización de marcas llega en la tarea 7 y la de Mi lista en la 13 | 10.10 |
| `src/app/api/radar/session/[id]/route.ts` | `PUT`: solo los campos que cambian, entre `watchlist`, `myDomains` y `threshold` (el modo llega en la tarea 19). Se valida todo antes de aplicar nada: si un campo no es válido, responde 400 y la sesión no cambia. Una Lista de vigilancia nueva cambia la sesión de grupo y se aplica a los Eventos que llegan desde ese momento (6.7). `DELETE`: cierra la sesión | 6.7, 7.3, 10.9, 10.10 |
| `src/app/api/radar/session/[id]/search/route.ts` | `PUT`: cambia o borra la búsqueda | 5.1, 5.10 |
| `src/app/api/radar/session/[id]/event/[eventId]/route.ts` | `GET`: devuelve el Evento completo para el detalle, o 410 si ya salió de memoria | 9.1 |
| `src/app/api/radar/session/[id]/ping/route.ts` | `POST`: ping del navegador cada 20 s (sección "Vida de una sesión") | 10.9 |
| `src/app/api/radar/session/[id]/replace/route.ts` | `POST`: reconexión. Descarta la sesión anterior si la cookie trae su secreto y crea una nueva | 1.9, 10.15 |
| `src/app/api/radar/session/[id]/stream/route.ts` | `GET`: el stream SSE de una sesión, autorizado por la cookie | 1.8, 4.2, 11.6 |
| `src/lib/radar/session-cookie.ts` | Crea, renueva, borra y comprueba la cookie con el secreto de la sesión | 10.9, 10.15 |
| `src/lib/radar/rate-limit.ts` | Cupo de creación de sesiones por IP, con ventana deslizante | 10.16 |
| `src/lib/radar/load.ts` | Medición de carga, niveles de pausa y rechazo por saturación | 10.17, 10.18 |
| `src/app/radar/page.tsx` | Página `/radar` | 3.1 |
| `src/components/radar/*` | `RadarView`, `RadarProvider`, `SeedStrip`, `RadarNotices`, `ConnectionStatus`, `RadarCounters`, `RadarFilters`, `EventFeed`, `EventRow`, `EventDetail`, `ProtectedFlowersPanel`, `EmissionToast`, `SproutHistory`, `FindingsAnnouncer`, `NeutralizedName`, `MetaphorTerm` | 3–6, 8, 9, 11, 13, 15 |
| `src/lib/storage/radar-store.ts` | Claves `cgm.radar.*` en localStorage | 2.9, 3.4, 5.6, 6.6, 7.3, 8.4–8.6 |
| `src/lib/radar-shared/initial-mode.ts` | `initialMode(liveAvailable, savedMode)`: el modo con que arranca el Radar (función pura, la usa el servidor) | 2.9 |
| `src/lib/client/radar-client.ts` | Sesión, SSE, reintentos y reenvío de listas | 1.9, 10.9 |
| `src/lib/client/radar-visibility.ts` | `visibilityAction(...)`: cuándo cerrar una pestaña oculta y cuándo reconectarla (función pura, con el reloj como parámetro) | 10.19, 10.20 |
| `src/lib/client/radar-emissions.ts` | Brotes guardados en `cgm.radar.emissions` (agregar, "Esperada", revisadas, contar sin revisar) y `radarMyDomains`, que arma Mi lista para enviarla | 8.4–8.6, 10.10 |
| `src/lib/client/radar-flowers.ts` | Lógica del panel "Flores protegidas" sin React: agregar, editar y quitar marcas, leer el campo de Dominios oficiales, y sugerir y aceptar los dominios de Mi lista que contienen la marca. Recibe `normalizeBrand` y `normalizeOfficial` como parámetro, porque el panel carga `tldts` con `import()` | 6.2–6.10 |
| `src/lib/client/radar-reasons.ts` | `reasonText`: cada motivo de sospecha en lenguaje sencillo, en el idioma elegido. Lo usan el detalle y el CSV | 7.5, 13.1, 14.1 |
| `src/lib/radar-shared/threshold.ts` | `isValidThreshold`: de 50 a 95, de 5 en 5. Lo usan el servidor (10.10) y el navegador al leer el umbral guardado | 7.3, 10.10 |
| `src/lib/client/radar-csv.ts` | Exportación de Hallazgos, reutilizando `csvCell` del MVP | 14 |
| `src/lib/radar/demo/generate.ts` | `generateDemoEvents(seed)`: arma las líneas del archivo demo, con el tipo de cada una solo para las pruebas | 2.3 |
| `scripts/generate-demo-events.ts` | Escribe el archivo demo con `generateDemoEvents`, siempre igual a partir de una semilla fija (mismo patrón que `scripts/check.ts` y `lib/checker/cli.ts`) | 2.3 |
| `scripts/radar-validation.ts` | `npm run radar:validation-check` (formato, cantidades y repetidos, sin puntajes) y `npm run radar:validation-hash -- --reason "<motivo>"` (regenera la huella) | 12.14, 12.16 |
| `data/radar/demo-events.jsonl` | Archivo demo generado (al menos 1.000 Eventos) | 2.1, 2.3 |

### Cambios en el MVP

| Archivo del MVP | Cambio | Requisitos |
|---|---|---|
| `lib/client/views.ts` | Nueva entrada `{ href: '/radar', labelKey: 'radar', titleKey: 'radarTitle', hideGardenStatus: true }` entre `domains` y `guide`. El tipo `labelKey` suma `radar`. El campo opcional `titleKey` existe porque el menú dice "Radar" y el título dice "Radar del jardín"; `hideGardenStatus`, porque el Radar no muestra el estado de las revisiones del jardín. Las vistas del MVP no usan ninguno de los dos | 3.1, 13.6, 15.1; MVP 2.7, 3.6, 3.7, 8.4 |
| `components/TopBar.tsx` | El título usa `t.nav[view.titleKey ?? view.labelKey]`. Hoy usa siempre el nombre del menú, así que sin este cambio el título sería "Radar". En las vistas con `hideGardenStatus` (solo el Radar) no se muestran la hora de la última revisión ni el botón "Revisar ahora", porque son del jardín (13.6; MVP 8.4). En las demás vistas siguen igual | 3.1, 13.6, 15.1; MVP 8.4 |
| `components/Sidebar.tsx` | Indicador con la cantidad de Emisiones inesperadas sin revisar, leído de `radar-store` con `useSyncExternalStore`, igual que las demás claves del MVP. Con el menú colapsado se ve como un punto con el número sobre el ícono. La cantidad forma parte del nombre accesible del enlace ("Radar, 3 brotes sin revisar"), porque con el menú colapsado el `aria-label` reemplaza al texto visible | 8.6 |
| `components/GuideView.tsx` y `components/radar/GuideRadar.tsx` | Nueva sección "Radar del jardín", al final de la Guía, después del jardín de muestra: Certificate Transparency, colores, términos con su término técnico, brotes, señales con ejemplos neutralizados y el apartado `#radar-lleno`. `RadarHelpButton` (en `RadarNotices.tsx`) es el botón (?) que reabre la explicación inicial. Las secciones del MVP no cambian de orden | 3.5, 10.11, 15.9 |
| `components/DomainName.tsx` | Opción `neutralized`: trata `[.]` como un solo bloque y corta después de él. Sin esa opción se comporta igual que hoy | 13.4 |
| `lib/i18n/es.ts` y `en.ts` | Nuevo bloque `radar`, más `nav.radar` y `nav.radarTitle` (la prueba de claves iguales ya existe) | 13.1, 15.1, 15.2 |
| `eslint.config.mjs` | Se agrega `@/lib/radar` y `@/lib/radar/*` **al mismo** bloque `no-restricted-imports` que ya protege `lib/checker`, no a un bloque nuevo. En ESLint, un segundo bloque con la misma regla para los mismos archivos reemplaza al primero, y se perdería en silencio la protección del Verificador | `structure.md` |
| `.kiro/specs/cert-garden-monitor/requirements.md` | Requirement 2.7 (suma `/radar`), 3.7 (nuevo orden del menú) y 14 (nueva sección de la Guía), como indica el Requirement 3 de esta spec. Se cambia en la misma tarea que el menú, para que la spec del MVP no quede desfasada | 3 |
| `playwright.config.ts` y `vitest.config.ts` | `CT_SOURCE_URL` vacía, para que las pruebas usen siempre el Modo demo, y cupo por IP alto en la suite end-to-end (sección "Testing Strategy"). Nada más cambia | 2.5, 10.16 |
| `tests/e2e/app.spec.ts` | Una prueba nueva del orden de las 5 opciones del menú. Las pruebas actuales buscan las opciones por nombre y no por cantidad, así que siguen pasando | 3.1 |
| `.kiro/steering/structure.md` y `tech.md` | Carpetas `lib/radar`, `lib/radar-shared`, `components/radar`, `data/radar`, `tests/fixtures/radar` y `tests/perf`; script `scripts/generate-demo-events.ts`; comandos `npm run test:perf`, `npm run radar:demo-data`, `npm run radar:validation-check` y `npm run radar:validation-hash`; en `tech.md`, SSE para el Radar y las dependencias `tldts` y `ws` | — |
| `README.md` | Cómo abrir el Radar, qué significa cada color y cómo configurar `CT_SOURCE_URL` | — |
| `docs/arquitectura.md` | Sección del Radar, con diagramas y texto (steering `docs.md`) | — |

## Fuente CT

### Interfaz

```ts
export type SourceStatus =
  | { state: 'live' }
  | { state: 'reconnecting'; attempt: number }
  | { state: 'unavailable'; since: string }; // más de 30 s sin conectar (Req 2.4)
// La hora del último Evento real (1.5) no va aquí: viaja como `lastLiveEventAt` en `ready` y `status`.

export interface CtSource {
  readonly kind: 'demo' | 'certstream';
  start(handlers: { onEvent(e: RadarEvent): void; onStatus(s: SourceStatus): void; onDiscard(): void }): void;
  stop(): void;
}
```

`createSource()` lee la configuración del entorno. Todas las variables son opcionales:

| Variable | Valor por defecto | Uso |
|---|---|---|
| `CT_SOURCE_URL` | sin definir: solo Modo demo | `ws://` o `wss://` de un servicio CertStream. Por ejemplo, el endpoint "lite" `/` de `certstream-server-go`, que no trae los bytes del certificado. Se lee una sola vez, al arrancar el servidor. Una dirección que no sea `ws://` ni `wss://` se ignora, como si no estuviera, y el servidor anota solo que no sirve (nunca la dirección, porque puede llevar claves). En local se puede poner en `.env.local`, que Next.js carga y Git ignora; las pruebas fijan la variable vacía y esa gana sobre el archivo |
| `RADAR_DEMO_RATE` | `20` | Eventos por segundo del Modo demo (Req 2.1). Las pruebas de rendimiento usan `500` (Req 11.1) |

### `DemoSource` (Req 2)

- Lee una sola vez `data/radar/demo-events.jsonl`, con un Evento por línea, y emite `RADAR_DEMO_RATE` Eventos por segundo. Los agrupa en tandas cada 50 ms y, al llegar al final, vuelve a empezar (2.1).
- La hora de recepción de cada Evento es la hora real del servidor, no la grabada.
- **Formato de cada línea:** `{ "domains": string[], "issuer": string, "notBefore": ISO, "notAfter": ISO, "log": string }`. Una línea es inválida (1.7) si no es JSON, no es un objeto, o no tiene `domains` como lista no vacía de textos o `issuer` como texto. Las líneas se separan por `\n`; `DemoSource` también acepta `\r\n`, por si Git cambia los finales de línea en Windows.
- El archivo lo genera `npm run radar:demo-data` (`scripts/generate-demo-events.ts`). Usa una semilla fija, así que el resultado es siempre el mismo, y se guarda en el repositorio. Contiene:
  - unos 1.000 Eventos legítimos. Los nombres son inventados (`.example`) o reales del archivo de ejemplo del MVP;
  - al menos 10 imitaciones por cada señal de la (a) a la (d), con nombres inventados que terminan en `.example` o `.test`. No hay ningún dominio de phishing real (2.3);
  - para que la demo muestre las 6 señales del 7.2, también 10 imitaciones con la marca contenida **sola** (vale 50: solo aparecen como maleza si el usuario baja el umbral a 50, 7.3) y 10 con **estructura anómala**, siempre junto con otra señal, porque (f) sola no suma (7.1);
  - Emisiones inesperadas para `github.com`, `wikipedia.org` y sus subdominios (2.3), incluidas algunas que además se parecen a una marca, para probar la regla de prioridad (8.7);
  - Eventos con 1.000 dominios en el SAN (para el 7.6), uno de ellos con un dominio sospechoso (para el 9.7), con HTML y scripts en los dominios (para el 12.6), y algunos Eventos con formato inválido (para el 1.7).

### `CertStreamSource` (Req 1)

- Se conecta por WebSocket y lee los mensajes con `message_type: "certificate_update"`. Toma estos campos:
  - `leaf_cert.all_domains`, `issuer` (CN u O), `not_before` y `not_after`;
  - `source.name` como log de origen;
  - `seen`, solo como dato de referencia.

  Descarta los mensajes de latido y cuenta como descartado cualquier mensaje que no tenga dominios o no se pueda leer (1.7).
- **Dependencia `ws`, solo en el servidor.** `certstream-server-go` [exige que el cliente mande un *ping* al menos cada 60 segundos](https://github.com/d-Rickyy-b/certstream-server-go). El cliente WebSocket que trae Node 24 sigue la API estándar del navegador, que no permite enviar *pings*. Por eso se usa `ws`, que manda uno cada 30 s. Se justifica según la regla 2 de `tech.md`.
- **Estado `live`:** se avisa apenas el socket se abre (1.5). El contador de intentos fallidos vuelve a 0 con el **primer mensaje** de la conexión, no al abrirse, para que un servidor que acepta y corta enseguida no mantenga la espera en 1 s.
- **Reintentos:** si se corta la conexión, espera 1, 2, 4, 8, 16 y luego 30 s entre intentos, y avisa el estado `reconnecting` con el número de intento (1.4).
- **Silencio:** si pasan 60 s sin ningún mensaje (un latido cuenta; un `pong` no), cierra el socket y aplica los reintentos (1.6).
- **Fuente no disponible:** si pasan más de 30 s sin conectar, contados desde que empezó el corte, avisa `unavailable` una sola vez, con la hora en que empezó, y sigue reintentando. Mientras siga sin conectar no vuelve a avisar `reconnecting`; al conectar avisa `live` (2.4).
- **Saludo y tamaño:** el saludo de WebSocket tiene 15 s para completarse, y un mensaje de más de 2 MiB corta la conexión. Los dos valores están en `radar-limits.ts`.
- **El emisor:** es el CN del emisor; si es corto (`R3`, `E5`, `WR1`) se le antepone la organización, así que se ve `Let's Encrypt R3`, igual que en el archivo del Modo demo. Sin CN se usa la organización, y sin ninguna, el texto agregado (`/C=US/O=…`) o `—`. Cada texto se corta a 200 caracteres. Las fechas llegan en segundos desde 1970 y se convierten a texto ISO en UTC; si no son válidas quedan en `null`. El log de origen sale de `source.name`.
- **Qué se descarta (1.7):** un texto que no es JSON, un mensaje que no es un objeto, un `message_type` distinto de `certificate_update` y de `heartbeat` (por ejemplo, el de `/domains-only`: se nota enseguida en el contador) y un certificado sin `all_domains`, con la lista vacía o con elementos que no son texto. Los latidos se ignoran sin contarlos.
- **Cierre:** `RadarHub` llama a `stop()` cuando pasan 30 s sin ninguna sesión en vivo (1.3). `stop()` quita los oyentes del socket, lo termina y borra todos los temporizadores.

### Modo en vivo y Modo demo a la vez

**Elección del modo (2.8, 2.9):**
- **Control:** si hay `CT_SOURCE_URL`, `ConnectionStatus` muestra un selector de dos opciones ("En vivo" / "Invernadero (modo demo)"), accesible con teclado como un grupo de radio. Sin `CT_SOURCE_URL` no se muestra, porque solo existe el Modo demo (2.6).
- **Memoria:** la elección se guarda en `cgm.radar.mode` (`'live' | 'demo'`), con el mismo `createLocalStore` que el modo oscuro, el idioma y el menú. También se guarda cuando el usuario acepta los ofrecimientos de 2.4 y 2.7.
- **Al abrir el Radar:** el navegador manda en el `POST` lo que tiene guardado (`savedMode`, o `null`). El servidor decide con `initialMode(liveAvailable, savedMode)`, una función pura de `radar-shared/initial-mode.ts`, y responde `{ sessionId, mode, liveAvailable }`. Así el navegador no necesita saber de antemano si hay `CT_SOURCE_URL`:

  | ¿Hay Fuente CT? | `cgm.radar.mode` | Empieza en |
  |---|---|---|
  | Sí | sin guardar | En vivo |
  | Sí | `live` o `demo` | Lo guardado |
  | No | cualquiera | Invernadero. **No** se borra lo guardado, para usarlo cuando vuelva a haber Fuente CT |

- **Pestañas abiertas:** cambiar el modo en una pestaña actualiza lo guardado, pero no cambia las pestañas que ya están abiertas (2.8). La clave se lee solo al crear la sesión, no se escucha el evento `storage`.

**Hora del último Evento real (1.5):** `RadarHub` guarda `lastLiveEventAt`, la hora del último Evento que llegó de la Fuente CT, y la conserva aunque detenga la fuente por falta de sesiones. La envía en `ready` y en cada `status`, también a las sesiones en Modo demo, para que "Reconectando" e "Invernadero (modo demo)" puedan mostrarla. Si nunca llegó ninguno, vale `null` y no se muestra.

Cada sesión elige su modo: `live`, si hay `CT_SOURCE_URL`, o `demo`. `RadarHub` mantiene **una sola instancia de cada fuente** y las arranca o detiene según haya sesiones suscritas (1.3, 10.7). Así, un usuario puede pasarse al Modo demo (2.4) sin afectar a los demás. Volver a "En vivo" es una acción del usuario (2.7), que hace `PUT { mode: 'live' }`.

**Cómo lo resuelve el servidor (tarea 19):**
- **Suscripciones:** cada sesión está suscrita a la fuente de su modo (`syncSubscriptions`). Una sesión en Modo demo recibe solo los Eventos grabados, aunque esté suscrita también a la fuente en vivo.
- **Cierre de la Fuente CT (1.3):** cuando la última sesión suscrita se va, `RadarHub` espera `RADAR_SOURCE_IDLE_CLOSE_MS` = 30 s antes de detenerla. Si alguien se suscribe en ese lapso, la espera se cancela y no se abre una conexión nueva. El Modo demo se detiene en el acto. Al detenerse la Fuente CT se borra su estado, pero `lastLiveEventAt` se conserva.
- **`PUT { mode }` (`updateMode`):** cambia solo esa sesión, le manda un `status` con su modo nuevo y no toca a las demás. Pedir `live` sin Fuente CT responde 400. Los contadores no se reinician: lo contado en el modo anterior se guarda (`carriedTotal`) y se sigue sumando con la fuente nueva.
- **Sesión pendiente de la fuente (2.7):** si una sesión pasa de `live` a `demo` mientras la fuente en vivo **no** está en `live` (el caso del ofrecimiento del 2.4), queda suscrita a ella solo para recibir sus `status`. Eso mantiene abierta la conexión, que es lo correcto porque tiene el Radar abierto (1.3). Cuando la fuente avisa `live`, la sesión recibe el `status`, deja de vigilarla y, si nadie más la usa, la fuente se cierra a los 30 s. Si la fuente estaba en `live` al cambiar, no se queda pendiente: se cierra a los 30 s y el usuario puede volver con el selector.
- **`status` para todas:** cada cambio de estado de la fuente en vivo se manda a todas las sesiones conectadas, también a las de Modo demo, para que muestren la hora del último Evento real y puedan ofrecer volver.

**Cómo lo resuelve el navegador (tarea 19):**
- **Mi modo:** `RadarProvider` lee `cgm.radar.mode` **una sola vez**, al abrir la vista, y desde entonces usa el modo de su pestaña. Al reconectarse manda ese, no lo que otra pestaña haya guardado (2.8). Al elegir un modo, lo guarda en `cgm.radar.mode` (2.9) y manda el `PUT`.
- **El selector** refleja el modo que informa el servidor, no el que se acaba de pedir: si el cambio falla, no se queda mostrando un modo que no es.
- **Al cambiar de modo** se quitan las filas del flujo, para no mezclar certificados reales con grabados. Los contadores de malezas y brotes y los Hallazgos para exportar siguen.
- **Ofrecimientos (`SourceOffer`):** si estás en `live` y la fuente está `unavailable`, ofrece "Pasar al Invernadero" (2.4). Si pasaste por ese ofrecimiento y la fuente vuelve a `live`, ofrece "Volver a En vivo" (2.7). Nunca cambia el modo solo. Si elegiste el Modo demo con el selector mientras la fuente funcionaba, no se ofrece volver: el selector basta.
- **Estado (`ConnectionStatus`):** con la fuente en `reconnecting` o `unavailable` muestra "Reconectando", con la hora del último Evento real; sin estado todavía, "Conectando…".

## Transporte

### Secuencia

```mermaid
sequenceDiagram
  participant B as Navegador (RadarProvider)
  participant S as /api/radar/session[/<id>/...]
  participant E as /api/radar/session/<id>/stream (SSE)
  participant H as RadarHub

  B->>S: POST /api/radar/session { watchlist, myDomains, threshold, mode }
  Note over B,S: al reconectar: POST /api/radar/session/<idAnterior>/replace, con la cookie anterior
  S->>H: saturación (10.18), cupo por IP (10.16), validar (10.10), descartar la sesión anterior (10.15), máximos de sesiones (10.11) y de configuraciones (10.12)
  H-->>S: id público + secreto (128 bits cada uno)
  S-->>B: 201 { sessionId } + Set-Cookie cgm_radar=<secreto>; Path=/api/radar/session/<id>; HttpOnly; Secure; SameSite=Strict
  B->>E: GET (EventSource; el navegador manda la cookie solo a esa ruta)
  E->>H: comprobar el secreto y adjuntar el stream a la sesión
  loop mientras esté abierta
    H-->>B: event: finding / sample / match
    H-->>B: event: counters (1 por segundo)
    H-->>B: ": hb" (latido cada 15 s)
  end
  B->>S: PUT /session/<id> { watchlist | myDomains | threshold | mode }
  B->>S: PUT /session/<id>/search { q } o { q: null }
  loop cada 20 s
    B->>S: POST /session/<id>/ping
  end
  B->>S: DELETE /session/<id> (al salir, con fetch y keepalive)
  Note over H: Al cerrarse el stream, con DELETE o tras 60 s sin ping, la sesión se descarta (10.9)
```

### Sesiones

- **Al crear la sesión:** `POST /api/radar/session` valida el cuerpo y devuelve 201 con un `sessionId` público (`crypto.randomUUID()`) y la cookie con el secreto (sección "Cookie de sesión"). Responde:
  - 400 con un motivo, si las listas no son válidas;
  - 413, si el cuerpo pasa de `RADAR_BODY_MAX_BYTES` = 384 KB. El caso más grande válido es de unos 272 KB: 50 marcas con 20 Dominios oficiales de hasta 253 caracteres cada uno (unos 256 KB), más los 50 dominios de Mi lista y la búsqueda. Un límite más bajo rechazaría listas que la spec permite;
  - 429 con `{ reason }`: `max_sessions` (10.11), `max_groups` (10.12), `rate_limited` con `Retry-After` (10.16) u `overloaded` (10.18). En los cuatro casos la interfaz muestra un aviso, nunca el Modo demo: con `max_sessions`, `max_groups` y `overloaded`, el aviso de radar lleno (sección "Aviso de radar lleno"); con `rate_limited`, el aviso del 10.16.
- **El stream:** si no se adjunta en 10 s, la sesión se descarta. Cada pestaña tiene su propia sesión y cuenta para el máximo (10.11).
- **Quién puede usarla:** solo quien tiene la cookie con el secreto. El `sessionId` público va en las URLs y puede quedar en los registros de acceso, pero por sí solo no sirve para nada.
- **Al cerrarse:** cuando el navegador cierra el stream, la sesión y todo su estado se borran en el acto: listas, búsqueda, cupos y Hallazgos (10.9).
- **Al salir de la vista:** el navegador envía el `DELETE` con `fetch(url, { method: 'DELETE', keepalive: true })` en `pagehide` y al desmontar `RadarProvider`. No se usa `sendBeacon`, porque solo puede enviar `POST`. Si el `DELETE` no llega, la sesión se descarta igual al cerrarse el stream o a los 60 s sin ping.

### Cookie de sesión

`EventSource` no permite enviar cabeceras, pero sí manda las cookies del mismo origen. Por eso el secreto de la sesión viaja en una cookie y nunca en la URL, y los registros de acceso (del ALB o de cualquier proxy) pueden quedar activos.

- **Dos valores por sesión:**
  - el `sessionId` **público**, que va en la ruta (`/api/radar/session/<id>/...`);
  - el **secreto**, de 128 bits (`crypto.randomBytes(16)` en base64url), que va solo en la cookie.

  El servidor guarda el secreto en memoria con la sesión y lo compara con `crypto.timingSafeEqual`. Si falta o no coincide, responde 404, igual que si la sesión no existiera, para no revelar cuáles existen.
- **Atributos:** `cgm_radar=<secreto>; Path=/api/radar/session/<id>; HttpOnly; Secure; SameSite=Strict; Max-Age=120`.
  - `Path` hace que cada pestaña tenga su propia cookie: el navegador solo manda la de la ruta de esa sesión, así que dos pestañas no se pisan aunque la cookie se llame igual.
  - `HttpOnly` impide que el JavaScript de la página la lea.
  - `SameSite=Strict` impide que otro sitio use la sesión.
- **Cómo se pone:** con la cabecera `Set-Cookie` de la respuesta (`session-cookie.ts`), en los Route Handlers de `POST`, `ping` y `replace`. Es lo mismo que hace `(await cookies()).set(...)`, pero se puede probar sin Next.js. La documentación de Next.js (`api-reference/functions/cookies.md`) aclara que una cookie no se puede poner después de que empieza un stream, así que el stream SSE nunca la toca.
- **Renovación:** cada ping (20 s) vuelve a poner la cookie con `Max-Age=120`. Si la pestaña se cierra, la cookie vence sola a los 2 minutos. El `DELETE` y el `replace` la borran con `Max-Age=0`.
- **Local:** Chrome, Edge y Firefox aceptan cookies `Secure` en `http://localhost`, porque lo tratan como origen seguro. Las pruebas de Playwright usan Chromium. **Riesgo a comprobar en la tarea:** Safari puede rechazar cookies `Secure` en `http://localhost`. Si pasa, el Radar en local no funcionaría en Safari, y queda anotado como limitación conocida. En AWS se sirve por HTTPS y no aplica.
- **Logs:** el secreto nunca se escribe en logs. `log.ts` no acepta texto libre (sección "Seguridad y privacidad").

### Mensajes SSE

| `event:` | `data:` (JSON) | Cuándo |
|---|---|---|
| `ready` | `{ mode, liveAvailable, sourceStatus, lastLiveEventAt }` | Al adjuntar el stream |
| `status` | `{ mode, sourceStatus, lastLiveEventAt, degraded }` | Cuando cambia el estado de la fuente en vivo, el nivel degradado o el modo de esa sesión (1.4, 1.5, 2.4, 2.7, 2.8, 10.17). `sourceStatus` es siempre el de la fuente en vivo, también para una sesión en Modo demo |
| `sample` | `EventSummary` | Como máximo 10 por segundo, solo Eventos normales (4.2) |
| `finding` | `Finding` (con su `EventSummary`) | Siempre, sin tope (4.2) |
| `match` | `EventSummary` | Coincidencias de la búsqueda, como máximo 20 por segundo (5.9) |
| `counters` | `Counters` | Una vez por segundo (11.6) |
| comentario `: hb` | — | Cada 15 s, para que balanceadores y proxies no cierren la conexión por inactividad |

```ts
interface EventSummary {
  id: string;                 // identificador interno, para pedir el detalle
  receivedAt: string;         // ISO UTC; la interfaz lo muestra en hora local (4.1)
  primaryDomain: string;      // CN o primer SAN, sin "*."
  extraCount: number;         // dominios adicionales del SAN (4.1)
  issuer: string;
}
interface Counters {
  eventsLast60s: number;      // global (4.6)
  totalSinceOpen: number;     // global, desde que se abrió esta sesión (4.6)
  discarded: number;          // global, formato inválido (1.7)
  capacityDroppedSinceOpen: number; // global, descartados por capacidad desde que se abrió esta sesión (10.22)
  matchesLastMinute: number | null; // de esta sesión, si hay búsqueda (5.9)
}
type Finding =
  | { kind: 'emission'; event: EventSummary; matched: string; watched: string }
    { kind: 'suspicious'; event: EventSummary; domain: string; displayDomain: string; brand: string; score: number; reasons: Reason[] };
// displayDomain: el dominio con las etiquetas xn-- traducidas a sus letras originales (4.12); igual a domain si no tiene punycode.
```

- **Peso de cada mensaje:** el `EventSummary` no trae la lista completa de dominios, porque un certificado puede tener 1.000. El detalle la pide con `GET /session/<id>/event/<eventId>` (9.1). El servidor guarda los últimos 1.000 Eventos (10.6).

### Detalle de un Evento que ya no está en memoria (Req 9.1, 9.6, 9.7)

A 250–500 Eventos por segundo, un Evento normal sale de la lista de 1.000 en 2 a 4 segundos. Por eso el detalle tiene tres casos:

| Caso | De dónde salen los datos | Qué ve el usuario |
|---|---|---|
| El Evento sigue en memoria | La lista de 1.000 Eventos | El detalle completo del 9.1 |
| Es un Hallazgo de esta sesión (9.7) | La copia que guarda la sesión (hasta 500 Hallazgos). Cada copia conserva el resumen, las fechas, el log de origen y **hasta 100 dominios**, más la cantidad de los que faltan | El detalle completo, con el puntaje y los motivos (9.2). Si el certificado tenía más de 100 dominios: "Se muestran 100 de N dominios", con el enlace a crt.sh |
| Es un Evento normal que ya salió de memoria (`GET` responde 410) (9.6) | El `EventSummary` que ya tiene el navegador | Hora, dominio principal, cantidad de dominios adicionales y emisor, con el aviso "Este certificado ya no está en la memoria del radar (se guardan los últimos 1.000), así que no se pueden mostrar todos sus dominios ni sus fechas. Puedes verlo completo en crt.sh", y el enlace (9.3). Si el dominio es sospechoso, "Copiar" sigue copiándolo neutralizado (9.5) |

El texto está en los dos idiomas. Si la petición del detalle falla por la red, se muestra el mismo aviso del tercer caso, con "Reintentar".
- **Cabeceras del stream:**
  - `Content-Type: text/event-stream`
  - `Cache-Control: no-cache, no-transform`
  - `X-Accel-Buffering: no`, como recomienda `guides/streaming.md`
  - `Connection: keep-alive`

  `no-transform` evita que la compresión acumule el stream antes de enviarlo. **Comprobado en la tarea 4** con `next build` y `next start`: pidiendo `gzip, deflate, br`, la respuesta sale sin `Content-Encoding`, y los contadores llegan uno por segundo, no todos juntos al final. El stream empieza con un comentario de relleno de 2 KB, porque Safari no muestra nada hasta recibir 1.024 bytes (`guides/streaming.md`). Un segundo stream para la misma sesión responde 409.
- **Desarrollo local:** HTTP/1.1 permite como máximo 6 conexiones por origen, y cada pestaña con el Radar abierto usa una. En AWS, el ALB sirve HTTP/2 y ese límite no aplica.

### Reconexión del navegador (Req 1.9)

`radar-client.ts` no usa el reintento automático de `EventSource`. Ante un error, cierra el `EventSource`, espera 1, 2, 4, 8, 16 y luego 30 s, crea una **sesión nueva** con `POST /api/radar/session/<id anterior>/replace`, que lleva sus listas y su búsqueda, y abre otro stream. Como esa ruta está dentro del `Path` de la cookie anterior, el navegador la manda sola y el servidor puede comprobar que la pestaña es la dueña de la sesión que reemplaza (10.15). Si la sesión anterior ya no existe, simplemente se crea la nueva. Mientras tanto muestra "Reconectando". Al volver, avisa una vez que los Hallazgos de ese intervalo no se recuperan.

## Capacidad y protección del servidor (una sola tarea)

Todo lo de esta sección corre dentro del único proceso de la tarea de ECS. No necesita ningún almacén compartido.

### Máximos

| Límite | Valor por defecto | Si se alcanza |
|---|---|---|
| `RADAR_MAX_SESSIONS`: sesiones simultáneas (Req 10.11) | 10 | `POST` responde 429 con `{ reason: 'max_sessions' }`. La interfaz muestra el aviso de radar lleno |
| `RADAR_MAX_GROUPS`: configuraciones distintas (marcas en orden y Dominios oficiales; el umbral **no** cuenta) (Req 10.12) | 10, igual que `RADAR_MAX_SESSIONS` y que la prueba del 7.6 | Una sesión con una configuración **nueva** recibe 429 con `{ reason: 'max_groups' }`. Una sesión cuya configuración ya existe se acepta, porque no agrega trabajo. La respuesta incluye `initialAvailable`, que dice si la configuración de la Lista de vigilancia inicial ya está en uso. La interfaz solo ofrece "Usar la lista inicial" cuando es `true`, porque si no, también se rechazaría. Ese botón va dentro del aviso de radar lleno, que nunca ofrece el Modo demo |

El costo de la detección crece con los grupos, no con las sesiones (sección "Detección, paso 3"). Con los valores por defecto, el máximo de grupos nunca se alcanza antes que el de sesiones: existe para quien publique la app con más sesiones (por ejemplo `RADAR_MAX_SESSIONS=50` y `RADAR_MAX_GROUPS=10`), así el trabajo de detección queda dentro de lo que mide la prueba del 7.6.

- **Cómo se revisa (tarea 20):** el `RadarHub` guarda los máximos en `limits` (`maxSessions`, `maxGroups`, `sessionsPerIpPerMin` y `trustProxy`, que salen de `RADAR_MAX_SESSIONS`, `RADAR_MAX_GROUPS`, `RADAR_SESSIONS_PER_IP_PER_MIN` y `RADAR_TRUST_PROXY`, con los valores por defecto de `radar-limits.ts`). `checkCapacity(lista)` responde `null` si una sesión nueva cabe, o el `RejectBody` del 429: primero los lugares de sesiones y después las configuraciones. La huella de una configuración (`groupKeyOf`) son las marcas en orden con sus Dominios oficiales; una Lista de vigilancia vacía no tiene huella, porque no hace trabajo de detección, y siempre se acepta. `openSession` no revisa nada: quien la pide llama antes a `checkCapacity`.
- **El umbral no forma grupo:** el puntaje se calcula por grupo y el umbral se aplica después, por sesión. Así, mover el control del umbral (7.3) nunca crea un grupo nuevo ni puede ser rechazado.
- **Cambiar las flores protegidas con los grupos llenos (10.13):** si un `PUT` con una Lista de vigilancia nueva crearía un grupo por encima del máximo, responde 429 con `{ reason: 'max_groups' }` y la sesión sigue con su lista anterior (`checkWatchlistChange`). Si la sesión es la única de su grupo, ese grupo se libera al cambiar, así que la lista nueva no ocupa un lugar más y se acepta. El `PUT` se valida entero antes de aplicar nada: si se rechaza, tampoco cambia el umbral ni Mi lista que viajaran en la misma petición. El cambio sí se guarda en el navegador (6.6). La interfaz muestra "El radar está lleno: tus flores protegidas nuevas se guardaron, pero se aplicarán cuando haya lugar", con "Reintentar". También se reintenta en la siguiente reconexión.
- **Prueba de rendimiento (7.6):** se mide con 10 sesiones en 10 grupos distintos y los valores por defecto, sin cambiar ningún límite, y con **marcas realistas**: nombres de marcas conocidas (10 configuraciones de 50 marcas tomadas de un catálogo de 100) y marcas que no aparecen en los dominios. Resultado el 2026-12-13: un Evento de hasta 10 dominios tarda 0,2 a 0,5 ms en promedio, y uno de unos 1.000 dominios, 21 a 39 ms como máximo; se sostienen entre 1.400 y 3.500 Eventos por segundo.
- **Límite conocido del 7.6 (aceptado por la dueña del proyecto el 2026-12-13):** si cada una de 500 marcas distintas coincide con una de las palabras más repetidas de un certificado grande (están escritas en casi todos sus dominios), un Evento de 1.000 dominios tarda unos 230 ms (hasta 600 ms en una corrida) y se sostienen unos 700 Eventos por segundo. Con 50 marcas muy repetidas compartidas por las 10 configuraciones, el máximo queda entre 35 y 53 ms. No es un caso que se dé en la práctica, y por eso no es parte de la meta. Aun así el análisis por partes de 10 ms evita que el servidor se bloquee: lo más que se midió seguido fue 17 ms. Estos dos casos se miden en `tests/perf/detection.perf.ts` solo como informe, y solo se exige que no se bloquee más de 50 ms seguidos y que se sostengan 500 Eventos por segundo. Si algún día hiciera falta cubrirlo: analizar los certificados grandes en un hilo aparte, o analizar una sola vez por configuración distinta los certificados de más de 300 dominios.

### Vida de una sesión

- **Ping del navegador (10.14):** el navegador envía `POST /api/radar/session/<id>/ping` cada `RADAR_CLIENT_PING_MS` = 20 s. SSE solo va del servidor al navegador, así que este es el "latido de respuesta".
  - **Pestañas en segundo plano:** Chrome limita los temporizadores de una pestaña oculta a una vez por minuto, y con eso un `setInterval` de 20 s no alcanzaría a mandar el ping antes de los 60 s. Por eso el ping no depende de un temporizador: lo dispara la llegada del mensaje `counters`, que el servidor manda cada segundo. Cuando pasaron 20 s o más desde el último ping, se manda otro. Los mensajes de red no sufren ese límite. El `setInterval` queda solo como respaldo.
- **Expiración (10.14):** el servidor descarta una sesión si pasan `RADAR_SESSION_TTL_MS` = 60 s sin ping ni ninguna otra petición de esa sesión, aunque su stream siga abierto. Ese caso puede darse cuando un proxy deja la conexión colgada. También la descarta al cerrarse el stream, con un DELETE o si no se adjunta un stream en 10 s.
- **Cómo se mide la señal de vida (tarea 20):** cada sesión guarda `lastSeenAt`. `RadarHub.authorize` lo actualiza en toda petición con la cookie correcta (el ping, el `PUT`, la búsqueda, el detalle, el stream), y una petición con otra cookie no cuenta. Los mensajes que el servidor manda al navegador, como los contadores, tampoco cuentan.
- **Limpieza periódica:** cada 10 s (`RADAR_SWEEP_MS`), `RadarHub` recorre las sesiones y aplica esas reglas. El intervalo corre mientras haya sesiones, a partir de la primera, así que una sesión se descarta entre el segundo 60 y el 70 sin señal. Descartar una sesión es lo mismo que cerrarla: se borran sus listas, su búsqueda y sus Hallazgos (10.9).
- **Sesiones huérfanas por reconexión (10.15):** la reconexión usa `POST /api/radar/session/<id anterior>/replace`. Si esa sesión todavía existe y la cookie trae su secreto, el servidor la descarta antes de crear la nueva, así una pestaña nunca ocupa dos lugares del máximo. Sin el secreto correcto no se descarta nada: nadie puede cerrar la sesión de otra persona conociendo solo el `sessionId` público.
- **Qué hace `replace` (tarea 20):** `POST /api/radar/session/<id anterior>/replace` hace lo mismo que el `POST` de creación, con este orden: cupo por IP, validar el cuerpo, descartar la sesión anterior si la cookie trae su secreto, revisar los máximos y abrir la nueva. Si el cupo por IP lo rechaza, la sesión anterior no se toca. Si la sesión anterior ya no existe, simplemente crea la nueva. Cuando descarta la anterior, la respuesta también borra su cookie. En la práctica, cuando el stream se corta, el servidor ya descartó esa sesión por su cuenta (al cerrarse el stream, 10.9); `replace` cubre el caso en que el corte no llegó al servidor, como un proxy que deja la conexión colgada. El cliente lo usa solo después de perder una sesión; la primera conexión y la vuelta de una pestaña oculta que ya cerró la suya son `POST` normales.

### Pestañas ocultas (Req 10.19 y 10.20)

- **Cuándo se cierra:** `radar-client.ts` anota la hora en que la pestaña se oculta (`visibilitychange` con `document.visibilityState === 'hidden'`). Al llegar cada mensaje `counters`, revisa si pasaron `RADAR_HIDDEN_CLOSE_MS` = 5 minutos. Si pasaron, cierra el `EventSource` y envía el `DELETE` con `keepalive` (sección "Sesiones").
  - Se revisa con los mensajes y no con un temporizador por lo mismo que el ping: Chrome limita los temporizadores de las pestañas ocultas a una vez por minuto, y con un `setTimeout` el cierre podría llegar hasta un minuto tarde.
  - Si el navegador congela la pestaña y no procesa mensajes, el servidor la cierra igual a los 60 s sin ping (10.14).
- **Qué libera el servidor:** el `DELETE` descarta la sesión como cualquier cierre (10.9). Libera su lugar del máximo de sesiones y, si era la última de su grupo, también el de configuraciones.
- **Si el navegador cortó el stream mientras estaba oculta:** en el celular, con la pantalla bloqueada, el navegador puede cortar el stream y dejar de entregar mensajes. Entonces la regla de los 5 minutos nunca llega a revisarse. Por eso, al volver a verse, si la pestaña estuvo oculta 5 minutos o más, se trata igual que una sesión cerrada por estar oculta: se reconecta sin la espera creciente del 1.9 y con el aviso del 10.20, en lugar del aviso del 1.9.
- **Al volver a verse:** cuando `visibilityState` pasa a `visible` y la sesión se había cerrado por estar oculta, `radar-client.ts` crea una sesión nueva con `POST /api/radar/session`. No usa `replace`, porque ya no hay nada que reemplazar. Lleva las listas y la búsqueda activa, igual que la reconexión del 1.9. Mientras tanto muestra "Reconectando".
- **El aviso (10.20):** al conectar, `RadarNotices` muestra durante `RADAR_RETURN_NOTICE_MS` = 5 s el texto del 10.20, dentro de una región `aria-live="polite"` para que lo anuncien los lectores de pantalla. Reemplaza al aviso del 1.9, así no aparecen dos avisos seguidos.
- **Si no puede reconectar:** si el servidor responde 429, se muestra el aviso que corresponde (radar lleno o límite por IP) en lugar del aviso de vuelta. La pestaña no reintenta sola en ese caso: espera a que el usuario toque "Reintentar".
- **Cómo lo hace el cliente (tarea 21):** `RadarClient` escucha `visibilitychange`, anota `hiddenSince` y revisa la regla de los 5 minutos cada vez que llega un `counters` y también con el temporizador de respaldo de 20 s, para cubrir el caso en que no llegan mensajes. Al cerrarse queda en "Reconectando" y no reintenta. Si un reintento pendiente se dispara cuando ya pasaron 5 minutos oculta, tampoco conecta: espera a que la pestaña vuelva a verse. Al volver, `visibilityAction` decide: si la conexión se cerró por estar oculta, `POST` normal; si el navegador cortó el stream y la pestaña nunca llegó a cerrarla, cierra el stream que quedara y reemplaza esa sesión con `replace`. En los dos casos reconecta sin la espera creciente del 1.9, y la información de conexión marca `returnedFromHidden`, que `ReturnedNotice` muestra 5 s, en lugar de `recoveredFromLoss`. `dismissNotices` borra los dos avisos en el propio cliente, para que no reaparezcan con el siguiente cambio de estado.
- **Lógica aislada:** la decisión de cerrar o reconectar está en `src/lib/client/radar-visibility.ts` como una función pura, `visibilityAction(state, hiddenSince, now, closedByHidden)`, que recibe el reloj como parámetro (`tech.md` regla 7).

### Aviso de radar lleno (Req 10.11, 10.12 y 10.18)

- **Cuándo:** `POST` o `replace` responden 429 con `max_sessions`, `max_groups` u `overloaded`.
- **Qué muestra:** `RadarNotices` muestra "El radar está lleno. Vuelve a intentarlo en unos minutos", un botón "Reintentar" y un enlace a `/guia#radar-lleno`. Con `max_groups` y `initialAvailable: true`, también muestra "Usar la lista inicial" (10.12).
- **Sin Modo demo:** no ofrece el Modo demo, porque en el servidor ocupa un lugar igual que "En vivo" (ver "Riesgos", punto 7).
- **"Reintentar":** hace un `POST` nuevo. No reintenta solo, para no gastar el cupo por IP (10.16).
- **Cómo se muestra (tarea 20):** el cliente deja la conexión en el estado `rejected`, con el motivo en `reject`. `ConnectionStatus` muestra "Radar lleno" ("Demasiadas conexiones" si es el cupo por IP), y `RejectedNotice` (`role="alert"`) el texto: el de radar lleno para `max_sessions`, `max_groups` y `overloaded`, y "Demasiadas conexiones seguidas. Vuelve a intentarlo en N segundos" para `rate_limited`, que no lleva el enlace a la Guía porque no es un problema de cupo del radar. "Usar la lista inicial" restaura `cgm.radar.watchlist` y reintenta. `ListFullNotice` es el aviso del 10.13, que no corta la conexión: aparece con la sesión abierta, "Reintentar" vuelve a enviar la lista, y se quita cuando el servidor la acepta o cuando se abre una sesión nueva con la lista guardada.
- **En la Guía:** la sección "Radar del jardín" tiene un apartado con `id="radar-lleno"`. La tarea 20 crea la sección con ese apartado; la tarea 24 la completa con el resto de las explicaciones. Explica que el radar admite un número fijo de pestañas a la vez y que el lugar se libera cuando alguien cierra el Radar o lo deja oculto más de 5 minutos (3.5).

### Límite de creación de sesiones por IP

- **Cupo (10.16):** `RADAR_SESSIONS_PER_IP_PER_MIN` = 6 creaciones por minuto, configurable con la variable del mismo nombre, con una ventana deslizante en memoria. Si se supera, `POST` y `replace` responden 429 con `Retry-After`, y la interfaz muestra "Demasiadas conexiones seguidas. Vuelve a intentarlo en N segundos". Solo cuentan las sesiones creadas: las peticiones rechazadas (400, 413 o 429) y los intentos que no llegan al servidor no gastan cupo. Así, una pestaña que reconecta con la espera del 1.9 (1, 2, 4, 8, 16 y 30 s) no se bloquea a sí misma, porque solo el intento que funciona crea una sesión.
- **Qué IP se usa:**
  - con `RADAR_TRUST_PROXY=true` (en AWS, detrás del ALB), la última dirección de `X-Forwarded-For`;
  - sin proxy (en local), todas las peticiones comparten un único cupo, porque los Route Handlers no exponen la IP del cliente. Con un solo usuario local eso no molesta.
- **Memoria:** las entradas de la ventana se limpian en el mismo recorrido de 10 s. La IP no se escribe en logs.
- **Cómo se implementa (tarea 20):** `SessionRateLimiter` (`rate-limit.ts`) guarda las horas de las últimas creaciones de cada clave, con `check` (no gasta cupo) y `record` (solo cuando la sesión llegó a abrirse). `Retry-After` y `retryAfterS` son los segundos hasta que sale de la ventana la creación más vieja. `quotaKey` elige la clave: con `RADAR_TRUST_PROXY=true`, la última dirección de `X-Forwarded-For` (la que agrega el balanceador; las anteriores las puede inventar el cliente) o `unknown` si falta o es enorme, y sin proxy, siempre `local`.

### Modo degradado

`RadarHub` mide cada segundo dos cosas:
- la **carga**: el tiempo dedicado a preparar y detectar, dividido por 1 segundo;
- la **presión de salida** de cada stream: si el búfer del `ReadableStream` está lleno porque el navegador lee lento.

Siempre se analizan **todos** los Eventos (10.17). Solo hay dos niveles de pausa y, por encima, el rechazo de conexiones nuevas:

| Nivel | Se activa cuando | Qué se deja de enviar o hacer | Qué se sigue enviando |
|---|---|---|---|
| 0, normal | Carga < 70 % | — | Todo |
| 1 (10.17) | Carga ≥ 70 % durante 3 s | **La muestra de Eventos normales**, a todas las sesiones | Hallazgos, coincidencias de búsqueda, contadores y latido |
| 2 (10.17) | Carga ≥ 85 % durante 3 s | Además, las coincidencias de búsqueda | Hallazgos, contadores y latido |
| Rechazo (10.18) | Carga ≥ 95 % durante 3 s | Además, `POST` y `replace` responden 429 con `{ reason: 'overloaded' }` y la interfaz muestra el aviso de radar lleno. Las sesiones abiertas siguen igual que en el nivel 2 | Hallazgos, contadores y latido |

- **Salida:** cada nivel, y el rechazo, terminan después de 10 s seguidos por debajo de su umbral, para no saltar de un nivel a otro a cada rato.
- **Log del rechazo (10.18):** cada rechazo por saturación escribe una línea con cifras, por ejemplo `radar_overloaded_reject load_pct=97 sessions=10`. Como el resto de `log.ts`, no admite texto libre.
- **Valores:** `RADAR_DEGRADE_LEVELS = [70, 85, 95]`, `RADAR_DEGRADE_HOLD_S = 3` y `RADAR_RECOVER_S = 10`, en `radar-limits.ts` (10.8).
- **Lector lento:** cuando un stream en particular tiene presión de salida, solo a esa sesión se le dejan de enviar la muestra y las coincidencias. Sus Hallazgos se encolan, hasta 500. Si la cola se llena, se cierra la sesión y el navegador reconecta (1.9).
- **Aviso en pantalla:** con el nivel 1 o 2, el mensaje `status` lleva `degraded: 1 | 2`. La interfaz muestra el texto del nivel que corresponde (10.17): en el 1, que se pausó la muestra de semillas; en el 2, que se pausaron la muestra y la búsqueda.
### Eventos descartados por capacidad (Req 10.21 y 10.22)

- **Cola de entrada:** los Eventos esperan a ser analizados en una cola de `RADAR_INPUT_QUEUE` = 1.000. Si llega un Evento con la cola llena, se descarta sin analizarlo y se suma a `capacityDropped`. Es un contador global, distinto de `discarded`, que cuenta los de formato inválido (1.7).
- **Por qué se descarta y no se frena la lectura:** antes el diseño dejaba de leer del WebSocket (`socket.pause()`). Así la pérdida ocurría igual, pero dentro de `certstream-server-go`, sin que el Radar pudiera contarla, y la Fuente CT podía desconectar al servidor por lento. Descartar aquí deja la pérdida a la vista: en el contador, en los logs y en pantalla.
- **Log (10.21):** mientras el contador aumente, una vez por minuto (`RADAR_CAPACITY_LOG_S` = 60) se escribe `radar_capacity_dropped last_min=<n> total=<n>`. Si en un minuto no se descartó ninguno, no se escribe nada.
- **En pantalla (10.22):** el mensaje `counters` trae `capacityDroppedSinceOpen`, calculado igual que `totalSinceOpen`: el total al abrir la sesión se resta del total actual. `RadarCounters` muestra "N semillas sin analizar por saturación" con `MetaphorTerm` solo si es mayor que 0.
- **Relación con el 10.17:** los niveles de pausa siguen analizando todo lo que entra a la cola. Solo se descarta lo que no cabe en ella.

## Detección (Req 7 y 8)

### Paso 1: trabajo común por Evento (`prepare.ts`)

Se hace **una sola vez por Evento**, sin importar cuántas sesiones haya (7.6):

1. Junta CN y SAN, pasa todo a minúsculas, quita `*.` (7.9), elimina los repetidos y toma como máximo `RADAR_MAX_DOMAINS_PER_EVENT` = 1.000. Los dominios que pasan de ese número se cuentan, pero no se analizan.
2. Para cada dominio calcula:
   - **El Dominio registrado**, con `tldts` y la Public Suffix List completa, incluida la sección privada (`allowPrivateDomains: true`). Con esa sección, `paypal-login.s3.amazonaws.com` no se confunde con un dominio de Amazon.
   - **Las etiquetas y las palabras:** las etiquetas van entre puntos y las palabras se separan por guiones.
   - **La etiqueta tapada:** la etiqueta con cada palabra de la Lista de excepciones cambiada por `*` del mismo largo (`applebees-gift` → `*********-gift`). Las señales (a), (b) y (c) buscan la marca en este texto (7.11).
   - **La forma canónica de sustitución:** `0→o`, `1/i→l`, `5→s`, `rn→m` y `vv→w`, calculada sobre la etiqueta tapada.
   - **El esqueleto IDN:** cada etiqueta `xn--` se convierte con `node:url` `domainToUnicode` y después con `confusables.ts`.

**Dependencia `tldts`.** La plataforma no trae la Public Suffix List, y escribir a mano el algoritmo de sufijos, con comodines y excepciones, es fácil de hacer mal. `tldts` trae la lista incluida, no hace ninguna consulta de red (10.1) y es rápida. La lista se actualiza al subir la versión del paquete.

### Paso 2: Emisiones inesperadas y regla de prioridad (`emission.ts`)

Por cada sesión, el conjunto vigilado es Mi lista, o la Lista de ejemplo si Mi lista está vacía, siempre sin el puerto (8.1). Un dominio del Evento coincide si es igual a un dominio vigilado o termina en `.<vigilado>`. Si coincide **cualquier** dominio, el Evento es una Emisión inesperada para esa sesión y **no se calcula la sospecha** (8.7).

### Paso 3: Puntaje de sospecha (`signals.ts`, `score.ts`)

Las sesiones se agrupan por la huella de su configuración: un hash de las marcas, en orden, y sus Dominios oficiales. El orden cuenta porque decide los empates (7.8). El puntaje se calcula una vez por grupo, y cada sesión le aplica su propio umbral. Casi todos los usuarios tendrán la Lista de vigilancia inicial, así que con 10 sesiones normalmente se calcula una o dos veces por Evento. Para cada dominio y cada marca:

1. Si el Dominio registrado es un Dominio oficial de la marca, el puntaje es 0 (7.4).
2. Se evalúan las señales:

   | Señal | Se cumple cuando (Req 7.2) | Peso |
   |---|---|---|
   | a. Marca contenida | La marca es una palabra entera, o el inicio o el final de una etiqueta, o aparece en cualquier posición si tiene 6 o más caracteres. Se busca en la etiqueta tapada, así que no cuenta dentro de una palabra de la Lista de excepciones | **50** (completo) si una etiqueta o una palabra separada por guiones es exactamente la marca (`apple-id`, `paypal.seguridad-cuenta`), **o si el dominio tiene alguna palabra de engaño** (`netflixcuenta-renovar`). **40** (reducido) si la marca solo aparece dentro de una palabra más larga y el dominio no tiene ninguna palabra de engaño (`amazonpedidos-envio`, `apples`). Si un mismo dominio cumple las dos formas, vale el completo |
   | b. Sustitución | La forma canónica contiene la marca canónica y el texto original **no** contiene la marca. Se calcula sobre la etiqueta tapada | **75** |
   | c. Error tipográfico | La marca tiene 5 o más caracteres y alguna etiqueta o palabra de la etiqueta tapada está a una distancia Damerau-Levenshtein de exactamente 1. **No suma si esa misma etiqueta o palabra ya cumple (a) para la misma marca** (`apples`). **Tampoco suma junto con (b)** para la misma marca: si las dos se cumplen, cuenta solo (b), que pesa más (`paypa1`) | **60** para todas las marcas: por debajo del umbral de 70, así que un error tipográfico solo no marca un dominio |
   | d. IDN | Una etiqueta `xn--` cuyo esqueleto, o una de sus palabras, es igual a la marca o está a una distancia de 1 | **85** |
   | e. Palabras de engaño | Aparece en cualquier posición de una etiqueta, también pegada a otras palabras, alguna de las 26: `login`, `secure`, `seguro`, `verify`, `verificar`, `account`, `cuenta`, `update`, `soporte`, `support`, `wallet`, `pago`, `billing`, `gift`, `gifts`, `regalo`, `deals`, `promo`, `premio`, `prime`, `id`, `reembolso`, `refund`, `online`, `auth`, `portal` (13.2). Algunas se buscan por su raíz, para reconocer otras formas (tabla de raíces, abajo); las demás se buscan tal cual, y así también encuentran su plural (`regalos`, `cuentas`). `id` solo cuenta como etiqueta completa o palabra separada por guiones (`apple-id`, `id.apple-login`), nunca dentro de otra palabra (`applepaid`) | **+25** |
   | f. Estructura anómala | 4 o más etiquetas antes del Dominio registrado, o 3 o más guiones en una etiqueta. En una etiqueta `xn--`, los guiones se cuentan sobre el nombre traducido con `domainToUnicode`, así que el `xn--` y el guion que agrega punycode no cuentan (`detect/structure.ts`) | **+15** |

   **Raíces de las palabras de engaño** (`DECEPTION_STEMS` en `weights.ts`):

   | Palabra | Se busca | Encuentra, por ejemplo |
   |---|---|---|
   | `verify`, `verificar` | `verif` | verify, verified, verificar, verificacion |
   | `secure` | `secur` | secure, security |
   | `seguro` | `segur` | seguro, segura, seguridad |
   | `update` | `updat` | update, updated, updating |
   | `deals` | `deal` | deal, deals |
   | `gifts` | `gift` | gift, gifts |

3. El puntaje es la suma de los pesos, con un máximo de 100. Las señales (e) y (f) solo suman si se cumple alguna de las señales (a) a (d) **para esa marca** (7.1).
4. Se conserva el puntaje más alto entre todos los dominios y todas las marcas. Si hay empate, gana la marca que aparece primero en la lista (7.8).
5. Para cada sesión del grupo: si el puntaje es igual o mayor a su umbral (70 por defecto, 7.3), se genera un `Finding` con los `reasons` de las señales que se cumplieron (7.5).

**Qué produce la tabla con el umbral en 70:**

| Ejemplo | Señales | Puntaje | ¿Sospechoso? |
|---|---|---|---|
| `paypal.seguridad-cuenta.example` | a + e | 75 | Sí |
| `paypal-gifts.example` | a + e (`gifts`) | 75 | Sí |
| `apple-pie-recipes.example` | a | 50 | No |
| `paypa1.example` | b (el `1` también deja `paypa1` a una letra de `paypal`, pero el mismo cambio cuenta una sola vez) | 75 | Sí |
| `amazom.example` | c | 60 | No: un error tipográfico solo no alcanza |
| `aple.example` | c | 60 | No: un error tipográfico solo no alcanza |
| `aple-id.example` | c + e (`id`) | 85 | Sí |
| `apples.com` | a reducido; (c) no suma porque la misma palabra ya cumple (a) | 40 | No |
| `applebees-gift.com` | ninguna: `applebees` está en la Lista de excepciones | 0 | No |
| `applepaid.com` | a reducido; `id` dentro de otra palabra no cuenta | 40 | No |
| `apple-id.example` | a completo + e | 75 | Sí |
| `googly.com` | ninguna: `googly` está en la Lista de excepciones | 0 | No |
| `paypalverificacion.example` | a completo (hay palabra de engaño) + e (`verif`, pegada) | 75 | Sí |
| `netflixcuenta-renovar.test` | a completo + e (`cuenta`, pegada) | 75 | Sí |
| `amazonpedidos-envio.example` | a reducido; sin palabra de engaño | 40 | No |
| `apple-pineapple.example` | a completo por la palabra `apple`; `pineapple` no suma | 50 | No |
| `xn--pypal-4ve.example` (`раypal` con una "р" cirílica) | d | 85 | Sí |
| `login.secure.account.paypal-verify.example` | a + e (3 etiquetas antes del Dominio registrado: no llega a f, que pide 4) | 75 | Sí |
| `x.login.secure.account.paypal-verify.example` | a + e + f | 90 | Sí |
| `login.paypal.com` | — (oficial) | 0 | No |

`weights.ts` exporta la tabla como constantes.

**Pesos congelados.** Los pesos vigentes son los aprobados el **2026-12-13**:
- (a) marca contenida: 50 completo y 40 reducido, y el reducido solo cuando el dominio no tiene ninguna palabra de engaño;
- (b) sustitución: 75;
- (c) error tipográfico: 60 para todas las marcas; no suma si la misma palabra ya cumple (a), ni junto con (b) para la misma marca;
- (d) IDN: 85; (e) palabras de engaño: +25; (f) estructura anómala: +15;
- las 26 palabras de engaño, buscadas también pegadas a otras palabras y por su raíz, y la regla de `id`;
- la Lista de excepciones (sección siguiente).

Historial de cambios aprobados:

| Fecha | Cambio | Por qué |
|---|---|---|
| Diseño inicial | (c) con la opción D: 70 en marcas de 6 o más letras y 60 en marcas de 5; (a) en 50/40; 23 palabras de engaño como palabra separada; `id` restringido | Medición sobre el borrador del conjunto de ajuste (sección "Conjunto de prueba") |
| 2026-12-13 | (c) pasa a un solo peso de 60; (c) no suma junto con (b); (a) reducido solo sin palabra de engaño; palabras de engaño pegadas y por raíz, más `online`, `auth` y `portal`; Lista de excepciones | La validación v1 detectó 19 de 25 imitaciones y marcó 3 de 25 legítimos. Se corrigieron las causas, se amplió el conjunto de ajuste y se bajaron las metas (12.15) |

Ningún peso, ninguna palabra ni ninguna regla de señal se cambia sin tu aprobación explícita, aunque una prueba falle (Requirement 12.16). Si las pruebas del 12.2 o del 12.15 no alcanzan las metas, se te presentan los fallos y la decisión es tuya. Un cambio aprobado se hace solo en `weights.ts` (o en `exceptions.ts`, si es una palabra de excepción) y queda anotado en este documento con la fecha.

### Lista de excepciones (Req 7.11)

Son palabras reales que contienen una marca, o se le parecen, pero no la imitan. Viven en `src/lib/radar/detect/exceptions.ts`, en `CONTAINED_EXCEPTIONS`:

| Marca | Palabras |
|---|---|
| apple | `pineapple`, `crabapple`, `applebees`, `applejack`, `snapple`, `scrapple` |
| amazon | `amazonas`, `amazonia`, `amazonite` |
| google | `googol`, `googly` |

- **Cómo funciona:** al preparar cada dominio (Paso 1), `maskExceptions` tapa cada palabra de la lista con `*` del mismo largo, empezando por las más largas. Las señales (a), (b) y (c) buscan la marca en la etiqueta tapada, así que una marca dentro de esas palabras no suma. El resto del dominio se sigue analizando: `apple-pineapple.example` suma (a) por la palabra `apple`. Las señales (d), (e) y (f) usan el texto original.
- **Para todas las marcas:** se tapa cualquier palabra de la lista, sin mirar contra qué marca se compara. La agrupación por marca solo sirve para leerla y ampliarla.
- **Cómo ampliarla:** se agrega la palabra, en minúsculas y sin tildes, a la lista de su marca en `exceptions.ts`, con un caso en `tests/unit/radar-signals.test.ts` o `radar-score.test.ts`. No hace falta tocar otro archivo. Cada palabra nueva necesita tu aprobación, porque cambia lo que el Radar detecta (12.16).
- **Límite:** una palabra de excepción tapa también una imitación que la use a propósito (`pineapple-login.example` no se marca por `apple`). Se acepta, porque esas palabras ya no son la marca.

### Conjunto de ajuste y conjunto de validación (Req 12.14 a 12.16)

Para evitar el sobreajuste, es decir, pesos que funcionan solo con los ejemplos con que se eligieron, el conjunto fijo se guarda en dos archivos:

| Archivo | Contenido | Para qué sirve |
|---|---|---|
| `tests/fixtures/radar/dataset-tuning.json` | **Conjunto de ajuste**: 60 imitaciones (las 50 del borrador de este documento y 10 con la marca pegada a otra palabra, agregadas el 2026-12-13) y 55 legítimos generales (los 15 difíciles, los 10 inventados, los generales y 5 dominios reales a una letra de una marca, confirmados con RDAP: `appie.nl`, `appel.nl`, `goole-tc.gov.uk`, `goole-on-the-web.org.uk` y `amazin.nl`), más los Dominios oficiales y un subdominio de cada uno | Es con el que se eligieron los pesos (12.2) |
| `tests/fixtures/radar/dataset-validation-v2.json` | **Conjunto de validación v2 (vigente)**: al menos 20 imitaciones (5 o más por cada señal de la (a) a la (d), en `.example` o `.test`) y al menos 20 legítimos generales, ninguno repetido del de ajuste ni de la validación v1 | Solo comprueba. Nunca se usa para elegir pesos (12.14) |
| `tests/fixtures/radar/dataset-validation.json` | **Conjunto de validación v1 (contaminado)**: 25 imitaciones y 25 legítimos, con su huella en `dataset-validation.sha256` | Solo queda como registro. Ya no se prueba |

- **Por qué hay una v2 (12.14):** la v1 se usó en la tarea 12 con las reglas anteriores (19 de 25 imitaciones y 3 de 25 legítimos). Las reglas del 2026-12-13 se eligieron mirando sus fallos (por ejemplo, la Lista de excepciones), así que la v1 ya no mide pesos que no conocen sus dominios. Se conserva sin cambios, con su huella, y `radar-validation.test.ts` ya no la lee. `npm run radar:validation-check` rechaza en la v2 cualquier dominio que esté en el conjunto de ajuste o en la v1.
- **Quién lo escribe:** **el agente no lo escribe.** En su tarea, el agente prepara solo:
  - el archivo `dataset-validation-v2.json` con el formato y sin dominios;
  - `tests/fixtures/radar/VALIDACION.md` con las instrucciones: 25 imitaciones (al menos 5 por cada señal de la (a) a la (d), con la marca imitada, solo en `.example` o `.test`, mezcla de "puras" y combinadas), 25 legítimos generales (con algunos plurales y nombres parecidos a una marca) y ningún dominio repetido del conjunto de ajuste ni de la validación v1. También explica cómo comprobar que no hay repetidos con `npm run radar:validation-check`.

  Después se **detiene**. Tú completas el archivo, o lo generas con otra herramienta que no conozca los pesos. Mientras el archivo esté vacío, `radar-validation.test.ts` se marca como **pendiente** (`skip`) con el mensaje "Falta completar el conjunto de validación", y no falla.
- **Formato:** `{ "version": 1, "imitations": [{ "domain", "brand", "signal": "a" | "b" | "c" | "d" }], "legitimate": [{ "domain", "note"? }] }`. `npm run radar:validation-check` revisa el formato, las cantidades, los repetidos con el ajuste y con la v1, y las terminaciones `.example` o `.test`, **sin calcular ningún puntaje**, para no mostrar resultados que tienten a ajustar.
- **Candado:** el archivo guarda su huella SHA-256 en `dataset-validation-v2.sha256`, y la prueba falla si el contenido no coincide. Así, el conjunto no puede editarse para que la prueba pase sin que se note (12.16).
- **Cómo se actualiza la huella ante un cambio legítimo** (por ejemplo, un dominio legítimo que dejó de existir o una imitación mal clasificada):
  1. Solo con tu aprobación explícita, dada en la conversación o en la revisión del cambio.
  2. Se edita `dataset-validation-v2.json` y se regenera la huella con `npm run radar:validation-hash -- --reason "<motivo>"`. Ese comando se niega a correr sin `--reason`.
  3. El cambio del archivo y de su huella va en **un commit propio**, sin código ni pesos. Su mensaje empieza con `test(radar): actualizar conjunto de validación` y explica el motivo, qué dominios cambiaron y quién lo aprobó.
  4. Nunca se cambia el conjunto de validación en el mismo commit que `weights.ts`.
- **Metas (12.15), por separado en cada conjunto:**
  - imitaciones detectadas con la marca correcta: al menos el 85 %, redondeando hacia arriba (51 de 60; 17 de 20; 22 de 25);
  - legítimos marcados: como máximo el 5 %, redondeando hacia abajo (2 de 55; 1 de 20; 1 de 25);
  - Dominios oficiales marcados: 0.
- **Si falla la validación (12.16):** la prueba imprime una tabla con cada dominio que falló, su puntaje, sus señales y la marca que se esperaba, y falla. No se cambia ningún peso ni el conjunto de validación sin tu aprobación (sección "Pesos congelados").

**Ojo con el tamaño de la validación:** con el 5 %, 20 o 25 legítimos admiten 1 falso positivo, y hacen falta 40 para admitir 2. Con 25 imitaciones hay que detectar 22. El diseño usa **25 imitaciones y 25 legítimos** en la validación, que sigue cumpliendo el mínimo de 20. (Con la meta anterior del 4 %, 20 legítimos no admitían ninguno.)

**Resultado conocido de la validación v2 (2026-12-13, Req 12.17).** La v2 la generó la dueña del proyecto con Claude Code, sin acceso a los pesos, y su huella se guardó con el motivo "Validación v2, generada con Claude Code sin acceso a los pesos". Con el umbral en 70:

| Medida | Resultado | Meta (12.15) | Línea base (12.17) |
|---|---|---|---|
| Imitaciones detectadas con la marca correcta | **17 de 25** (68 %) | al menos 22 | al menos 17 |
| Legítimos marcados | **0 de 25** | como máximo 1 | 0 |

No cumple la meta de detección. Se acepta como resultado conocido: **la detección es conservadora**, porque prioriza no dar falsas alarmas sobre detectarlo todo. Ningún legítimo de la v2 se marcó. Las 8 imitaciones que no se detectan:

| Dominio | Señal esperada | Puntaje | Causa |
|---|---|---|---|
| `amazn-devoluciones.test` | c | 60 | Error tipográfico sin otra pista: `devoluciones` no es palabra de engaño |
| `micorsoft.example` | c | 60 | Error tipográfico puro |
| `instagam.test` | c | 60 | Error tipográfico puro |
| `whatsaap-mensajes-pendientes.example` | c | 60 | Error tipográfico sin otra pista: `mensajes` y `pendientes` no son palabras de engaño |
| `faceboook-recuperar.test` | c | 60 | Error tipográfico sin otra pista: `recuperar` no es palabra de engaño |
| `paypal-resolucion-disputas.example` | a | 50 | Marca contenida sin palabra de engaño: `resolucion` y `disputas` no lo son |
| `whatsappgold-descarga.example` | a | 40 | Marca pegada a otra palabra y sin palabra de engaño (peso reducido) |
| `paypall.example` | c | 40 | La palabra contiene la marca, así que vale (a) reducido y el error tipográfico no suma |

Todas son las limitaciones ya conocidas ("Riesgos", puntos 8 y 10): un error tipográfico solo vale 60, y la marca contenida sin palabra de engaño vale 50 o 40. `radar-validation.test.ts` imprime siempre el resultado contra las metas del 12.15, pero falla solo si empeora respecto a la línea base (menos de 17 detectadas o algún legítimo marcado). La mejora prevista es ampliar las palabras de engaño (por ejemplo `devoluciones`, `mensajes` y `recuperar`) y medirla con una validación v3 nueva, porque la v2 ya mostró estos dominios (README, "Roadmap").

### Conjunto de prueba: legítimos difíciles (Req 12.2)

El conjunto congelado `tests/fixtures/radar/dataset-tuning.json` incluye, entre sus 55 dominios legítimos generales, estos 15 plurales y nombres parecidos a una marca, los 10 legítimos inventados del Requirement 12.2 y 5 dominios reales a una letra de una marca. Antes de congelarlo, cada dominio real se confirma con RDAP: tiene que existir y no pertenecer a una imitación conocida. Si no se confirma, se reemplaza por otro del mismo tipo.

**Resultado vigente (reglas del 2026-12-13), con el umbral en 70:**

| Medida | Resultado | Meta (12.15) |
|---|---|---|
| Imitaciones detectadas con la marca correcta | **52 de 60** | al menos 51 |
| Legítimos generales marcados | **2 de 55**: `appie.nl` (75, sustitución `i`→`l`) y `goole-on-the-web.org.uk` (75, error tipográfico + estructura) | como máximo 2 |
| Dominios oficiales y subdominios marcados | **0 de 56** | 0 |

Las 8 imitaciones que no se detectan:
- 4 errores tipográficos puros, que valen 60: `amazom.example`, `gooogle.example`, `netflx.example` e `instagarm.example`;
- 4 con la marca pegada a otra palabra y sin palabra de engaño, que valen 40: `googledocs-compartir.test`, `amazonpedidos-envio.example`, `whatsappgratis-oferta.example` y `microsoftteams-invitacion.test`.

Ver "Riesgos", puntos 10 a 12. Lo que sigue en esta sección es el **historial** de cómo se eligieron los pesos anteriores, con el borrador de 50 imitaciones.

**Peso elegido en el diseño inicial: opción D** (reemplazada el 2026-12-13 por un solo peso de 60). (c) no suma si la misma palabra ya cumple (a), y pesa 70 para marcas de 6 o más caracteres y 60 para marcas de 5. Lo confirmaste porque detectaba al menos 45 de 50 imitaciones, la meta de entonces.

**Cómo se calculó.** Con un prototipo que aplica las reglas del Requirement 7.2, la Lista de vigilancia inicial y el umbral 70, sobre un **borrador** de las 50 imitaciones del 12.2:
- 13 de la señal (a), 12 de la (b), 13 de la (c) y 12 de la (d);
- en cada señal, más o menos un tercio "puras" (solo esa señal, como `paypai.example`) y el resto combinadas con una palabra de engaño o una estructura anómala (como `paypai-login.example`);
- todas con nombres inventados en `.example` o `.test` (2.3).

El conjunto definitivo se congela en su tarea. Si cambia la mezcla, cambian los números, y la prueba `radar-dataset.test.ts` los vuelve a imprimir.

| Opción | Imitaciones detectadas (de 50) | Falsos positivos (de los 15 difíciles) | Dominios oficiales marcados |
|---|---|---|---|
| Actual (c = 70, sin regla) | 48 | 9 | 0 |
| B | 48 | 4 (`apply`, `ample`, `googly`, `amazin`) | 0 |
| C | 43 | 0 | 0 |
| **D (elegida)** | **47** | **2 (`googly.com` y `amazin.com`)** | **0** |
| D con las 10 palabras de engaño nuevas | 50 | 2 (los mismos) | 0 |
| **D + palabras nuevas + (a) reducido a 40 + `id` restringido** (vigente hasta el 2026-12-13) | **48** | **2 (los mismos)** | **0** |

Las imitaciones que D no detecta:
- `paypal-gifts.example` y `amazonprime-deals.test`: solo cumplen (a), que vale 50. No las detecta ninguna opción.
- `aple-id.test`: error tipográfico puro de `apple`, que con 5 letras vale 60.

C pierde además `amazom`, `gooogle`, `netflx` e `instagarm`, por eso baja a 43.

**Palabras de engaño nuevas** (`gift`, `gifts`, `regalo`, `deals`, `promo`, `premio`, `prime`, `id`, `reembolso`, `refund`). Con la opción D, las 3 imitaciones que faltaban pasan a detectarse:
- `paypal-gifts.example` (a + e = 75);
- `amazonprime-deals.test` (a + e = 75);
- `aple-id.test` (c + e = 85).

Los falsos positivos de los 15 difíciles siguen en 2, porque ninguno contiene esas palabras. No hizo falta quitar ninguna.

**Peso reducido de la marca contenida y `id` restringido (historial).** Con las palabras nuevas, 4 de los 10 legítimos inventados se marcaban: `applebees-gift.com`, `applebees-gifts.com`, `amazonas-regalo.com` y `amazonia-reembolso.org`. En todos, la marca está dentro de una palabra más larga (a = 50) y se suma una palabra de engaño (e = 25), lo que da 75. Con el peso reducido, (a) pesa menos en ese caso. Medí varios valores, con la opción D, las 23 palabras de engaño y `id` restringido:

| Peso reducido de (a) | Imitaciones detectadas (de 50) | Falsos positivos de los 15 difíciles | Falsos positivos de los 10 inventados |
|---|---|---|---|
| 50 (sin reducir) | 50 | 2 | 4 |
| 45 | 50 | 2 | 4 (45 + 25 = 70, justo en el umbral) |
| **40 (elegido)** | **48** | **2 (`googly.com`, `amazin.com`)** | **0** |
| 35 | 48 | 2 | 0 |
| 30 | 48 | 2 | 0 |

Se eligió **40** porque es el valor más alto que deja en 0 los falsos positivos de los inventados. Con menos de 40 no se gana nada y se pierde margen. La detección queda en 48, por encima de 47, así que se aplica.

Con 40 se pierden 2 imitaciones, porque la marca está dentro de una palabra más larga y tienen una sola palabra de engaño (40 + 25 = 65):
- `appleid-wallet.example`;
- `amazonprime-deals.test`.

Si tuvieran una estructura anómala, otra señal o la marca como palabra separada (`apple-id-wallet`), se detectarían.

**`id` restringido:** en el borrador no cambia ningún resultado. `applepaid.com` da 40 (sin la regla, y con (a) en 50, daba 75 y era falso positivo).

**Los 15 legítimos difíciles, con las reglas vigentes:**

| Dominio | Señales | Puntaje | Resultado |
|---|---|---|---|
| `apples.com`, `applet.com`, `dapple.com`, `amazons.com`, `googles.com` | a reducido; (c) no suma | 40 | Correcto |
| `apply.com`, `ample.com` | c | 60 | Correcto |
| `googly.com` | ninguna: está en la Lista de excepciones (antes, c = 70 y falso positivo) | 0 | Correcto |
| `amazin.com` | c (antes valía 70 y era falso positivo) | 60 | Correcto |
| `grapple.com` | a reducido | 40 | Correcto |
| `snapple.com`, `pineapple.com`, `applebees.com` | ninguna: están en la Lista de excepciones | 0 | Correcto |
| `amazonia.org`, `amazonas.gov.br` | ninguna: están en la Lista de excepciones | 0 | Correcto |

**Los 10 legítimos inventados, con las reglas vigentes:** forman parte del conjunto definitivo (Requirement 12.2), dentro de los 50 legítimos generales. Como son inventados, no pasan por la confirmación con RDAP: se marcan como `"invented": true` en el archivo. El Radar nunca los visita (10.1).

| Dominio | Señales | Puntaje | Resultado |
|---|---|---|---|
| `applebees-gift.com`, `applebees-gifts.com` | ninguna: `applebees` está en la Lista de excepciones (antes, a reducido + e = 65) | 0 | Correcto |
| `amazonas-regalo.com`, `amazonia-reembolso.org` | ninguna: están en la Lista de excepciones (antes, 65) | 0 | Correcto |
| `pineapple-deals.com`, `snapple-promo.com`, `grapple-id.com`, `pineapple-premio.com`, `dapple-refund.com`, `snapple-prime.com` | ninguna (ver nota) | 0 | Correcto |

Nota: en estos 6, la marca de 5 letras `apple` está al final de una *palabra* (`pineapple`) pero no al final de la *etiqueta* (`pineapple-deals`). La regla 7.2a solo mira el inicio y el final de la etiqueta, así que (a) no se cumple. Ver "Riesgos", punto 8.

**Margen:** los 2 falsos positivos vigentes (`appie.nl` y `goole-on-the-web.org.uk`) llegan al máximo del 12.15 (2 de 55), y la detección (52) queda 1 por encima de la meta (51). Si un legítimo más se marca, o se pierde una imitación más, la prueba falla. En ese caso se te avisa con los nombres y la decisión vuelve a ti. No se cambia el peso por cuenta propia.

**Motivos:** cada `Reason` es un código con datos (`{ code: 'substitution', from: '1', to: 'l' }`, `{ code: 'deception', word: 'login' }`). La interfaz los convierte en frases del idioma elegido (7.5, 13.1), igual que el MVP traduce los errores por código.

**Rendimiento (7.6):** las comparaciones son búsquedas de texto y una distancia de edición con salida temprana: se corta apenas la distancia pasa de 1, así que el costo crece en forma lineal con el largo. No se usan expresiones regulares construidas con datos del usuario.

### Confundibles (7.2d)

`confusables.ts` tiene una tabla fija de unos 60 caracteres que se confunden con letras latinas. Por ejemplo:
- cirílico: а→a, е→e, о→o, р→p, с→c, у→y, х→x, і→i, ј→j, ѕ→s, ԁ→d, ӏ→l;
- griego: ο→o, α→a, ν→v, ρ→p, ι→i, κ→k.

No es la tabla completa de Unicode (TR39). Cubre los casos comunes, y se documenta como una limitación conocida.

## Muestra, búsqueda y contadores

- **Muestra (4.2):** cada sesión tiene un cupo de 10 Eventos normales por segundo, que se repone cada segundo. Los Eventos que no son Hallazgos ocupan el cupo en el orden en que llegan, y los que no caben no se envían. Los Hallazgos nunca ocupan cupo.
- **Búsqueda (5):**
  - **Validación:** `PUT /search` valida que tenga de 3 a 100 caracteres (10.10). Guarda `q.toLowerCase()` y compara con `domain.includes(q)` sobre los dominios ya normalizados. Nunca se construye un `RegExp` (5.7).
  - **Envío:** las coincidencias tienen su propio cupo de 20 por segundo (5.9). Un contador circular de 60 casilleros, uno por segundo, da el total del último minuto.
  - **Cambio de búsqueda:** al cambiarla o borrarla, se reemplaza la búsqueda anterior, se vacía el contador y se dejan de enviar sus coincidencias (5.10).
  - **En el navegador:** los textos de menos de 3 caracteres no se envían (5.8), y antes de enviar se esperan 300 ms sin escribir. El texto se envía sin espacios al borde; con menos de 3 caracteres se borra la búsqueda del servidor (`{ q: null }`) y se muestra "Escribe al menos 3 caracteres para buscar".
  - **Qué muestra el flujo con una búsqueda activa (5.1):** solo las coincidencias. Por eso, mientras hay búsqueda, el servidor deja de enviar la muestra de Eventos normales a esa sesión (se ahorra el cupo de 10 por segundo, que el navegador escondería igual), y sigue enviando todos los Hallazgos, que se cuentan y se guardan como siempre. Un Hallazgo que también coincide llega como `finding` y como `match`; el navegador marca esa fila como coincidencia en lugar de repetirla (`pushMatch`). Cada fila recuerda el texto con que coincidió, así que al cambiar la búsqueda las coincidencias viejas no se mezclan con las nuevas. Al borrarla, vuelve la muestra.
  - **Contador (5.9):** `counters.matchesLastMinute` trae el total del último minuto de la sesión, y `RadarCounters` lo muestra con la aclaración "El flujo muestra como máximo 20 por segundo, así que puede ser solo una muestra de ellas." Sin búsqueda vale `null` y no se muestra.
  - **Al reconectar (1.9):** la búsqueda activa viaja en el `POST` de la sesión nueva (`search`), y el servidor la aplica.
- **Contadores (4.6, 11.6):** `RadarHub` guarda un contador circular global de 60 segundos y un total desde que arrancó el proceso. Cada sesión recuerda el total que había al abrirse y envía la diferencia.

## Interfaz web

### Estado y almacenamiento

`RadarProvider` solo se monta en `/radar`. Así, la Conexión del Radar existe solo mientras la vista está abierta (1.3, 8.2). Lo que tiene que sobrevivir entre vistas o al cerrar la app va en `radar-store.ts`, con el mismo `createLocalStore` del MVP:

| Clave | Contenido | Requisitos |
|---|---|---|
| `cgm.radar.watchlist` | `{ brand, officials[] }[]`. Si no existe, se usa la Lista de vigilancia inicial | 6.1, 6.6, 6.9 |
| `cgm.radar.threshold` | 50–95, de 5 en 5. Si el valor no es válido, se usa 70 | 7.3 |
| `cgm.radar.onlyFindings` | `boolean` | 5.6 |
| `cgm.radar.introDismissed` | `boolean` | 3.4 |
| `cgm.radar.emissions` | Las últimas 50 Emisiones inesperadas, cada una con `reviewed` y `expected` | 8.4–8.6 |
| `cgm.radar.mode` | `'live'` o `'demo'`: el último modo elegido. Si el valor no es válido, se trata como "sin guardar" | 2.9 |

Mi lista se sigue leyendo de `cgm.domains`, la clave del MVP. Si cambia en otra pestaña, el evento `storage` hace que el Radar reenvíe la lista con un `PUT` (10.9). El navegador envía solo los dominios válidos, sin repetir y como máximo 50 (`radarMyDomains`), para que una lista guardada dañada no impida abrir el Radar; el servidor la vuelve a validar (10.10).

**Indicador del menú (8.6):** `Sidebar` lee `cgm.radar.emissions` con `useSyncExternalStore` y muestra, en la opción "Radar", cuántos brotes quedan sin revisar. El número es decorativo (`aria-hidden`) y el nombre accesible del enlace lo dice: "Radar, 2 brotes sin revisar". Con el menú colapsado, el número va sobre el ícono y el tooltip dice lo mismo.

En memoria se guardan:
- el flujo, con como máximo 200 filas (4.3);
- los Hallazgos para exportar, como máximo los últimos 500 (14.1);
- la búsqueda, que no se guarda en ningún otro lado (5.6).

### Componentes

| Componente | Comportamiento | Requisitos |
|---|---|---|
| `RadarView` | Orden de arriba hacia abajo: franja, avisos, explicación de la primera visita, estado, contadores, filtros y flujo. Título "Radar del jardín" (lo pone `TopBar`). Usa todo el ancho, con el mismo contenedor que las vistas del MVP | 3.1, 3.2, 13.5, 15.1 |
| `SeedStrip` | SVG decorativo con `aria-hidden`. **Cada semilla representa un grupo de Eventos** (15.4): el tamaño del grupo es el menor de 1, 5, 25 o 100 que deja como máximo 12 semillas, y siempre hay al menos 4 cruzando, así que la franja se mueve a cualquier ritmo. El ritmo se ve en la velocidad: cruzan en 14 s a 1 Evento por segundo y en 6 s a 500 (`duración = máx(6, 14 − log2(ritmo + 1))`). Las semillas de malezas van en ámbar y las de brotes en celeste. Queda quieto con `prefers-reduced-motion` | 15.4–15.6 |
| `RadarNotices` | Aviso de uso responsable, que siempre se ve y usa el término técnico. Aviso del Modo demo, con una línea sobre cómo configurar `CT_SOURCE_URL`. Ofrecimiento de cambiar a demo o a en vivo (`SourceOffer`). Aviso de radar lleno, con "Reintentar" y el enlace a la Guía, sin Modo demo. Aviso de vuelta tras una pestaña oculta, durante 5 s | 2.4, 2.6, 2.7, 10.4, 10.11, 10.12, 10.18, 10.20, 15.9 |
| `ConnectionStatus` | "En vivo", "Reconectando" o "Invernadero (modo demo)", con la hora del último Evento real. Si hay Fuente CT, incluye el selector de modo, que guarda la elección en `cgm.radar.mode`. Aviso de saturación (10.17) y de "radar lleno" (10.13) | 1.5, 2.8, 2.9, 10.13, 10.17 |
| `RadarCounters` | Contadores con los nombres de la metáfora; contador de coincidencias de la búsqueda; aviso de lista vacía con "Restaurar lista inicial"; "N semillas sin analizar por saturación", solo si es mayor que 0. Por debajo de 640 px de ancho, los cuatro contadores van en una cuadrícula de 2 × 2 (`grid-cols-2`); desde 1280 px, en una fila de 4 | 4.6, 5.9, 6.11, 10.22, 13.7 |
| `RadarFilters` | Búsqueda (300 ms, mínimo 3 caracteres; tarea 15), "Solo hallazgos" (una casilla) y emisor (casillas dentro de un `<details>`, con los emisores que llegaron al flujo). Los dos se aplican en el navegador sobre lo recibido, también sobre la foto fija de la pausa, y no cambian los contadores. Con algún filtro activo muestra "N filtros activos" y "Limpiar filtros". Si nada coincide, el flujo dice "Ningún certificado del flujo coincide con los filtros." | 5 |
| `EventFeed` / `EventRow` | Filas nuevas arriba, como máximo 200. "Pausar"/"Reanudar"; pausa mientras el cursor está encima; teclado (↑/↓ y Enter abre el detalle). Las filas de Hallazgo llevan color, borde, ícono y etiqueta (ver "Colores"). Los dominios sospechosos se muestran neutralizados y como texto, sin enlace. **Punycode (4.12):** en una maleza con etiquetas `xn--`, la fila muestra el nombre traducido con `domainToUnicode` (lo hace el servidor y lo manda como `displayDomain` en el Hallazgo, porque el navegador no trae esa función) y neutralizado, con la etiqueta "Usa letras de otro alfabeto"; la forma `xn--` no aparece en el flujo. Sin animación de desplazamiento con `prefers-reduced-motion` | 4.1–4.12, 10.2, 11.3 |
| `EventDetail` | Un `<dialog>` modal: se abre con un clic en la fila o con Enter, el foco queda dentro, Escape lo cierra y al cerrar el foco vuelve a la fila. Solo el foco del teclado pausa el flujo (`:focus-visible`), así que al cerrar un detalle abierto con el ratón el flujo sigue. En un brote, explica por qué podría ser normal o preocupante y qué revisar (8.3), y abrirlo lo marca como revisado (8.6). El Hallazgo sale de la fila; del servidor solo se piden los dominios, las fechas y el log. Pausa el flujo y pide el Evento completo. Muestra el puntaje y los motivos, un enlace a `https://crt.sh/?q=<dominio>`, con el dominio sin `*.` y codificado con `encodeURIComponent` (`target="_blank" rel="noopener noreferrer"`). Es un enlace a crt.sh, nunca al dominio y "Copiar" (copia el dominio neutralizado). En una maleza con punycode muestra las dos formas neutralizadas: la traducida y la `xn--` (4.12); el enlace a crt.sh usa la forma `xn--`, y "Copiar" copia la `xn--` neutralizada, porque es la que sirve para buscarla. Si el flujo no estaba pausado antes, se reanuda al cerrar | 4.12, 9.1–9.5 |
| `ProtectedFlowersPanel` | Agregar, editar y quitar marcas (validación compartida), con sus Dominios oficiales. Sugiere marcar como oficiales los dominios de Mi lista que contienen la marca, y solo los marca si el usuario confirma. Control del umbral | 6.2–6.11, 7.3 |
| `EmissionToast` | Una sola notificación, abajo a la derecha del contenido, sin tapar el menú, con el dominio, el emisor y la hora. Si llega otra mientras se ve, se reemplaza por "N brotes nuevos en tu terreno". Se queda hasta que el usuario la cierra. No es una región viva: el lector de pantalla recibe los brotes por `FindingsAnnouncer` | 8.2 |
| `SproutHistory` | Debajo del flujo: los brotes guardados en `cgm.radar.emissions` (los últimos 50, también de visitas anteriores), del más nuevo al más viejo, con fecha, dominio, dominio vigilado y emisor. Los que no son "Esperada" se resaltan en celeste con borde punteado. Cada uno tiene el botón "Esperada", y arriba está "Marcar todas como revisadas" mientras quede alguno sin revisar. Abrir el detalle también lo marca como revisado (tarea 16) | 8.4–8.6 |
| `FindingsAnnouncer` | Región `aria-live="polite"` que anuncia como máximo un Hallazgo cada 10 s. El flujo no se anuncia | 11.4 |
| `NeutralizedName` | Usa `DomainName` con `neutralized`: corta después de `[.]` y nunca dentro | 13.4 |
| `MetaphorTerm` | Muestra un término de la metáfora ("maleza imitadora", "brote en tu terreno", "semillas", "flores protegidas", "invernadero") con un tooltip con su significado técnico, que aparece con el cursor y con el foco del teclado. Es enfocable y el tooltip se asocia con `aria-describedby`. Se usa en **cada** aparición de un término: etiquetas de las filas, contadores, estado, panel y notificación | 15.3 |

**Datos no confiables (10.3):** todos los datos de un Evento se muestran como texto de React. El Radar nunca usa `dangerouslySetInnerHTML`.

**Colores (4.7, 4.8 y 13.3):** cambiados el 2026-12-13 tras la revisión de UI/UX. Antes las malezas iban en `fuchsia`; con daltonismo rojo-verde se confundían con el celeste de los brotes.

| Tipo | Modo claro | Modo oscuro | Borde | Ícono |
|---|---|---|---|---|
| Maleza imitadora | fondo `amber-50`, borde `amber-600`, etiqueta `amber-800` | fondo `amber-950/50`, borde `amber-400`, etiqueta `amber-200` | **continuo**, 4 px a la izquierda | `AlertTriangle` |
| Brote en tu terreno | fondo `sky-50`, borde `sky-600`, etiqueta `sky-800` | fondo `sky-950/50`, borde `sky-400`, etiqueta `sky-200` | **punteado**, 4 px a la izquierda | `Sprout` |

Diferencia de color CIEDE2000 entre los dos tipos, medida con la paleta de Tailwind del proyecto y la simulación de daltonismo de Machado (2009), con los fondos del modo oscuro mezclados sobre `stone-900`. Por debajo de 2 no se nota; por encima de 10 se distingue con claridad:

| Parte | Modo | Normal | Protanopía | Deuteranopía | Tritanopía |
|---|---|---|---|---|---|
| Fondo | claro | 10,9 | 10,7 | 11,6 | 9,5 |
| Borde | claro | 51,1 | 53,4 | 59,1 | 68,4 |
| Etiqueta | claro | 44,4 | 43,6 | 48,4 | 48,7 |
| Fondo | oscuro | 24,0 | 17,8 | 21,3 | 34,0 |
| Borde | oscuro | 58,8 | 54,1 | 59,8 | 50,2 |
| Etiqueta | oscuro | 38,8 | 37,3 | 39,7 | 35,0 |

Todas superan el mínimo del 13.3 (8 en los fondos y 30 en bordes y etiquetas), así que no hizo falta la alternativa fucsia contra ámbar (que en tritanopía bajaba a 2,7 en el fondo claro). Contraste WCAG: etiqueta ámbar 6,88:1 en claro y 13,21:1 en oscuro, celeste 7,05:1 y 12,00:1; bordes entre 3,08:1 (ámbar claro, justo sobre el mínimo de 3:1) y 9,59:1. Las pruebas end-to-end vuelven a medir el contraste en el navegador (texto 4,5:1 e íconos 3:1), y `radar-colors.test.ts` recalcula esta tabla con los valores de `tailwindcss/theme.css`.

**Ámbar en otras partes de la app:** el aviso de uso responsable usa fondo `amber-50`, y la planta Marchita del jardín es ámbar. El aviso pasa a `stone` con borde `amber-600`, para que una fila de maleza no se confunda con un aviso. La Marchita está en otra vista y no se mezcla con el flujo.

**Idioma (13.1, 15.1, 15.2):** todos los textos del Radar están en el bloque `radar` de `es.ts` y `en.ts`. Cambiar el idioma no toca la sesión.

### Exportar (Req 14)

`radar-csv.ts` reutiliza `csvCell` y el BOM UTF-8 del MVP (16.4, 16.7):
- **Contenido:** los últimos 500 Hallazgos en memoria, más `cgm.radar.emissions`, sin repetidos (por `event.id`).
- **Columnas:** tipo, con el término técnico (15.9), dominio, marca, puntaje, motivos, emisor y hora (ISO UTC). Los encabezados y los motivos van en el idioma elegido.
- **Dominios:** los sospechosos van neutralizados y las emisiones con el dominio original (14.3).

## Seguridad y privacidad (Req 10)

- **Nada sale hacia los dominios del Evento (10.1):** `lib/radar` no importa `node:dns`, `node:net` ni `node:tls`, y no hace `fetch` hacia ellos. Una prueba revisa esas importaciones.
- **Validación (10.10):** el servidor usa los mismos validadores que la interfaz (`radar-shared/watchlist.ts` y `parseTarget` del MVP), además de los límites de `radar-limits.ts`. Las listas o búsquedas inválidas reciben 400.
- **Privacidad (10.9):**
  - las listas, la búsqueda y el secreto de la cookie viven solo en el objeto `Session`;
  - `log.ts` solo acepta números y nombres de eventos fijos, como `sessions=3` o `events_per_s=210`. Su tipo no admite texto libre, así que no hay manera de escribir una marca, un dominio o una búsqueda;
  - no hay ninguna escritura en disco;
  - al cerrar la sesión, se elimina su entrada del `Map` de `RadarHub`.
- **Memoria (10.6):** el servidor guarda una lista circular con los últimos 1.000 `RadarEvent`, y cada sesión como máximo 500 Hallazgos.
- **Abuso:** el cuerpo de cada petición tiene un máximo de 384 KB. Además hay un máximo de sesiones (10.11), un máximo de grupos y un cupo de creación de sesiones por IP (sección "Capacidad y protección del servidor"). Los endpoints del MVP (`/api/check`) siguen sin límite por IP, como dice su spec.

### Límites (`src/lib/config/radar-limits.ts`, Req 10.8)

Es la lista completa, por tema, igual que en el archivo:
- **Flores protegidas y detección (6 y 7):** `RADAR_MAX_BRANDS = 50`, `RADAR_BRAND_MIN_LENGTH = 3`, `RADAR_BRAND_MAX_LENGTH = 30`, `RADAR_MAX_OFFICIALS_PER_BRAND = 20`, `RADAR_THRESHOLD_DEFAULT = 70`, `RADAR_THRESHOLD_MIN = 50`, `RADAR_THRESHOLD_MAX = 95`, `RADAR_THRESHOLD_STEP = 5`, `RADAR_MAX_DOMAINS_PER_EVENT = 1000`.
- **Flujo, muestra y contadores (4 y 11):** `RADAR_FEED_ROWS = 200`, `RADAR_SAMPLE_PER_S = 10`, `RADAR_COUNTER_WINDOW_S = 60`, `RADAR_ANNOUNCE_EVERY_MS = 10000`, `RADAR_BATCH_MS = 100` (la pantalla aplica los mensajes como máximo cada 100 ms, tarea 23).
- **Búsqueda (5):** `RADAR_SEARCH_MIN = 3`, `RADAR_SEARCH_MAX = 100`, `RADAR_SEARCH_DEBOUNCE_MS = 300`, `RADAR_MATCHES_PER_S = 20`.
- **Memoria (8.4, 9.7, 10.6 y 14.1):** `RADAR_SERVER_EVENTS = 1000`, `RADAR_FINDINGS_PER_SESSION = 500`, `RADAR_FINDING_DOMAINS_KEPT = 100`, `RADAR_FINDINGS_IN_BROWSER = 500`, `RADAR_SAVED_EMISSIONS = 50`.
- **Conexión con la Fuente CT (1 y 2):** `RADAR_RETRY_DELAYS_S = [1, 2, 4, 8, 16, 30]`, `RADAR_SOURCE_SILENCE_MS = 60000`, `RADAR_SOURCE_UNAVAILABLE_MS = 30000`, `RADAR_SOURCE_IDLE_CLOSE_MS = 30000`, `RADAR_DEMO_BATCH_MS = 50`. Además, tres valores de protección del cliente WebSocket, que no salen de un criterio sino de la sección "Fuente en vivo": `RADAR_SOURCE_PING_MS = 30000` (ping a `certstream-server-go`), `RADAR_SOURCE_HANDSHAKE_MS = 15000` (si el saludo no termina en 15 s, cuenta como intento fallido) y `RADAR_SOURCE_MAX_MESSAGE_BYTES = 2097152` (2 MiB; un certificado con 1.000 dominios ocupa unos 100 KB).
- **Sesiones, transporte y cookie (10):** `RADAR_HEARTBEAT_MS = 15000`, `RADAR_CLIENT_PING_MS = 20000`, `RADAR_SESSION_TTL_MS = 60000`, `RADAR_STREAM_ATTACH_MS = 10000`, `RADAR_SWEEP_MS = 10000`, `RADAR_COOKIE_MAX_AGE_S = 120`, `RADAR_BODY_MAX_BYTES = 393216`, `RADAR_RATE_WINDOW_MS = 60000`.
- **Pestañas ocultas (10.19 y 10.20):** `RADAR_HIDDEN_CLOSE_MS = 300000`, `RADAR_RETURN_NOTICE_MS = 5000`.
- **Modo degradado y descartes (7.6, 10.17, 10.18 y 10.21):** `RADAR_DEGRADE_LEVELS = [70, 85, 95]` (en %), `RADAR_DEGRADE_HOLD_S = 3`, `RADAR_RECOVER_S = 10`, `RADAR_INPUT_QUEUE = 1000`, `RADAR_CAPACITY_LOG_S = 60`, `RADAR_DRAIN_BUDGET_MS = 20` (el servidor cede el turno tras 20 ms de análisis seguido) y `RADAR_ANALYSIS_SLICE_MS = 10` (un Evento grande se analiza por partes de 10 ms).
- **Configurables con una variable de entorno (`RADAR_ENV_DEFAULTS`):** `RADAR_MAX_SESSIONS = 10`, `RADAR_MAX_GROUPS = 10`, `RADAR_SESSIONS_PER_IP_PER_MIN = 6`, `RADAR_DEMO_RATE = 20`. `RADAR_TRUST_PROXY` no es un número: se lee con `readRadarTrustProxy` y solo `true` lo activa.

Todos son constantes del archivo. Solo estos se pueden cambiar con una variable de entorno del mismo nombre, para ajustarlos al publicar sin tocar el código: `RADAR_MAX_SESSIONS` (es el "máximo configurado" del 10.11), `RADAR_MAX_GROUPS`, `RADAR_SESSIONS_PER_IP_PER_MIN` y `RADAR_DEMO_RATE`. Si la variable no es un número entero positivo, se usa el valor por defecto. Ninguna es obligatoria (`tech.md` regla 1).

## Dominios oficiales de la Lista de vigilancia inicial (Req 7.4)

Solo se listan los Dominios registrados que contienen la marca o se le parecen, porque son los únicos que podrían disparar una señal.

**Verificación (tarea 9, hecha el 2026-12-13):** cada dominio se confirmó con dos fuentes, consultadas desde la máquina de desarrollo, nunca desde el Radar (10.1):

1. **RDAP** (`https://rdap.org/domain/<dominio>`, y el RDAP del registrador cuando el registro es "delgado", como en `.com` y `.net`). Coincide si:
   - el titular es la empresa (por ejemplo "Microsoft Corporation"); o
   - el titular está oculto ("REDACTED FOR PRIVACY") y el registrador es uno corporativo de protección de marcas (MarkMonitor, Com Laude o RegistrarSafe, el registrador de Meta). Por sí solo no prueba quién es el dueño, así que en ese caso el documento oficial es el que confirma.
2. **Un documento oficial de la empresa** que menciona el dominio: una página de ayuda o de documentación técnica, o el HTML del sitio oficial, que carga recursos desde ese dominio o lo enlaza.

**Si falta cualquiera de las dos, el dominio se quita**, porque es mejor un falso positivo visible que tratar como oficial un dominio ajeno. Las terminaciones `.me`, `.co`, `.es`, `.mx`, `.pa`, `.de` y `.jp` no tienen servidor RDAP público, así que sus dominios se quitaron aunque el documento oficial los mencione.

**Verificados (28):**

| Marca | Dominio | RDAP | Documento oficial |
|---|---|---|---|
| paypal | `paypal.com` | MarkMonitor (titular oculto) | Sitio oficial |
| paypal | `paypalobjects.com` | MarkMonitor (titular oculto) | `paypal.com` carga sus recursos desde este dominio |
| apple | `apple.com` | Com Laude | Sitio oficial |
| apple | `apple.news` | Com Laude | Enlazado desde `apple.com/apple-news/` |
| apple | `apple-cloudkit.com` | Com Laude | "Use Apple products on enterprise networks" (`support.apple.com/en-us/101555`), sección iCloud |
| apple | `apple-dns.net` | Com Laude | El mismo artículo de Apple, sección iCloud (agregado en julio de 2026) |
| microsoft | `microsoft.com` | Microsoft Corporation | Sitio oficial |
| microsoft | `microsoftonline.com` | Microsoft Corporation | "Microsoft 365 URLs and IP address ranges" (`learn.microsoft.com`), filas 56 y 59 |
| microsoft | `microsoft365.com` | Microsoft Corporation | El mismo artículo de Microsoft, fila 147 (`www.microsoft365.com`) |
| microsoft | `microsoftstore.com` | Com Laude | Enlazado desde `microsoft.com/en-us/store/b/home` |
| google | `google.com` | MarkMonitor (titular oculto) | `google.com/supported_domains` |
| google | `google.co.uk` | MarkMonitor | `google.com/supported_domains` |
| google | `googleapis.com` | MarkMonitor (titular oculto) | "Drive and Sites firewall and proxy settings" (`knowledge.workspace.google.com`) |
| google | `googleusercontent.com` | MarkMonitor (titular oculto) | El mismo artículo de Google Workspace |
| google | `google-analytics.com` | MarkMonitor (titular oculto) | "Content Security Policy" de Google Tag Platform (`developers.google.com/tag-platform/security/guides/csp`) |
| google | `googletagmanager.com` | MarkMonitor (titular oculto) | El mismo artículo de Google Tag Platform |
| google | `googlesyndication.com` | MarkMonitor | El mismo artículo de Google Tag Platform |
| google | `googleadservices.com` | MarkMonitor | El mismo artículo de Google Tag Platform |
| amazon | `amazon.com` | Amazon Technologies, Inc. | Sitio oficial (`sell.amazon.com`) |
| amazon | `amazon.co.uk` | Amazon.com, Inc. | Enlazado desde `aboutamazon.com` y `sell.amazon.com/global-selling` |
| amazon | `amazonaws.com` | Amazon.com, Inc. | "AWS service endpoints" (`docs.aws.amazon.com/general/latest/gr/rande.html`) |
| amazon | `amazontrust.com` | MarkMonitor (titular oculto) | Repositorio de Amazon Trust Services (`amazontrust.com/repository/`) |
| amazon | `amazon-adsystem.com` | Amazon Technologies, Inc. | `advertising.amazon.com` carga recursos desde este dominio |
| netflix | `netflix.com` | MarkMonitor (titular oculto) | Sitio oficial |
| facebook | `facebook.com` | Meta Platforms, Inc. | Sitio oficial |
| instagram | `instagram.com` | Instagram LLC | Sitio oficial |
| instagram | `cdninstagram.com` | Instagram LLC | `instagram.com` carga recursos desde este dominio |
| whatsapp | `whatsapp.com` | WhatsApp LLC | Sitio oficial |

**Quitados (17):**

| Marca | Dominio | Motivo |
|---|---|---|
| paypal | `paypal.me` | `.me` sin RDAP público |
| paypal | `paypal-community.com` | RDAP coincide (MarkMonitor), pero no se encontró un documento oficial que lo mencione |
| apple | `apple.co` | `.co` sin RDAP público (sí aparece en `apple.com`) |
| apple | `applemusic.com` | RDAP coincide (Com Laude), pero no se encontró un documento oficial |
| google | `google.com.pa`, `google.com.mx`, `google.es` | Sin RDAP público (sí aparecen en `supported_domains`) |
| google | `googlevideo.com` | RDAP coincide, pero no se encontró un documento oficial |
| amazon | `amazon.com.mx`, `amazon.es`, `amazon.de`, `amazon.co.jp` | Sin RDAP público (sí aparecen en `sell.amazon.com`) |
| amazon | `amazon.dev` | RDAP coincide (Com Laude), pero no se encontró un documento oficial |
| netflix | `netflix.net` | RDAP coincide, pero no se encontró un documento oficial |
| facebook | `facebook.net`, `facebookmail.com` | RDAP coincide (Meta Platforms), pero las páginas de Meta no se pudieron leer sin iniciar sesión |
| whatsapp | `whatsapp.net` | RDAP coincide (WhatsApp LLC), pero no se encontró un documento oficial |

**Consecuencia de quitarlos:** esos dominios ahora se analizan como cualquier otro. Solos no llegan al umbral de 70, porque `facebook.net` o `amazon.de` dan 50 y `googlevideo.com` da 40. Pero un subdominio con una palabra de engaño sí lo pasa, por ejemplo `login.paypal-community.com` (50 + 25 = 75), y aparecería como un falso positivo visible. Es lo que pide la regla. Si se quiere recuperar alguno, hace falta un documento oficial nuevo, o tu aprobación para aceptar el RDAP solo.

`tests/unit/radar-officials.test.ts` comprueba que cada uno de los 28 dominios verificados, y un subdominio de cada uno, da 0 contra todas las marcas de la lista.

## Despliegue en AWS (más adelante)

- **Cómputo:** ECS Fargate, evaluando ECS Express Mode, que crea el balanceador (ALB) y el autoescalado con valores por defecto. El servicio se fija en **una sola tarea**, con mínimo y máximo de 1, porque las sesiones, la caché del MVP y la conexión a la Fuente CT viven en la memoria del proceso. No se usa Lambda, porque acumula las respuestas en streaming si no se configura aparte (`guides/streaming.md`), ni App Runner (ver "Decisiones principales").
- **ALB:** el tiempo de inactividad por defecto es de 60 s, y el latido de 15 s lo mantiene abierto. Hay que habilitar HTTP/2 hacia el navegador, y no poner ningún CDN que acumule las respuestas delante de `/api/radar/session/*/stream`. Los registros de acceso del ALB pueden quedar activos: las URLs solo llevan el `sessionId` público, y el secreto va en la cookie, que el ALB no registra.
- **Fuente en vivo:** `certstream-server-go` como un segundo servicio de ECS dentro de la red privada, con `CT_SOURCE_URL` apuntando a su nombre interno.

### Si en el futuro hay más de una tarea

| Qué pasa | Consecuencia | Qué haría falta |
|---|---|---|
| Cada tarea abre su propia conexión a la Fuente CT | Se repite el tráfico de entrada. Un `certstream-server-go` procesa entre 250 y 300 certificados por segundo, con unos 14,5 Mbit/s | Aceptarlo, o poner un bus compartido (fuera de alcance) |
| Las sesiones están en la memoria de una sola tarea | Un `PUT` que llega a otra tarea responde 404 | Sesiones *sticky* en el ALB (por cookie), o enrutar por `sessionId` |
| Los contadores "globales" son de cada tarea | Dos usuarios pueden ver números distintos | Explicarlo en la interfaz, o sumar los contadores en un almacén compartido |
| `RADAR_MAX_SESSIONS` se aplica por tarea | El máximo real es N × 10 | Ajustar el valor por tarea |
| La caché de 1 hora del MVP es de cada tarea | Se repiten algunas revisiones | Ya está aceptado en el diseño del MVP |

## Testing Strategy

Siguen las reglas 5 y 6 de `tech.md`: cada prueba menciona el requisito que verifica, y no se usa la Fuente CT real (Req 2.5).

**Sin Fuente CT real (2.5), aunque esté configurada en la máquina:** `playwright.config.ts` arranca el servidor con `env: { CT_SOURCE_URL: '', RADAR_SESSIONS_PER_IP_PER_MIN: '1000' }`, y `vitest.config.ts` hace lo mismo con `test.env`. El cupo alto existe porque en local todas las pestañas comparten un solo cupo por IP, y la suite end-to-end abre el Radar muchas veces por minuto. El cupo de 6 se prueba en `radar-capacity.test.ts`. Así, si alguien tiene `CT_SOURCE_URL` en su terminal, las pruebas siguen usando el Modo demo. Las pruebas de `CertStreamSource` usan un servidor WebSocket falso en `127.0.0.1`.

| Prueba | Tipo | Qué verifica | Requisitos |
|---|---|---|---|
| `tests/unit/radar-signals.test.ts` | Vitest | Cada señal, con al menos un caso que se detecta y uno que no | 7.2, 12.1 |
| `tests/unit/radar-score.test.ts` | Vitest | Pesos congelados del 2026-12-13; suma y tope; (e) y (f) solo junto con (a)–(d); empate; comodín; puntajes 69, 70 y 71 con el umbral en 70; (a) completo y reducido: `apple-id.example` usa 50, `apples.com` usa 40 y la marca pegada con una palabra de engaño usa 50; `id` restringido: `apple-id.com` y `id.apple-login.com` cumplen (e) y `applepaid.com` no; (c) no suma sobre la misma palabra que (a) ni junto con (b) (`paypa1` da 75); un error tipográfico solo da 60 y no marca; palabras de engaño pegadas y por raíz; Lista de excepciones (`applebees-gift.com` da 0 y `apple-pineapple.example` sigue sumando por `apple`) | 7.1, 7.2, 7.3, 7.8, 7.9, 7.11, 12.1 |
| `tests/unit/radar-validation.test.ts` | Vitest | El conjunto de validación v2 (`dataset-validation-v2.json`): pendiente (`skip`) mientras esté vacío; huella SHA-256 correcta (`dataset-validation-v2.sha256`); imprime el resultado contra las metas del 12.15 y falla solo si empeora respecto a la línea base del 12.17 (17 de 25 y 0 de 25); si falla, la tabla de cada dominio que falló con puntaje, señales y marca esperada. Imprime las tasas aunque pase. La v1 ya no se prueba | 12.14–12.17 |
| `tests/unit/radar-dataset.test.ts` | Vitest | El conjunto de ajuste `tests/fixtures/radar/dataset-tuning.json`: al menos el 85 % de las imitaciones detectadas con la marca correcta (51 de 60), como máximo el 5 % de falsos positivos (2 de 55, incluidos los 15 difíciles, los 10 inventados y los 5 reales a una letra de una marca) y 0 en los oficiales. **Imprime una tabla con la tasa de detección, la de falsos positivos y la lista de fallos**, aunque pase, para poder ajustar `weights.ts` | 12.2, 12.15 |
| `tests/unit/radar-officials.test.ts` | Vitest | **Todos los Dominios oficiales de la Lista de vigilancia inicial, y un subdominio de cada uno, tienen puntaje 0 contra todas las marcas de la lista** | 7.4, 12.2 |
| `tests/unit/radar-emission.test.ts` | Vitest | Mi lista, la Lista de ejemplo, puertos, comodines y regla de prioridad (una sola alerta), con Eventos del Modo demo; reenvío de Mi lista; el tope de 50 brotes guardados y la más antigua que se descarta; "Esperada" y "Marcar todas"; valor guardado dañado | 8.1, 8.4–8.7, 10.9, 12.4, 12.7 |
| `tests/unit/radar-mylist.test.ts` | Vitest | Mi lista inválida (dominio, tipo, cantidad) da 400 y no abre la sesión; `PUT` con la cookie la reemplaza, sin la cookie da 404 y con una lista inválida da 400 y conserva la anterior | 10.9, 10.10 |
| `tests/unit/radar-colors.test.ts` | Vitest | Recalcula con `tailwindcss/theme.css` la diferencia CIEDE2000 entre ámbar y celeste con visión normal y los tres tipos de daltonismo, en claro y oscuro: al menos 8 en fondos y 30 en bordes y etiquetas | 13.3 |
| `tests/e2e/radar-sprouts.spec.ts` | Playwright, en Modo demo | Brote de `github.com` desde la Lista de ejemplo; con Mi lista ya no; `PUT` al cambiar Mi lista en otra pestaña; notificación con dominio, emisor y hora, agrupada y sin tapar el menú; indicador del menú desde otra vista, con nombre accesible y colapsado; "Esperada" y "Marcar todas como revisadas"; bordes continuo y punteado y contraste en claro y oscuro; filtros "Solo hallazgos" y emisor, "Limpiar filtros", recarga, contadores sin cambio y uso con teclado | 4.6, 4.7, 4.11, 5.2–5.6, 8.1–8.7, 10.9, 11.3, 12.5, 13.3, 15.4, 15.8 |
| `tests/unit/radar-source.test.ts` | Vitest, con relojes simulados (solo los temporizadores y la fecha; la red es de verdad, contra un servidor WebSocket falso en `127.0.0.1`) | Esperas 1-2-4-8-16-30 s, 60 s de silencio, "no disponible" a los 30 s, mensajes descartados y cierre a los 30 s sin sesiones (con un servidor WebSocket falso local) | 1.3–1.7, 2.4, 12.3 |
| `tests/unit/radar-hub.test.ts` | Vitest | Parte 4: sesiones en modos distintos con una fuente falsa, una sola instancia de cada fuente, `ready` y `status` con el estado y la hora del último Evento real (también en Modo demo), cierre de la fuente en vivo a los 30 s y no antes, `updateMode` (solo esa sesión, contadores que se conservan), sesión pendiente de la fuente (2.7). Antes: Dos sesiones con listas distintas reciben solo sus Hallazgos; muestra de 10/s; búsqueda literal (`.*`, `(a+)+$`, `[`, `\`), tope de 20/s y contador; privacidad: tras el DELETE no queda nada en el `Map`, y los logs capturados no contienen marcas, dominios ni búsquedas; máximo de sesiones | 4.2, 5, 10.6, 10.9–10.11, 12.8, 12.9, 12.13 |
| `tests/unit/radar-matches.test.ts` | Vitest, con relojes falsos | Más de 20 coincidencias por segundo en el Modo demo: llegan como máximo 20 por segundo y `matchesLastMinute` da el total del último minuto | 5.9, 12.12 |
| `tests/unit/radar-detail.test.ts` | Vitest | Ruta del detalle: 200 con dominios, fechas y log; 410 si salió de los 1.000; un Hallazgo con 1.000 dominios da 100 y el total; 404 sin la cookie. Ruta de búsqueda: 400 con 2 o 101 caracteres, minúsculas, `null` la borra, 404 sin la cookie, búsqueda al reconectar. `toDisplayDomain` con y sin punycode y con uno inválido. Motivos traducidos y enlace a crt.sh | 1.9, 4.12, 5.1, 5.10, 7.5, 9.1–9.3, 9.6, 9.7, 10.10, 13.1 |
| `tests/unit/radar-flowers.test.ts` | Vitest | Lectura de `cgm.radar.watchlist` y `cgm.radar.threshold` con datos dañados; agregar con y sin Dominios oficiales, caracteres y largos inválidos, repetida, límite de 50 y de 20 dominios; editar y quitar; sugerencias de Mi lista; `PUT` de la lista y del umbral, que se aplican desde ese momento, y 400 sin cambios con un valor inválido | 6.1–6.11, 7.3, 10.10 |
| `tests/unit/radar-csv.test.ts` | Vitest | Columnas técnicas en español e inglés, malezas neutralizadas y brotes con el dominio original, sin repetidos y en orden, BOM con tildes y eñes, y escape de `=`, `+`, `-` y `@` | 14.1–14.3, 15.9 |
| `tests/e2e/radar-flowers.spec.ts` | Playwright, en Modo demo | Agregar con y sin Dominios oficiales, carácter inválido, repetida, límite de 50, editar una marca inicial, sugerencia confirmada y rechazada, umbral con teclado y valor guardado inválido, lista vacía y restaurar, filas que conservan su marca; descarga del CSV | 6.1–6.11, 7.3, 12.5, 14.1–14.3 |
| `tests/e2e/radar-detail.spec.ts` | Playwright, en Modo demo | Búsqueda de 1 y 2 caracteres (no se envía y aparece el aviso); búsqueda de 3 o más (solo coincidencias, contador del último minuto, al borrarla vuelve la muestra); se pierde al recargar; detalle con clic y con Enter, pausa y reanudación; maleza con puntaje, motivos, crt.sh y "Copiar"; punycode en la fila y en el detalle; brote con su explicación y revisado; 410 y falla de red con "Reintentar"; "Se muestran 100 de 1000 dominios" | 4.12, 5.1, 5.6, 5.8–5.10, 8.3, 8.6, 9.1–9.7, 11.3, 12.5, 12.11 |
| `tests/unit/radar-capacity.test.ts` | Vitest, con relojes falsos. La parte 1 (tarea 20) cubre los máximos, el `PUT` con los grupos llenos, los 59 y 60 s, `replace` y el cupo por IP; los niveles de carga, el rechazo, el lector lento y los descartes (tarea 22) están en `tests/unit/radar-load.test.ts` | La undécima configuración distinta recibe 429 y una configuración repetida se acepta; el umbral no crea configuración; `PUT` con los grupos llenos conserva la lista anterior; los valores configurables se leen de las variables y uno inválido usa el valor por defecto; sesión descartada a los 60 s sin señal y conservada a los 59 s; limpieza cada 10 s; `replace` con el secreto correcto libera el lugar anterior y sin él no descarta nada; cupo por IP (la séptima creación en un minuto recibe 429 con `Retry-After`, y las rechazadas no gastan cupo); nivel 1 pausa la muestra, nivel 2 también las coincidencias, y **ningún Evento queda sin analizar** ni se deja de enviar un Hallazgo; con 95 % se rechazan sesiones nuevas y se escribe la línea del log solo con cifras; salida de cada nivel a los 10 s; con la cola de 1.000 llena, el Evento siguiente se descarta sin analizar, suma a `capacityDropped` y no a `discarded`; la línea de log sale una vez por minuto solo si el contador aumentó; `capacityDroppedSinceOpen` cuenta desde que se abrió la sesión | 10.12–10.18, 10.21 |
| `tests/unit/radar-visibility.test.ts` | Vitest, con reloj simulado; la función pura y el cliente con un documento, un `EventSource` y un `fetch` falsos | Oculta 4 min 59 s: sigue abierta; oculta 5 min: se cierra; vuelve a verse tras cerrarse: reconecta; vuelve a verse sin haberse cerrado y con menos de 5 min oculta: no hace nada; vuelve a verse tras 5 min oculta con el stream cortado por el navegador: reconecta con el aviso del 10.20; respuesta 429 al volver: muestra el aviso y no reintenta sola | 10.19, 10.20 |
| `tests/unit/radar-cookie.test.ts` | Vitest | La respuesta del `POST` trae la cookie con `HttpOnly`, `Secure`, `SameSite=Strict` y el `Path` de la sesión; ninguna URL ni cuerpo de respuesta contiene el secreto; sin cookie, o con una cookie de otra sesión, el stream y las demás rutas responden 404; el ping renueva la cookie; `DELETE` y `replace` la borran | 10.9, 10.15 |
| `tests/unit/radar-mode.test.ts` | Vitest | `initialMode(liveAvailable, savedMode)` (en `radar-shared`): las cuatro filas de la tabla de "Elección del modo", incluido que sin Fuente CT empieza en Invernadero y conserva lo guardado. Con el `RadarHub` y las rutas: la sesión nace en el modo guardado; `PUT { mode }` cambia solo esa sesión; "en vivo" sin Fuente CT da 400; modo desconocido da 400; sin cookie, 404; y la lectura de `cgm.radar.mode` | 2.6, 2.8, 2.9, 10.10 |
| `tests/unit/radar-client.test.ts` | Vitest, con relojes falsos | La reconexión del navegador: esperas de 1, 2, 4, 8, 16 y 30 s; `replace` solo después de perder una sesión; ping y cierre; un 429 deja la conexión "rechazada" con su motivo, no reintenta sola y "Reintentar" hace un `POST`; el 429 de un `PUT` se devuelve como rechazado | 1.9, 10.9–10.16 |
| `tests/e2e/radar-capacity.spec.ts` | Playwright, en Modo demo, con el 429 simulado con `page.route` | Aviso de radar lleno sin Modo demo, con "Reintentar" que no se dispara solo y el enlace a `/guia#radar-lleno`; "Usar la lista inicial" solo con `initialAvailable`; el aviso de demasiadas conexiones, en singular y en inglés; el aviso de la lista nueva con los grupos llenos; la reconexión con `replace` contra el servidor real; pestaña oculta 5 minutos (con `page.clock` y un `visibilitychange` simulado), aviso de vuelta de 5 s y 429 al volver | 3.5, 10.11–10.13, 10.15, 10.16, 10.18–10.20 |
| `tests/e2e/radar-live.spec.ts` | Playwright, con un servidor con Fuente CT simulado (`page.route` para las peticiones y un `EventSource` falso que la prueba controla) | Selector de modo con teclado; el modo se guarda y se usa al volver a abrir; cambiar el modo en una pestaña no cambia las abiertas, ni al reconectarse; el flujo del otro modo se quita; "Reconectando" con la hora del último certificado real; el ofrecimiento de pasar al Invernadero (sin cambiar solo) y el de volver a "En vivo"; sin Fuente CT, el servidor real de pruebas no muestra el selector y empieza en Invernadero aunque lo guardado sea "En vivo" | 1.5, 2.4, 2.6–2.9 |
| `tests/unit/radar-seed-strip.test.ts` y `tests/e2e/radar-layout.spec.ts` | Vitest y Playwright | La franja: grupo, cantidad y duración a 0, 1, 20 y 500 Eventos por segundo, entre 4 y 12 semillas, de 14 s a 6 s; en pantalla, al menos 4 semillas animadas. La barra superior sin "Última revisión" ni "Revisar ahora" en `/radar` y con ellos en las vistas del jardín. Los contadores en 2 × 2 a 375 px y en una fila en escritorio | 13.6, 13.7, 15.4; MVP 8.4 |
| `tests/e2e/radar-guide.spec.ts` | Playwright | La sección de la Guía (títulos, colores con ícono y borde, cinco términos con su término técnico, seis ejemplos neutralizados, el apartado `#radar-lleno` a la vista, en inglés) y el botón (?): abre y cierra la explicación, con teclado, con el foco en su título, en inglés | 3.4, 3.5, 13.1, 15.9 |
| `tests/unit/radar-batch.test.ts` | Vitest | Aplicar un lote de mensajes da lo mismo que aplicarlos de a uno (flujo de 200 filas, Hallazgos guardados, malezas y brotes contados, anuncio al lector de pantalla cada 10 s, notificación de brotes agrupada) y el formateador de hora se crea una sola vez por idioma | 4.3, 4.6, 8.2, 11.1, 11.4, 14.1 |
| `tests/unit/radar-detect-identical.test.ts` | Vitest, contra `tests/fixtures/radar/optimization-golden.json` (guardado antes de optimizar la detección) | Cada dominio del conjunto de ajuste, de la validación v2 y de la grabación del Modo demo saca el mismo puntaje, marca y señales contra cada marca, y cada Evento da el mismo mejor resultado, con la Lista inicial y con 50 marcas. El archivo no se regenera sin aprobación | 7.1–7.8, 12.16 |
| `tests/unit/radar-no-network.test.ts` | Vitest | `lib/radar` no importa módulos de red | 10.1 |
| `tests/unit/radar-watchlist.test.ts` | Vitest | Normalización y validación de marcas y Dominios oficiales | 6.3–6.5, 6.8 |
| `tests/e2e/radar.spec.ts` | Playwright, en Modo demo | Menú y orden; pausa y reanudación; pausa con el cursor; filtros; búsqueda de 1 y 2 caracteres; Flores protegidas; detalle y "Copiar"; detalle de un Evento que ya salió de memoria (aviso y enlace a crt.sh) y de un Hallazgo con más de 100 dominios ("Se muestran 100 de N"); sin Fuente CT el selector de modo no aparece y el Radar empieza en Invernadero aunque `cgm.radar.mode` diga `live`; dominios neutralizados; Evento con HTML y scripts mostrado como texto; notificación agrupada; indicador del menú; aviso de radar lleno sin Modo demo y su enlace a `/guia#radar-lleno` (con `RADAR_MAX_SESSIONS` en 1 en un servidor aparte, o con la respuesta 429 simulada con `page.route`); contador "semillas sin analizar" oculto con 0 y visible con un valor simulado; aviso de vuelta tras simular 5 min oculta (con `page.clock` y un `visibilitychange` simulado); CSV; idioma; contraste en claro y oscuro | 2.6, 2.9, 3, 4, 5.8, 6, 8, 9, 10.11, 10.20, 10.22, 12.5, 12.6, 12.11, 13, 14, 15 |
| `tests/perf/*.perf.ts` (`npm run test:perf`) | Vitest y Playwright, aparte. `npm run test:perf` corre `detection.perf.ts` (Vitest, 7.6) y `latency.perf.ts` (Playwright, 11.1, con `playwright.perf.config.ts`, puerto 3200 y `RADAR_DEMO_RATE=500`). La prueba de memoria de 31 minutos (11.2, `memory.perf.ts`) tiene su propio comando, `npm run test:soak`, con `playwright.soak.config.ts` (puerto 3201, 20 Eventos por segundo). Ninguna entra en `npm test`, `npm run test:integration` ni `npm run test:e2e`, porque esas solo buscan en `tests/unit`, `tests/integration` y `tests/e2e` | 7.6 (10 sesiones con 50 marcas); 11.1 (500 Eventos por segundo, respuesta en menos de 100 ms en 19 de 20 intentos); 11.2 (memoria a los 30 minutos ≤ 1,5 veces la de los 5 minutos); en las tres, `capacityDropped` debe quedar en 0, porque si se descartan Eventos la medición no vale | 7.6, 11.1, 11.2, 12.10 |

## Dependencias nuevas (`tech.md` regla 2)

| Paquete | Dónde | Por qué la plataforma no alcanza |
|---|---|---|
| `tldts` | Servidor (`lib/radar/detect`) y navegador (`radar-shared/watchlist.ts`, solo en el panel "Flores protegidas") | Node, Next.js y el navegador no traen la Public Suffix List. Hace falta para el Dominio registrado (glosario, 7.2a, 7.4) y para que el panel guarde `www.bancoejemplo.example` como `bancoejemplo.example` (6.8) |
| `ws` | Solo servidor (`certstream-source.ts`) | El cliente WebSocket de Node 24 no puede enviar *pings*, y `certstream-server-go` los exige |

Las dos tienen versión fija en `package.json` (`tldts` 7.6.6, `ws` 8.23.2 y `@types/ws` 8.18.2), y `npm audit` no reporta vulnerabilidades.

**`tldts` en el navegador:** el panel la carga con `import()` solo cuando se abre, así que no pesa en las demás vistas ni en la carga inicial del Radar. El servidor vuelve a convertir y validar las listas (10.10), así que el navegador nunca es la única defensa. `ws` nunca se carga en el navegador: vive en `lib/radar`, que ESLint prohíbe importar desde la interfaz. Para Punycode se usa `node:url` y para los identificadores `node:crypto`, los dos nativos.

## Riesgos y decisiones pendientes

1. **Falsos positivos justo en el límite:** `appie.nl` y `goole-on-the-web.org.uk` ocupan los 2 falsos positivos que permite el 12.15 en el conjunto de ajuste. Si otro legítimo general falla, se te avisa antes de tocar los pesos (sección "Conjunto de prueba").
2. **El límite de 6 conexiones de HTTP/1.1 en desarrollo:** con más de 5 pestañas del Radar abiertas en local, la sexta puede quedar esperando. No afecta en AWS, que usa HTTP/2.
3. **La compresión de Next.js sobre SSE (resuelto en la tarea 4):** con `no-transform`, `next start` no comprime ni acumula el stream. Hay que volver a comprobarlo si se agrega un proxy o un CDN delante.
4. **La tabla de confundibles es parcial:** los IDN con caracteres que no están en la tabla no se detectan con la señal (d).
5. **Fuente CT más rápida que el servidor:** si la Fuente CT manda más de lo que el servidor puede analizar, se descartan Eventos por capacidad, y se cuentan y se muestran (10.21, 10.22). Con 10 grupos y el objetivo del 7.6 (menos de 1 ms por Evento para todos), 500 Eventos por segundo usan como mucho la mitad de cada segundo, así que con los límites por defecto no debería pasar.
6. **Cookies `Secure` en Safari con `http://localhost`:** se comprueba en la tarea de la cookie. Si Safari la rechaza, el Radar en local no funciona en Safari y se anota en el README. En AWS, con HTTPS, no aplica.
7. **Sin Modo demo cuando el radar está lleno (decidido: opción a):** el Modo demo también es una Conexión del Radar en el servidor, así que con el servidor lleno o saturado también se rechazaría. Por eso, en esos casos (10.11, 10.12 y 10.18), la interfaz muestra solo el aviso de radar lleno (sección "Aviso de radar lleno").
8. **Limitación conocida: marcas de 5 letras al final de una palabra con guiones (decidido: se deja así).** El 7.2a dice "al inicio o al final de una etiqueta". Por eso, con `apple` (la única marca de 5 letras de la lista inicial), `pineapple.com` cumple (a), pero `pineapple-deals.com` y `myapple-login.example` no. Para las marcas de 6 o más letras no pasa, porque cuentan en cualquier posición. Con las reglas del 2026-12-13, contar también el inicio y el final de cada palabra sí detectaría `myapple-login.example`, porque la marca pegada con una palabra de engaño vale 50 y daría 50 + 25 = 75. No se cambió porque no fue parte de lo aprobado; queda como opción. La Guía no promete detectar este caso.
9. **El archivo del Modo demo al publicar:** el servidor lo lee desde `data/radar/` dentro de la carpeta del proyecto, lo que funciona con `next start`. Si al publicar se usa la salida `standalone`, hay que incluirlo con `outputFileTracingIncludes` en `next.config.ts` (`api-reference/config/next-config-js/output.md`), o copiarlo en la imagen.
10. **Limitación conocida: marcas cortas.** `apple`, con 5 letras, es la marca más corta de la lista inicial y la que más se parece a palabras reales (`apply`, `ample`, `appel`). Por eso: un error tipográfico vale 60 y solo no marca un dominio, así que se pierden imitaciones puras como `amazom.example` o `netflx.example`; una marca de 5 letras solo cuenta al inicio o al final de una etiqueta (punto 8); y la marca pegada a otra palabra sin palabra de engaño vale 40 (`amazonpedidos-envio.example`). La Guía no promete detectar esos casos.
11. **Limitación conocida: nombres de lugares.** Hay lugares reales a una letra de una marca, como Goole (Inglaterra), a una letra de `google`. `goole-tc.gov.uk` da 60 y no se marca, pero `goole-on-the-web.org.uk` suma la estructura anómala (3 guiones) y da 75: es un falso positivo aceptado. Agregar `goole` a la Lista de excepciones lo evitaría, pero también taparía imitaciones; queda a tu decisión.
12. **Limitación conocida: marcas reales parecidas.** Algunas marcas legítimas están a un carácter parecido de una marca de la lista, como Appie (supermercado de los Países Bajos): con la sustitución `i`→`l`, `appie.nl` se lee como `apple` y da 75. Es un falso positivo aceptado. El Radar no puede distinguir una marca real de una imitación solo por el nombre; para eso está la advertencia del 10.4.
