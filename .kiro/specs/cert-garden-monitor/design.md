# Design Document

## Overview

Un solo proyecto Next.js (App Router) con TypeScript estricto. La Interfaz web y la API se levantan juntas con `npm run dev` en `http://localhost:3000` (Requirement 1.1 y 1.2). No hay base de datos ni servicios externos.

```
Navegador (React)  ──POST /api/check──>  Route Handler (Node.js)  ──TLS, solo handshake──>  dominio:puerto
  │ localStorage: Mi lista y menú           │ caché en memoria (1 h)
  └ estado compartido en AppShell           └ bloqueo de IP internas después del DNS
```

Para publicarlo más adelante basta con `npm run build && npm start` en cualquier servidor con Node, o en una plataforma que ejecute Next.js. No hace falta reescribir nada (Requirement 1.6).

## API

`POST /api/check` con el cuerpo `{ "domains": ["github.com", "ejemplo.com:8443"] }`.

- Responde 200 con `{ "results": CertResult[] }`, un resultado por dominio. Un fallo no detiene a los demás (Req 5.7).
- Responde 400 con `{ "error": "<motivo en español>" }` si el JSON es inválido, si la lista está vacía, si tiene más dominios que `REQUEST_DOMAIN_LIMIT` (50, Req 9.2) o si algún dominio no es válido.
- Responde 413 si el cuerpo pasa de `MAX_BODY_BYTES`. Ese valor se calcula a partir de `REQUEST_DOMAIN_LIMIT` (ver "Límites" más abajo); con 50 dominios sigue siendo 20 KB.

`CertResult` (`src/types/cert.ts`) incluye: `domain`, `host`, `port`, `status`, `daysRemaining`, `expiredDays`, `notAfter`, `notBefore`, `issuer`, `commonName`, `san`, `issues`, `error`, `errorMessage`, `checkedAt` y `cached`.

## Módulos

| Ruta | Qué hace | Requisitos |
|---|---|---|
| `lib/health/classify.ts` | `classifyCertificate(notAfter, now)`, función pura, y orden de urgencia | 6.9, 7 |
| `lib/domains/parse.ts` | Extrae el dominio de URLs, puerto y validación. Lo usan la API y la interfaz | 4.2–4.5 |
| `lib/config/limits.ts` | Los dos límites: `LIST_DOMAIN_LIMIT` y `REQUEST_DOMAIN_LIMIT` (50 cada uno) | 4.15 |
| `lib/domains/plan-add.ts` | `planAdd(entrada, miLista, límite)`, función pura: qué se agrega y qué se omite, y por qué | 4.2, 4.5, 4.6, 4.12–4.14, 16.9, 16.12 |
| `lib/client/api-client.ts` | `requestCheck` reparte los dominios en tandas de `REQUEST_DOMAIN_LIMIT` | 4.16 |
| `components/AddSummary.tsx` | Resumen de agregados y omitidos, con listas desplegables | 4.12–4.14 |
| `components/ImportPreview.tsx` | Panel de vista previa de importación | 16.9–16.14 |
| `lib/checker/ip-guard.ts` | `isAllowedIp` con `net.BlockList` | 9.1 |
| `lib/checker/tls-check.ts` | DNS, bloqueo de IP, `tls.connect` con SNI, lectura con `X509Certificate` | 5.2–5.6, 9.3 |
| `lib/checker/service.ts` | Límite de concurrencia (10) y caché de 1 hora | 5.7–5.9 |
| `lib/checker/handle-request.ts` | Validación del cuerpo, sin dependencias de Next.js para poder probarla | 5.1, 9.2 |
| `app/api/check/route.ts` | Route Handler (runtime Node.js) | 5.1 |
| `lib/storage/local-store.ts` | localStorage leído con `useSyncExternalStore` | 2.5, 4.9 |
| `components/GardenProvider.tsx` | Estado de las revisiones: al abrir, cada 6 horas y con "Revisar ahora" | 3.5, 4.1, 8 |
| `components/AppShell.tsx`, `Sidebar.tsx`, `TopBar.tsx` | Estructura, menú y última revisión. `TopBar` no muestra la última revisión ni "Revisar ahora" en las vistas marcadas con `hideGardenStatus` en `lib/client/views.ts` (hoy, solo el Radar de `cert-radar`, Requirement 13.6) | 2, 8.4 |
| `components/GardenView.tsx`, `ListView.tsx`, `DomainsView.tsx` | Las tres vistas | 3, 4, 6 |
| `components/plants/*` | Un SVG por estado | 6.2–6.7, 6.12 |
| `lib/client/views.ts` | Lista de vistas del menú | 3.6 |
| `lib/i18n/es.ts` | Todos los textos de la interfaz | — |
| `lib/checker/cli.ts` | Lógica del comando de terminal: argumentos, tabla, JSON y código de salida | 11 |
| `scripts/check.ts` | Punto de entrada de `npm run check` | 11 |

