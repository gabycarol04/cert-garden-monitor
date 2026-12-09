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
- Responde 400 con `{ "error": "<motivo en español>" }` si el JSON es inválido, si la lista está vacía o tiene más de 50 dominios (Req 9.2), o si algún dominio no es válido.
- Responde 413 si el cuerpo pasa de 20 KB.

`CertResult` (`src/types/cert.ts`) incluye: `domain`, `host`, `port`, `status`, `daysRemaining`, `expiredDays`, `notAfter`, `notBefore`, `issuer`, `commonName`, `san`, `issues`, `error`, `errorMessage`, `checkedAt` y `cached`.

## Módulos

| Ruta | Qué hace | Requisitos |
|---|---|---|
| `lib/health/classify.ts` | `classifyCertificate(notAfter, now)`, función pura, y orden de urgencia | 6.9, 7 |
| `lib/domains/parse.ts` | Extrae el dominio de URLs, puerto y validación. Lo usan la API y la interfaz | 4.2–4.5 |
| `lib/checker/ip-guard.ts` | `isAllowedIp` con `net.BlockList` | 9.1 |
| `lib/checker/tls-check.ts` | DNS, bloqueo de IP, `tls.connect` con SNI, lectura con `X509Certificate` | 5.2–5.6, 9.3 |
| `lib/checker/service.ts` | Límite de concurrencia (10) y caché de 1 hora | 5.7–5.9 |
| `lib/checker/handle-request.ts` | Validación del cuerpo, sin dependencias de Next.js para poder probarla | 5.1, 9.2 |
| `app/api/check/route.ts` | Route Handler (runtime Node.js) | 5.1 |
| `lib/storage/local-store.ts` | localStorage leído con `useSyncExternalStore` | 2.5, 4.9 |
| `components/GardenProvider.tsx` | Estado de las revisiones: al abrir, cada 6 horas y con "Revisar ahora" | 3.5, 4.1, 8 |
| `components/AppShell.tsx`, `Sidebar.tsx`, `TopBar.tsx` | Estructura, menú y última revisión | 2, 8.4 |
| `components/GardenView.tsx`, `ListView.tsx`, `DomainsView.tsx` | Las tres vistas | 3, 4, 6 |
| `components/plants/*` | Un SVG por estado | 6.2–6.7, 6.12 |
| `lib/client/views.ts` | Lista de vistas del menú | 3.6 |
| `lib/i18n/es.ts` | Todos los textos de la interfaz | — |
| `lib/checker/cli.ts` | Lógica del comando de terminal: argumentos, tabla, JSON y código de salida | 11 |
| `scripts/check.ts` | Punto de entrada de `npm run check` | 11 |

## Decisiones

- **Leer certificados inválidos (Req 5.4).** `tls.connect` usa `rejectUnauthorized: false` para que el handshake termine con cualquier certificado. Después se calcula cada problema: vencido, todavía no válido, autofirmado (el certificado se firma a sí mismo), dominio que no coincide (`X509Certificate.checkHost`) y emisor no reconocido (`authorizationError` de Node).
- **Solo el handshake (Req 9.3).** Se cierra el socket apenas llega `secureConnect`. Nunca se escribe en él.
- **Bloqueo de IP (Req 9.1).** Primero se resuelve el DNS con `dns.lookup`. Si **alguna** IP es interna, el dominio se rechaza. La conexión va a la IP ya validada, con `servername` igual al dominio, para que no se pueda cambiar el DNS entre la validación y la conexión. También se bloquean las IPv4 escritas como IPv6 (`::ffff:10.0.0.1`), NAT64, 6to4 y Teredo.
- **Vencido frente a días restantes (Req 7.3, 7.4 y 10.1).** Se compara el instante exacto: si `notAfter` ya pasó, el estado es ROTTEN aunque los días redondeados den 0. Un certificado vigente con otros problemas, como uno autofirmado, conserva el estado según sus días, y los problemas aparecen en el detalle.
- **"Vencido hoy".** Si venció hace menos de 24 horas, la tarjeta dice "Vencido" / "hoy", y la Lista y los reportes dicen "Vencido hoy", en lugar de "Vencido hace 0 días".
- **Timeout (Req 5.5).** Un solo límite de 10 s cubre el DNS, la conexión y el handshake. Al vencer se cierra el socket.
- **Caché (Req 5.9).** Es un `Map` en memoria del servidor que se conserva entre recargas en desarrollo. Los resultados ERROR no se guardan porque suelen ser pasajeros.
- **Cambio de vista sin volver a consultar (Req 3.5).** `AppShell` está en el layout raíz, así que permanece montado al navegar entre `/jardin`, `/lista` y `/dominios`.
- **Menú.** En pantallas de 768 px o más se muestra fijo, expandido o colapsado, y el estado se guarda en localStorage. Con menos de 768 px se abre como panel superpuesto que se cierra al elegir una opción o con Escape. El corte usa el breakpoint `md` de Tailwind, sin JavaScript.
- **Puerto ocupado (Req 1.4).** `scripts/dev.mjs` comprueba el puerto antes de arrancar y explica cómo usar otro (`PORT=3001 npm run dev`).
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

## Dependencias

Todas son del stack de `tech.md` salvo una. TLS, DNS, X.509 y bloqueo de IP usan módulos nativos de Node.

- **`tsx`** (desarrollo): ejecuta `scripts/check.ts` directamente. Node 24 puede quitar los tipos de TypeScript por su cuenta, pero no entiende los alias `@/` del proyecto ni los imports sin extensión. Sin `tsx`, el comando no podría reutilizar el mismo código que la API.

## Testing Strategy

- `tests/unit` (Vitest): umbrales con reloj fijo, incluidos 31, 30, 8 y 7 días y el paso de DRY a ROTTEN con ±1 s. También dominios, IP bloqueadas y la API con un DNS simulado (IP internas, más de 50 dominios, timeout, DNS, caché, concurrencia y fallos aislados).
- `tests/integration` (Vitest, requiere internet): expired, self-signed y wrong.host de badssl.com, más github.com.
- `tests/unit/cli.test.ts` (Vitest): tabla, Lista de ejemplo, `--json`, códigos de salida por estado, bloqueo de IP y validación compartidos con la API.
- `tests/e2e` (Playwright, API simulada): colapsar, expandir y recordar el menú, tooltip, teclado, panel móvil sin scroll horizontal, cambio de vista sin nueva consulta, agregar, duplicados, inválidos, quitar, persistencia y límite de 50.