## Decisiones

- **Leer certificados inválidos (Req 5.4).** `tls.connect` usa `rejectUnauthorized: false` para que el handshake termine con cualquier certificado. Después se calcula cada problema: vencido, todavía no válido, autofirmado (el certificado se firma a sí mismo), dominio que no coincide (`X509Certificate.checkHost`) y emisor no reconocido (`authorizationError` de Node).
- **Nombres vacíos (Req 5.10).** `X509Certificate` devuelve `undefined` cuando el subject o el issuer están vacíos. `readName` lo trata como "sin valor": el CN queda en `null` y el estado se calcula igual.
- **Solo el handshake (Req 9.3).** Se cierra el socket apenas llega `secureConnect`. Nunca se escribe en él.
- **Bloqueo de IP (Req 9.1).** Primero se resuelve el DNS con `dns.lookup`. Si **alguna** IP es interna, el dominio se rechaza. La conexión va a la IP ya validada, con `servername` igual al dominio, para que no se pueda cambiar el DNS entre la validación y la conexión. También se bloquean las IPv4 escritas como IPv6 (`::ffff:10.0.0.1`), NAT64, 6to4 y Teredo.
- **Vencido frente a días restantes (Req 7.3, 7.4 y 10.1).** Se compara el instante exacto: si `notAfter` ya pasó, el estado es ROTTEN aunque los días redondeados den 0. Un certificado vigente con otros problemas, como uno autofirmado, conserva el estado según sus días, y los problemas aparecen en el detalle.
- **"Vencido hoy".** Si venció hace menos de 24 horas, la tarjeta dice "Vencido" / "hoy", y la Lista y los reportes dicen "Vencido hoy", en lugar de "Vencido hace 0 días".
- **Timeout (Req 5.5).** Un solo límite de 10 s cubre el DNS, la conexión y el handshake. Al vencer se cierra el socket.
- **Caché (Req 5.9).** Es un `Map` en memoria del servidor que se conserva entre recargas en desarrollo. Los resultados ERROR no se guardan porque suelen ser pasajeros.
- **Cambio de vista sin volver a consultar (Req 3.5).** `AppShell` está en el layout raíz, así que permanece montado al navegar entre `/jardin`, `/lista` y `/dominios`.
- **Menú.** En pantallas de 768 px o más se muestra fijo, expandido o colapsado, y el estado se guarda en localStorage. Con menos de 768 px se abre como panel superpuesto que se cierra al elegir una opción o con Escape. El corte usa el breakpoint `md` de Tailwind, sin JavaScript.
- **Puerto ocupado (Req 1.4).** `scripts/dev.mjs` comprueba el puerto antes de arrancar y explica cómo usar otro, con la forma de macOS, Linux o WSL (`PORT=3001 npm run dev`) y la de Windows PowerShell (`$env:PORT=3001; npm run dev`).
- **Accesibilidad.** Las plantas son botones con nombre accesible (dominio, estado y días). ROTTEN lleva la calavera en la esquina y el borde rojo, y ERROR el triángulo de alerta dibujado en la maceta. La zona de texto de la tarjeta no tiene íconos. Las animaciones respetan `prefers-reduced-motion` y el modo oscuro sigue la preferencia del sistema.

## Comando de terminal (Requirement 11)

`npm run check -- [--json] [dominio ...]`

- El cuerpo `{ domains }` pasa por la misma función `handleCheckRequest` que la API. Así comparten la validación, el límite de 50, el Verificador, la clasificación y el bloqueo de IP (Req 11.5).
- Sin dominios, revisa la Lista de ejemplo (Req 11.2).
- La salida por defecto es una tabla con Dominio, Vence (AAAA-MM-DD, UTC), Días restantes y Estado. Con `--json` imprime `{ "results": [...] }`, igual que la API (Req 11.1 y 11.3).
- Códigos de salida (Req 11.4):
  - `0`: todos los dominios están Sana o Marchita.
  - `1`: al menos uno está Seca, Podrida o Error.
  - `2`: uso incorrecto (dominio inválido, más de 50 dominios u opción desconocida).

## Requirements 12 a 16

- **Modo (Req 12).** Tailwind usa la clase `dark` del `<html>` (`@custom-variant dark`). Un script en `layout.tsx` la pone antes de pintar, con el modo guardado en `cgm.theme` o, si no hay, el del sistema. Así no hay parpadeo.
- **Idioma (Req 13).** `lib/i18n/es.ts` define el diccionario y `en.ts` lo traduce con el mismo tipo. Una prueba verifica que tengan las mismas claves. El idioma se guarda en `cgm.locale`. Los errores se traducen por su código (`error`), no por el texto que manda la API. La API y el comando de terminal siguen en español.
- **Guía (Req 14).** La ruta `/guia` usa datos simulados (`sample-garden.ts`) para mostrar todos los estados. La Lista de ejemplo suma `no-existe.invalid`: el dominio `.invalid` está reservado y nunca resuelve, así que siempre da Error. Seca y Marchita no se pueden garantizar con dominios reales porque dependen de las fechas reales, y por eso se muestran en la guía.
- **Diseño (Req 15).**
  - La planta Sana es una margarita lila.
  - Todas las tarjetas (`PlantCard` y `LoadingCard`) comparten `CardBody`, así que todas miden lo mismo (Req 15.7). Llevan:
    - el dibujo, de alto fijo;
    - el nombre, con `line-clamp-2` y `min-h-10`: dos líneas reservadas, "…" si no cabe, y el nombre completo en `title` y en `aria-label`;
    - una etiqueta en `text-xs`;
    - un valor en `text-sm font-semibold`.
  - `cardCaption(r, t)` (`lib/client/format.ts`) decide la etiqueta y el valor: "Expira en / N días", "Vencido hace / N días", "Vencido / hoy" o "Error / motivo corto". El motivo corto sale de `errorsShort` (Req 15.8). `loadingCaption` da "Revisando… / —". El motivo completo sigue en `CertDetail`.
  - La tarjeta Podrida usa `bg-red-50` en modo claro. En modo oscuro usa `#9a6672`, un malva medio con contraste 3.1:1 contra el tallo `#3b1f3a` y 4.6:1 contra el texto blanco (Req 15.3).
  - El borde de Podrida mide 2 px, igual que en las demás tarjetas, y se refuerza con un anillo rojo para no cambiar la altura.
  - `DomainName` agrega `<wbr>` después de cada punto, para que el dominio se corte ahí.
  - Las vistas no tienen ancho máximo y ocupan todo el espacio junto al menú.
  - El idioma se elige con dos botones (ES y EN) con `aria-pressed`, en lugar de la lista desplegable nativa.
- **Reporte CSV (Req 16.4 y 16.7).** Separado por comas, con BOM UTF-8 y todas las celdas entre comillas. Los valores que empiezan con `= + - @` llevan un `'` delante. El emisor viene del certificado del sitio, así que no es confiable. En Excel configurado con `;` como separador puede ser necesario usar "Datos > Desde texto".
- **Reporte PDF (Req 16.5).** No usa ninguna librería: se muestra un reporte que solo se ve al imprimir (`print:block`), se oculta el resto (`print:hidden`) y se abre `window.print()`. El usuario elige "Guardar como PDF".
- **Reintento TLS.** Ante `ECONNRESET`, el Verificador reintenta hasta 3 veces dentro del límite de 10 s. Algunos servidores cortan conexiones de vez en cuando; badssl.com lo hacía en 1 de cada 5 intentos.
- **Pruebas e2e.** Usan `next build && next start` en el puerto 3100, para no chocar con un `npm run dev` abierto.

## Límites, resumen de resultados y vista previa de importación (Req 4.5–4.6, 4.8, 4.12–4.16, 9.2, 16.9–16.15)

### Dónde viven los límites (Req 4.15)

Un solo archivo, `src/lib/config/limits.ts`, sin dependencias de Next.js ni del navegador, para que lo importen la API, la interfaz y el comando de terminal:

```ts
/** Máximo de dominios que se pueden guardar en Mi lista (Requirement 4.8 y 4.15). */
export const LIST_DOMAIN_LIMIT = 50;
/** Máximo de dominios que la API acepta en una petición (Requirement 9.2 y 4.15). */
export const REQUEST_DOMAIN_LIMIT = 50;
```

- Son constantes en el código, no variables de entorno, porque la regla 1 de `tech.md` prohíbe configuración obligatoria para arrancar. Si al publicar se quieren cambiar por servidor, se pueden leer desde una variable de entorno en este mismo archivo, sin tocar el resto.
- Se elimina `MAX_DOMAINS` de `lib/domains/parse.ts`.
  - Usan `LIST_DOMAIN_LIMIT`: `GardenProvider` y `planAdd` (para decidir qué cabe), `DomainsView` (para desactivar el campo y los botones, y para el texto "Llevas N de 50") y `local-store` (para leer Mi lista).
  - Usan `REQUEST_DOMAIN_LIMIT`: `handle-request` (y, a través de él, el comando de terminal) y `api-client` (para armar las tandas).
- `MAX_BODY_BYTES` deja de ser un número fijo y pasa a ser `REQUEST_DOMAIN_LIMIT × 300 + 1 000` bytes. Un dominio con puerto mide como mucho 259 caracteres. Con 50 da 16 000 bytes, menos que los 20 KB de hoy. Se mantiene en 20 000 como mínimo, para que hoy no cambie nada. Así, si se sube el Límite por petición, la API no rechaza con 413 una petición que sí es válida.
- **Datos guardados por encima del límite.** Si algún día se baja `LIST_DOMAIN_LIMIT` y Mi lista guardada tiene más dominios, `local-store` (`parseStoredDomains`) ya no la recorta en silencio.
  - Conserva todos los dominios, la lista se considera llena (`isListFull`, Req 4.8) y el usuario decide cuáles quitar.
  - Quita las entradas repetidas que pudieran venir de datos editados a mano, para que ningún dominio aparezca dos veces en el jardín.
  - Con el límite en 50 no hay diferencia visible, porque la interfaz nunca guarda más de 50 ni repetidos.

### Revisión en tandas (Req 4.16)

Si `LIST_DOMAIN_LIMIT` llegara a ser mayor que `REQUEST_DOMAIN_LIMIT`, `requestCheck(domains)` en `lib/client/api-client.ts` divide la lista en tandas de `REQUEST_DOMAIN_LIMIT` dominios y las envía **una tras otra**.

- **Una tras otra, no en paralelo:** el servidor ya limita a 10 conexiones simultáneas, así que mandarlas a la vez no acelera la revisión y sí pone más carga.
- **Resultados:** `GardenProvider` recibe una sola lista, en el mismo orden, y actualiza "Última revisión" una sola vez, cuando terminan todas las tandas. Para el usuario es una sola revisión.
- **Mientras dura:** los dominios de las tandas pendientes siguen en "Revisando…". Cada tanda que termina actualiza sus tarjetas, para no esperar a la última.
- **Si una tanda falla:** se conservan los resultados de las que funcionaron, los dominios de esa tanda quedan con su resultado anterior (o en "Revisando…" si no tenían) y se muestra el mensaje de error de siempre en la barra superior.
- Con los dos límites en 50 hay una sola tanda y el comportamiento es el de hoy.

### Cálculo de qué se agrega: `planAdd` (Req 4.2, 4.5, 4.6, 4.12–4.14, 16.9, 16.12)

`lib/domains/plan-add.ts` exporta una función pura, sin React ni almacenamiento, que usan el campo de texto y la importación:

```ts
interface AddPlan {
  toAdd: string[];       // claves normalizadas, en el orden en que aparecen, ya recortadas al espacio libre
  duplicates: string[];  // ya estaban en Mi lista o aparecen más de una vez en la entrada (Dominio repetido)
  invalid: string[];     // texto original que no es un dominio válido
  overLimit: string[];   // válidos y no repetidos que no caben (Req 4.14)
  empty: boolean;        // la entrada no tenía ningún texto (archivo vacío o solo espacios)
}
planAdd(text: string, current: readonly string[], limit: number): AddPlan
```

- Separa el texto con `splitDomainInput`, normaliza cada parte con `parseTarget` y `targetKey`, y la clasifica en este orden: inválido, repetido, sin espacio o agregado.
- Un dominio que se repite dentro del mismo texto o archivo cuenta como repetido desde su segunda aparición. Así nunca se agrega dos veces (glosario: Dominio repetido).
- `GardenProvider.addFromText` pasa a llamar a `planAdd`. Guarda `toAdd` en Mi lista, revisa esos dominios de inmediato (Req 4.1) y devuelve el `AddPlan`, que la interfaz usa para el resumen.
- Reemplaza la lógica que hoy está repetida dentro de `addFromText`, sin cambiar sus resultados.

### Resumen de resultados (Req 4.5, 4.6, 4.12–4.14)

`components/AddSummary.tsx` recibe el `AddPlan` (o el resultado de confirmar una importación) y se muestra debajo del campo "Agregar dominio", en el mismo lugar que hoy ocupan los mensajes.

- **Primera línea:** el resultado en números, por ejemplo "Se agregaron 12 dominios. Se omitieron 3."
- **Después, un bloque por cada motivo con al menos un dominio:**
  - "Repetidos (2)"
  - "No válidos (1)"
  - "Sin espacio en Mi lista (4)"

  Cada bloque es un `<details>` cerrado por defecto, con la lista de dominios adentro. Así una importación grande no llena la pantalla con un párrafo.
- **Tipo de aviso:**
  - **Confirmación** (verde, `role="status"`) si no se omitió nada.
  - **Advertencia** (ámbar, `role="status"`) si se omitieron repetidos o inválidos.
  - **Error** (rojo, `role="alert"`) si `overLimit` no está vacío. Además, el error dice cuántos no se agregaron por el límite (Req 4.14).

  Que no dependa solo del color: cada tipo lleva su ícono (`CheckCircle2`, `AlertTriangle`, `XCircle`) y su texto.
- **Llegar justo al límite sin omitir nada (Req 4.13):** se muestra la confirmación y, además, el aviso informativo de "Mi lista está llena" (Req 4.8), no un error.
- **Idioma:** el resumen guarda los datos (las listas), no el texto armado. Por eso cambia de idioma al momento, igual que los mensajes de hoy.
- **Cuándo desaparece:** al agregar otra vez, al confirmar o cancelar una importación, o al salir de "Mis dominios".

### Mi lista llena (Req 4.8, 4.13)

- **Cuándo se considera llena:** cuando `myDomains.length >= LIST_DOMAIN_LIMIT`.
- **Qué se desactiva:** el campo "Agregar dominio", el botón "Agregar" y el botón "Importar archivo .txt". Se usa `disabled` en el textarea y en el `<input type="file">`, y estilo de desactivado en la etiqueta que hace de botón. Los tres siguen visibles.
- **Aviso:** al lado aparece un aviso informativo (gris o azul, `role="status"`, ícono `Info`), por ejemplo: "Mi lista está llena (50 de 50). Para agregar o importar dominios, quita alguno de la lista." Ese texto reemplaza al aviso rojo actual (`domains.full`).
- **Accesibilidad:** el campo y el botón de importar apuntan al aviso con `aria-describedby`, para que el lector de pantalla diga por qué están desactivados.

### Vista previa de importación (Req 16.9–16.15)

```mermaid
stateDiagram-v2
  [*] --> SinArchivo
  SinArchivo --> Error: no es .txt o pasa de 100 KB (16.2, 16.15)
  SinArchivo --> VistaPrevia: .txt válido → planAdd(texto, Mi lista, límite)
  VistaPrevia --> SinArchivo: Cancelar o Esc (16.11) — Mi lista sin cambios
  VistaPrevia --> Importando: "Importar n dominio(s)" (solo si toAdd > 0, 16.12)
  Importando --> Resumen: planAdd otra vez con Mi lista actual → se guarda → revisión (16.13)
  Resumen --> SinArchivo
  Error --> SinArchivo
```

- **Estado:** `DomainsView` guarda `preview: { fileName: string; text: string; plan: AddPlan } | null`. Se guarda el texto del archivo para poder volver a calcular al confirmar.
- **Al elegir un archivo:**
  - Primero se validan la extensión y el tamaño, como hoy. Si fallan, se muestra el error y no se abre la vista previa.
  - Si pasan, se lee el texto y se calcula `planAdd` contra Mi lista actual, sin guardar nada.
  - Después se limpia el `<input type="file">`, para que elegir el mismo archivo otra vez vuelva a abrir la vista previa.
- **Dónde se muestra:** `ImportPreview` es un panel dentro de la sección "Importar", con `role="region"` y el nombre accesible "Vista previa de <archivo>". Al abrirse recibe el foco (`tabIndex=-1`).
- **Qué muestra:**
  - El nombre del archivo.
  - "Se agregarán n dominios".
  - Las cantidades de repetidos, no válidos y sin espacio.
  - Un `<details>` por grupo, con los mismos bloques que el resumen. Los dos usan el mismo componente interno `DomainGroups`.
- **Botones:**
  - "Importar n dominio(s)", en singular si n es 1, traducido, con `t.domains.importConfirm(n)`.
  - "Cancelar".
  - Si `toAdd` está vacío, no hay botón de importar (Req 16.12). En su lugar, un texto explica el motivo con las cantidades, o "El archivo está vacío" si `empty` es verdadero.
- **Teclado:** la tecla Esc dentro del panel equivale a "Cancelar". Al cerrar, el foco vuelve al botón "Importar archivo .txt".
- **Confirmar (Req 16.13):**
  - Una referencia (`useRef`) marca que la importación está en curso y el botón se desactiva, así un doble clic no la repite.
  - Se vuelve a llamar a `addFromText(preview.text)`, que calcula `planAdd` contra Mi lista **actual** (por si cambió en otra pestaña), guarda, revisa de inmediato y devuelve el plan final.
  - Se cierra la vista previa y se muestra `AddSummary` con ese plan final.
- **Cancelar (Req 16.11):** solo pone `preview` en `null`. Nunca se llamó a `domainsStore.set`, así que Mi lista queda igual que antes.
- **Con Mi lista llena (Req 4.8):** el botón de importar está desactivado y no se puede abrir la vista previa.
- **Mientras se ve la Lista de ejemplo (Mi lista vacía):** el cálculo se hace contra Mi lista, que está vacía, no contra la Lista de ejemplo.

### Textos nuevos (es y en)

Se agregan en `lib/i18n/es.ts` y `en.ts`, con el mismo tipo. Una prueba ya verifica que los dos idiomas tengan las mismas claves.

- **Resumen:** `domains.summaryAdded(n)`, `domains.summaryOmitted(n)`, `domains.groupDuplicates(n)`, `domains.groupInvalid(n)`, `domains.groupOverLimit(n)` y `domains.overLimitError(n, max)`.
- **Lista llena:** `domains.fullInfo(count, max)`.
- **Vista previa:** `domains.previewTitle(nombre)`, `domains.previewWillAdd(n)`, `domains.importConfirm(n)`, `domains.cancel`, `domains.previewNothing` y `domains.previewEmpty`.

Los textos que quedan sin uso (`domains.invalid`, `domains.duplicate`, `domains.overLimit`, `domains.full` y `domains.added`) se eliminan.

### Qué no cambia

- El campo de texto sigue funcionando igual: Enter agrega y Shift+Enter hace un salto de línea.
- "Exportar lista (.txt)", los reportes, la API con 50 dominios, el comando de terminal, la revisión automática y las demás vistas no cambian.
- Solo cambian los mensajes de resultado, el aviso de lista llena, el botón de importar con la lista llena y la vista previa.

## Dependencias

Todas son del stack de `tech.md` salvo una. TLS, DNS, X.509 y bloqueo de IP usan módulos nativos de Node.

- **`tsx`** (desarrollo): ejecuta `scripts/check.ts` directamente. Node 24 puede quitar los tipos de TypeScript por su cuenta, pero no entiende los alias `@/` del proyecto ni los imports sin extensión. Sin `tsx`, el comando no podría reutilizar el mismo código que la API.

## Testing Strategy

- `tests/unit` (Vitest): umbrales con reloj fijo, incluidos 31, 30, 8 y 7 días y el paso de DRY a ROTTEN con ±1 s. También dominios, IP bloqueadas y la API con un DNS simulado (IP internas, más de 50 dominios, timeout, DNS, caché, concurrencia y fallos aislados).
- `tests/integration` (Vitest, requiere internet): expired, self-signed y wrong.host de badssl.com, más github.com.
- `tests/unit/cli.test.ts` (Vitest): tabla, Lista de ejemplo, `--json`, códigos de salida por estado, bloqueo de IP y validación compartidos con la API.
- `tests/e2e` (Playwright, API simulada): colapsar, expandir y recordar el menú, tooltip, teclado, panel móvil sin scroll horizontal, cambio de vista sin nueva consulta, agregar, duplicados, inválidos, quitar, persistencia y límite de 50.
- **Reglas de negocio agregadas en la tarea 31:**
  - `tests/e2e/mvp-rules.spec.ts` (Playwright, API simulada y reloj simulado con `page.clock`): revisión al abrir, a las 6 horas (no a las 5 h 59 min) y con "Revisar ahora"; columnas y orden de la Lista; orden del jardín; nombres largos; archivo de más de 100 KB.
  - `tests/unit/handshake-only.test.ts` (Vitest): contra un servidor TLS local con un certificado autofirmado de prueba, el Verificador lee el certificado y cierra sin enviar ningún byte después del handshake (9.3).
  - `tests/unit/dev-port.test.ts` (Vitest): con un puerto ocupado, `scripts/dev.mjs` termina con código 1 y muestra las dos formas de usar otro (1.4).
- **Límites (Req 4.15):** pruebas unitarias que cambian cada límite con `vi.mock('@/lib/config/limits')` y comprueban que cambia el comportamiento sin tocar otro código.
  - Con `LIST_DOMAIN_LIMIT` en 3, `planAdd` deja de agregar en el cuarto dominio.
  - Con `REQUEST_DOMAIN_LIMIT` en 2, `handleCheckRequest` rechaza 3 dominios, el comando de terminal termina con 2 y `requestCheck` manda 5 dominios en 3 tandas.
- **`planAdd` (Vitest):**
  - Repetidos dentro de la entrada y contra Mi lista.
  - Inválidos.
  - Justo en el límite y uno por encima.
  - Archivo vacío.
  - El orden de los agregados.
- **Tandas (Vitest, `fetch` simulado):**
  - Los resultados llegan en orden.
  - Una tanda que falla no borra las demás.
- **Vista previa y resumen (Playwright):**
  - Confirmar.
  - Cancelar y Esc (Mi lista igual).
  - Archivo sin dominios válidos (sin botón de importar).
  - Archivo vacío.
  - Archivo que supera el límite (vista previa con "sin espacio", y después error con la cantidad).
  - Doble clic en "Importar".
  - Lista llena (campo y botón desactivados, con el aviso informativo).
  - Resumen con listas desplegables.
  - Cambio de idioma con el resumen abierto.
