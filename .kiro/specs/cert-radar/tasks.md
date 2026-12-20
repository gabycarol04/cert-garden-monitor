# Implementation Plan — Cert Radar

## Reglas para todas las tareas

- **Terminar una tarea** significa que pasan `npm run lint` y `npm test`, también `npm run test:e2e` si la tarea toca la interfaz, y `npm run test:integration` si toca el Verificador del jardín (`tech.md` regla 6). Las pruebas del jardín (MVP) tienen que seguir pasando sin cambios.
- Cada prueba nueva menciona en su nombre el requisito que verifica, por ejemplo `Req 7.3: puntaje 70 es sospechoso` (`tech.md` regla 5).
- Las pruebas nunca usan la Fuente CT real (Req 2.5).
- **Pesos congelados:** ninguna tarea cambia `weights.ts`, las palabras de engaño ni las reglas de las señales sin aprobación de la dueña del proyecto (Req 12.16). Si una prueba de detección falla, la tarea se detiene y reporta los fallos.
- **Documentación viva (steering `docs.md`):** cada tarea que agrega o cambia un componente, una ruta, un flujo, un formato de datos o un almacenamiento actualiza `docs/arquitectura.md` en la misma tarea, con un cambio mínimo (diagrama y texto juntos, y la línea "Última actualización"). La tarea 24 hace la revisión completa final.
- Al terminar cada tarea, se informa en español sencillo qué se hizo, qué requisitos cumple y cómo comprobarlo en el navegador.

## Fase 1: el Invernadero visible en el menú (primera entrega)

- [x] 1. Base del Radar: límites, tipos y reglas del proyecto
  - [x] 1.1 `src/lib/config/radar-limits.ts` con todos los límites de la sección "Límites" del diseño. `RADAR_MAX_SESSIONS`, `RADAR_MAX_GROUPS`, `RADAR_SESSIONS_PER_IP_PER_MIN` y `RADAR_DEMO_RATE` se pueden cambiar con una variable de entorno; si el valor no es un entero positivo, se usa el de por defecto.
    - Prueba: `tests/unit/radar-limits.test.ts` (valores por defecto, variable válida y variable inválida).
    - _Requirements: 10.8, 10.11, 10.12, 10.16, 2.1_
  - [x] 1.2 `src/types/radar.ts`: `RadarEvent`, `EventSummary`, `Finding`, `Reason`, `Counters` (incluido `capacityDroppedSinceOpen`), `SourceStatus`, los mensajes SSE y los cuerpos de las peticiones.
    - _Requirements: 1.8, 4.1, 7.5, 10.22_
  - [x] 1.3 `eslint.config.mjs`: agregar `@/lib/radar` y `@/lib/radar/*` **al mismo** bloque `no-restricted-imports` que protege `lib/checker`.
    - Prueba: `tests/unit/radar-eslint.test.ts`, que usa la API de ESLint sobre un componente de ejemplo y comprueba que importar `@/lib/radar` **y** `@/lib/checker` siguen dando error.
    - _Requirements: `structure.md`_
  - [x] 1.4 `playwright.config.ts` y `vitest.config.ts`: `CT_SOURCE_URL` vacía y, en Playwright, `RADAR_SESSIONS_PER_IP_PER_MIN=1000`.
    - _Requirements: 2.5_
  - [x] 1.5 Steering: `structure.md` (carpetas `lib/radar`, `lib/radar-shared`, `components/radar`, `data/radar`, `tests/fixtures/radar`, `tests/perf` y los scripts nuevos) y `tech.md` (SSE para el Radar, dependencias `tldts` y `ws`, comandos nuevos).

- [x] 2. Archivo grabado del Modo demo
  - `scripts/generate-demo-events.ts` y el comando `npm run radar:demo-data`, con semilla fija. Genera `data/radar/demo-events.jsonl` con:
    - al menos 1.000 Eventos legítimos, con nombres inventados (`.example`) o reales de la Lista de ejemplo del MVP;
    - al menos 10 imitaciones por cada señal de la (a) a la (d), solo en `.example` o `.test`;
    - Emisiones inesperadas para `github.com`, `wikipedia.org` y sus subdominios, algunas parecidas a una marca;
    - Eventos con 1.000 dominios en el SAN, uno de ellos con un dominio sospechoso;
    - Eventos con HTML y scripts en los dominios;
    - algunas líneas con formato inválido.
  - Estas imitaciones **no** son el conjunto de prueba del Requirement 12.
  - Prueba: `tests/unit/radar-demo-data.test.ts`:
    - al menos 1.000 Eventos;
    - generar dos veces da el mismo archivo;
    - todas las imitaciones terminan en `.example` o `.test`;
    - hay al menos un Evento de cada tipo.
  - _Requirements: 2.1, 2.3, 1.7, 7.6, 9.7, 12.6_

- [x] 3. Fuente demo y `RadarHub` (servidor)
  - [x] 3.1 `src/lib/radar/source/ct-source.ts` (interfaz y `createSource`, por ahora solo demo) y `demo-source.ts`:
    - lee el archivo una vez y emite `RADAR_DEMO_RATE` Eventos por segundo, en tandas de 50 ms;
    - vuelve a empezar al terminar;
    - usa como hora de recepción la del servidor;
    - las líneas inválidas cuentan como descartadas.
    - Prueba: `tests/unit/radar-demo-source.test.ts`, con reloj simulado.
    - _Requirements: 2.1, 1.7_
  - [x] 3.2 `src/lib/radar/hub.ts`, `session.ts` y `log.ts`:
    - una sola instancia de `RadarHub`, que arranca y detiene la fuente según haya sesiones;
    - lista circular de 1.000 Eventos;
    - muestra de 10 Eventos normales por segundo por sesión;
    - contadores globales (60 s y total) y `totalSinceOpen`;
    - `counters` cada 1 s y latido cada 15 s;
    - un logger que solo acepta cifras.
    - Prueba: `tests/unit/radar-hub.test.ts` (parte 1):
      - la muestra no pasa de 10 por segundo con 500 Eventos por segundo;
      - los contadores cuentan todo;
      - la lista no pasa de 1.000;
      - tras cerrar la sesión no quedan listas ni Hallazgos en memoria;
      - los logs capturados no contienen marcas ni dominios.
    - _Requirements: 4.2, 4.6, 10.6, 10.7, 10.9, 11.6, 12.8 (listas)_

- [x] 4. Sesiones, cookie y stream SSE
  - [x] 4.1 `src/lib/radar-shared/initial-mode.ts` (`initialMode`) y `src/lib/radar/session-cookie.ts`.
    - Pruebas: `tests/unit/radar-mode.test.ts` (las cuatro filas de "Elección del modo") y `tests/unit/radar-cookie.test.ts`.
    - _Requirements: 2.9, 10.9_
  - [x] 4.2 Rutas:
    - `POST /api/radar/session`: valida el cuerpo, responde 413 con más de 384 KB, y devuelve 201 con `sessionId`, `mode` y `liveAvailable`, más la cookie;
    - `DELETE /api/radar/session/[id]`;
    - `POST /api/radar/session/[id]/ping`: renueva la cookie;
    - `GET /api/radar/session/[id]/stream`: envía `ready`, `status`, `sample`, `counters` y el latido, con las cabeceras del diseño.
    - La sesión se descarta si no se adjunta un stream en 10 s y cuando se cierra el stream.
    - Comprobar que Next.js no comprime ni acumula el stream ("Riesgos", punto 3).
    - Prueba: `tests/unit/radar-session-api.test.ts`:
      - 201 con la cookie;
      - 413;
      - 404 sin la cookie o con la de otra sesión;
      - descarte a los 10 s sin stream;
      - el secreto nunca aparece en una URL ni en un cuerpo de respuesta.
    - _Requirements: 1.8, 2.6, 10.9, 10.15, 11.6_

- [x] 5. Cliente del Radar en el navegador
  - `src/lib/client/radar-client.ts` y `components/radar/RadarProvider.tsx`:
    - crea la sesión y abre el `EventSource`;
    - el ping lo dispara la llegada de `counters` cada 20 s, con un `setInterval` de respaldo;
    - envía `DELETE` con `keepalive` en `pagehide` y al salir de la vista;
    - si se corta, reconecta con 1, 2, 4, 8, 16 y luego 30 s, creando una sesión nueva. El reemplazo con `replace` llega en la tarea 20;
    - muestra "Reconectando" y avisa que los Hallazgos de ese intervalo no se recuperan.
  - Prueba: `tests/unit/radar-client.test.ts`, con `EventSource` y `fetch` simulados y reloj simulado: secuencia de esperas, ping cada 20 s con los mensajes y `DELETE` en `pagehide`.
  - _Requirements: 1.9, 10.14 (lado del navegador)_

- [x] 6. Vista Radar en el menú, en Modo demo (reabierta por la revisión de UI/UX del 2026-12-13: falta 6.7)
  - [x] 6.1 Cambios en el jardín:
    - `views.ts` con la entrada `/radar` y `titleKey`;
    - `TopBar` usa el título "Radar del jardín";
    - bloque `radar`, `nav.radar` y `nav.radarTitle` en `es.ts` y `en.ts`;
    - `requirements.md` del MVP (2.7, 3.7 y 14);
    - una prueba del orden de las 5 opciones del menú (quedó en `tests/e2e/radar.spec.ts`, junto con las demás del Radar).
    - _Requirements: 3.1, 3.3, 13.1, 15.1, 15.2_
  - [x] 6.2 `src/app/radar/page.tsx`, `RadarView`, `RadarNotices`, `ConnectionStatus` y `src/lib/storage/radar-store.ts`:
    - el orden de arriba hacia abajo del 3.2;
    - el aviso de uso responsable;
    - el aviso de una línea del Modo demo, con cómo configurar `CT_SOURCE_URL`;
    - la etiqueta "Invernadero (modo demo)", con la hora del último Evento real si lo hubo;
    - la explicación de la primera visita, que se puede cerrar y se recuerda en `cgm.radar.introDismissed`.
    - _Requirements: 1.5, 2.2, 2.6, 3.2, 3.4, 10.4, 15.9 (aviso)_
  - [x] 6.3 `EventFeed` y `EventRow`:
    - cada fila con hora local `HH:MM:SS`, dominio principal, "+N" y emisor;
    - filas nuevas arriba, como máximo 200;
    - "Pausar" y "Reanudar", y pausa mientras el cursor está encima;
    - sin animación con `prefers-reduced-motion`;
    - todo como texto;
    - navegación con ↑ y ↓.
    - _Requirements: 4.1, 4.3, 4.4, 4.5, 4.10, 10.3, 11.3_
  - [x] 6.4 `RadarCounters`, `SeedStrip` y `MetaphorTerm`:
    - contadores de semillas con los nombres de la metáfora;
    - franja decorativa oculta para lectores de pantalla y quieta con movimiento reducido;
    - tooltip en cada término, con el cursor y con el teclado;
    - mismo estilo que las plantas, ancho completo, móvil y modo oscuro.
    - _Requirements: 4.6, 11.5, 13.5, 15.3–15.7_
  - [x] 6.5 Pruebas end-to-end, en `tests/e2e/radar.spec.ts` (parte 1):
    - el menú, la URL y el título;
    - el menú colapsado y en móvil;
    - los avisos y la etiqueta del Modo demo;
    - llegan filas, y no pasan de 200;
    - pausa, reanudación y pausa con el cursor;
    - la explicación de la primera visita no vuelve a aparecer;
    - un Evento con HTML se ve como texto;
    - cambio de idioma sin cortar la conexión;
    - contraste en claro y oscuro;
    - movimiento reducido;
    - tooltips con el teclado.
    - _Requirements: 3.1–3.4, 4.3–4.5, 10.3, 12.5 (pausa), 12.6, 13.1, 15.3, 15.5_
  - [x] 6.6 Actualizar `docs/arquitectura.md` con el Radar (vista, rutas, `RadarHub`, SSE y cookie).
  - [x] 6.7 Ajustes de la revisión de UI/UX del 2026-12-13:
    - `views.ts` con `hideGardenStatus: true` en el Radar, y `TopBar` sin la hora de la última revisión ni "Revisar ahora" en esa vista. Actualizar la prueba del MVP que mira la última revisión si hace falta;
    - `RadarCounters` en una cuadrícula de 2 × 2 por debajo de 640 px;
    - `SeedStrip` con semillas que representan grupos de Eventos (mínimo 4 cruzando, tamaño de grupo 1, 5, 25 o 100) y velocidad según el ritmo, con la fórmula del diseño.
    - Pruebas:
      - unitaria de la franja: cantidad de semillas y tamaño de grupo a 1, 20 y 500 Eventos por segundo, y duración de 14 s a 6 s;
      - end-to-end: en `/radar` no aparecen "Última revisión" ni "Revisar ahora", y sí en `/jardin`; los contadores en 2 × 2 a 375 px; la franja tiene al menos 4 semillas animadas en el Modo demo.
    - _Requirements: 13.6, 13.7, 15.4; MVP 8.4_
  - **Entrega 1, cómo comprobarla:** `npm run dev`, abrir `http://localhost:3000/radar` (o "Radar" en el menú) y ver "Radar del jardín", la etiqueta "Invernadero (modo demo)", semillas que llegan y el botón "Pausar".

## Fase 2: malezas imitadoras

- [x] 7. Motor de detección (lógica pura)
  - [x] 7.1 `src/lib/radar-shared/neutralize.ts`, `watchlist.ts` e `initial-watchlist.ts`:
    - normalización de marcas;
    - Dominios oficiales convertidos a su Dominio registrado con `tldts`;
    - límites de 50 marcas y 20 Dominios oficiales por marca;
    - la Lista de vigilancia inicial con los Dominios oficiales del diseño, todavía "por verificar".
    - Pruebas: `tests/unit/radar-watchlist.test.ts` y `tests/unit/radar-neutralize.test.ts`.
    - _Requirements: 4.9, 6.1, 6.3–6.5, 6.8, 9.5_
  - [x] 7.2 `src/lib/radar/detect/prepare.ts` y `confusables.ts`:
    - CN y SAN en minúsculas, sin `*.` ni repetidos, con un tope de 1.000 dominios por Evento;
    - Dominio registrado con la sección privada de la lista;
    - etiquetas, palabras, forma canónica y esqueleto IDN.
    - _Requirements: 7.1, 7.2d, 7.6, 7.9_
  - [x] 7.3 `signals.ts`, `weights.ts` (pesos congelados) y `score.ts`. La señal (f) usa `detect/structure.ts`, que ya existe con su prueba `radar-structure.test.ts`:
    - Dominio oficial da 0;
    - suma con tope de 100;
    - (e) y (f) solo junto con alguna de (a) a (d);
    - opción D;
    - (a) en 50 o 40;
    - regla de `id`;
    - en un empate gana la primera marca de la lista;
    - motivos como códigos.
    - Pruebas: `tests/unit/radar-signals.test.ts`, `radar-score.test.ts` (69, 70 y 71, y los ejemplos del diseño) y `radar-no-network.test.ts`. Esta última también comprueba que `lib/radar` no hace `fetch` ni abre conexiones fuera de la Fuente CT, así que no envía reportes a terceros.
    - _Requirements: 7.1–7.5, 7.8, 7.9, 10.1, 10.5, 12.1, 13.2_
  - [x] 7.4 Cambios aprobados el 2026-12-13 (después de la validación v1), hechos el mismo día:
    - (c) con un solo peso de 60, que no marca un dominio por sí solo, y sin sumar junto con (b) por el mismo cambio de letra;
    - (a) reducido (40) solo cuando el dominio no tiene ninguna palabra de engaño;
    - palabras de engaño pegadas a otras palabras y por su raíz, más `online`, `auth` y `portal` (26 en total);
    - Lista de excepciones en `src/lib/radar/detect/exceptions.ts`, aplicada en `prepare.ts` a las señales (a), (b) y (c).
    - Pruebas: `radar-score.test.ts` (pesos congelados y "reglas del 2026-12-13") y `radar-signals.test.ts`. El Modo demo pasa de 63 a 57 malezas por vuelta (`radar-weeds.test.ts`).
    - _Requirements: 7.2a, 7.2c, 7.2e, 7.11, 12.16_

- [x] 8. Malezas imitadoras en el Radar
  - [x] 8.1 En `RadarHub`:
    - grupos por la huella de marcas y Dominios oficiales;
    - el puntaje se calcula una vez por grupo y cada sesión aplica su umbral, por ahora 70 o el guardado;
    - mensaje `finding`, fuera del cupo de la muestra;
    - hasta 500 Hallazgos por sesión, cada uno con hasta 100 dominios.
    - El navegador envía la Lista de vigilancia guardada, o la inicial.
    - Prueba: `radar-hub.test.ts` (parte 2): dos sesiones con listas distintas reciben solo sus Hallazgos, y los Hallazgos no ocupan el cupo de la muestra.
    - _Requirements: 4.2, 7.10, 10.6, 12.9_
  - [x] 8.2 Interfaz:
    - la fila con tono `fuchsia`, el ícono de alerta, "Maleza imitadora" y "Parecida a <marca>";
    - todos los dominios del Evento neutralizados y sin enlace;
    - la opción `neutralized` en `DomainName`, que corta después de `[.]`, y `NeutralizedName`;
    - el contador de malezas;
    - `FindingsAnnouncer`, que anuncia como máximo un Hallazgo cada 10 s.
    - Pruebas:
      - prueba unitaria de `DomainName` con `neutralized`. Las del MVP siguen igual;
      - end-to-end: la etiqueta, los dominios neutralizados que no son enlaces, el contraste y el ícono en claro y oscuro, y el anuncio.
    - _Requirements: 4.6, 4.8, 4.9, 7.7, 10.2, 11.4, 13.3, 13.4, 15.8_

- [x] 9. Verificación de los Dominios oficiales en RDAP (tarea propia). Hecha el 2026-12-13: 28 verificados y 17 quitados (tabla en el diseño)
  - Para cada dominio de la tabla del diseño:
    - consultar RDAP desde la máquina de desarrollo, nunca desde el Radar;
    - buscar el documento oficial de la empresa;
    - anotar la fecha, la fuente y el estado ("Verificado" o "Quitado").
  - Quitar de `initial-watchlist.ts` los que no se confirmen, y actualizar la tabla del diseño.
  - Prueba: `tests/unit/radar-officials.test.ts`: cada Dominio oficial, y un subdominio de cada uno, da 0 contra todas las marcas de la lista.
  - Si quitar un dominio hace fallar alguna prueba de detección, detenerse y reportar.
  - _Requirements: 7.4, 12.2 (Dominios oficiales)_

- [x] 10. Conjunto de ajuste congelado (2026-12-13): 48 de 50 imitaciones, 2 de 50 legítimos y 0 oficiales
  - `tests/fixtures/radar/dataset-tuning.json`:
    - las 50 imitaciones del borrador;
    - los 15 legítimos difíciles;
    - los 10 legítimos inventados, con `"invented": true`;
    - 25 legítimos generales más, confirmados con RDAP;
    - los Dominios oficiales verificados, con un subdominio de cada uno.
  - Prueba: `tests/unit/radar-dataset.test.ts`, con las metas del 12.2 y del 12.15. Imprime las tasas y los fallos aunque pase.
  - Si no se cumplen las metas, **detenerse y reportar** los dominios. No se ajustan los pesos.
  - Ampliado el 2026-12-13: 10 imitaciones con la marca pegada a otra palabra y 5 legítimos reales a una letra de una marca, confirmados con RDAP. Resultado con las reglas de la tarea 7.4 y las metas nuevas (85 % y 5 %): 52 de 60 imitaciones (meta 51), 2 de 55 legítimos (meta 2) y 0 oficiales.
  - _Requirements: 12.2, 12.15_

- [x] 11. Preparación del conjunto de validación (se detiene para la dueña del proyecto). Hecha el 2026-12-13: falta que la dueña del proyecto complete el archivo
  - Preparar, **sin escribir ningún dominio**:
    - `tests/fixtures/radar/dataset-validation.json` vacío, con el formato del diseño;
    - `tests/fixtures/radar/VALIDACION.md` con las instrucciones: 25 imitaciones (al menos 5 por cada señal de la (a) a la (d), con su marca, solo en `.example` o `.test`, mezcla de "puras" y combinadas), 25 legítimos generales (con plurales y nombres parecidos a una marca) y ningún dominio repetido del conjunto de ajuste;
    - `scripts/radar-validation.ts`, con `npm run radar:validation-check` (formato, cantidades, repetidos y terminaciones, sin calcular puntajes) y `npm run radar:validation-hash -- --reason "<motivo>"`;
    - `tests/unit/radar-validation.test.ts`, que queda pendiente (`skip`) con el mensaje "Falta completar el conjunto de validación" mientras el archivo esté vacío.
  - Pruebas: `tests/unit/radar-validation-script.test.ts`:
    - `validation-check` detecta un repetido, una terminación no permitida y una cantidad insuficiente;
    - `validation-hash` se niega a correr sin `--reason`.
  - **Detenerse** y pedir a la dueña del proyecto que complete el archivo, o que lo genere con otra herramienta que no conozca los pesos.
  - 2026-12-13: la v1 (`dataset-validation.json`) quedó contaminada por los cambios de la tarea 7.4 y se conserva solo como registro. Se preparó `tests/fixtures/radar/dataset-validation-v2.json`, vacío y con el mismo formato. `radar:validation-check` y `radar-validation.test.ts` usan la v2, y el chequeo rechaza también los dominios de la v1.
  - _Requirements: 12.14, 12.16_

- [x] 12. Prueba del conjunto de validación v2. Hecha el 2026-12-13: 17 de 25 imitaciones y 0 de 25 legítimos, aceptado como resultado conocido (detección conservadora)
  - Correr `npm run radar:validation-check` sobre `tests/fixtures/radar/dataset-validation-v2.json`. Generar la huella (`dataset-validation-v2.sha256`) con `npm run radar:validation-hash -- --reason "Primera versión de la v2"`, en un commit propio que empiece con `test(radar): actualizar conjunto de validación` (sección "Candado" del diseño).
  - Correr `radar-validation.test.ts` con las metas del 12.15 (85 % y 5 %). Si falla, mostrar la tabla de dominios que fallaron y **detenerse**: no se ajustan pesos ni se cambia el conjunto sin aprobación.
  - Las demás tareas no dependen de esta y pueden avanzar mientras tanto.
  - Resultado: no cumple la meta de detección (22 de 25). La dueña del proyecto lo aprobó como resultado conocido: los 8 dominios y sus causas están en el diseño ("Resultado conocido de la validación v2"), y `radar-validation.test.ts` falla solo si empeora respecto a esa línea base (12.17). La mejora queda en el roadmap del README, con una validación v3 nueva.
  - _Requirements: 12.15, 12.16, 12.17_

## Fase 3: brotes en tu terreno

- [x] 13. Brotes en tu terreno
  - [x] 13.1 `src/lib/radar/detect/emission.ts`:
    - Mi lista, o la Lista de ejemplo (`EXAMPLE_DOMAINS`) si está vacía;
    - comparación sin el puerto;
    - comodines y subdominios;
    - regla de prioridad: si es un brote, no se calcula la sospecha.
    - Prueba: `tests/unit/radar-emission.test.ts`, con Eventos del Modo demo.
    - _Requirements: 8.1, 8.7, 12.4, 12.7_
  - [x] 13.2 Enviar Mi lista (`cgm.domains`) en el `POST`, y con `PUT` cada vez que cambie, también desde otra pestaña. El servidor la valida con `parseTarget` y `LIST_DOMAIN_LIMIT`.
    - Prueba: listas inválidas dan 400 y no se abre la sesión.
    - _Requirements: 10.9, 10.10_
  - [x] 13.3 Interfaz. Colores según la sección "Colores" del diseño (cambiados el 2026-12-13):
    - brotes en celeste (`sky`) con borde **punteado**; malezas pasan de fucsia a ámbar (`amber`) con borde **continuo**, en `EventRow`, en la franja y en el resto del Radar;
    - el aviso de uso responsable deja el fondo ámbar (`stone` con borde `amber-600`), para no confundirse con una fila de maleza;
    - `tests/unit/radar-colors.test.ts`: recalcula, con los valores de `tailwindcss/theme.css`, la diferencia CIEDE2000 entre ámbar y celeste con visión normal, protanopía, deuteranopía y tritanopía, en claro y oscuro: al menos 8 en fondos y 30 en bordes y etiquetas (13.3);
    - end-to-end: contraste de las filas de maleza y de brote en claro y oscuro, y bordes distintos (`border-style` continuo y punteado).
    - la fila con tono `sky`, el ícono `Sprout` y "Brote en tu terreno";
    - el contador de brotes;
    - `EmissionToast`, que agrupa "N brotes nuevos en tu terreno" y no tapa el menú;
    - `cgm.radar.emissions`, con las últimas 50;
    - "Esperada" y el historial de brotes (`SproutHistory`, debajo del flujo);
    - el indicador del menú, con su nombre accesible, también con el menú colapsado;
    - "Marcar todas como revisadas".
    - Pruebas:
      - unitaria: el tope de 50 y la más antigua se descarta;
      - end-to-end: un brote de `github.com` desde la Lista de ejemplo, la notificación agrupada, el indicador visible desde otra vista y su nombre accesible, "Esperada" y el contraste.
    - _Requirements: 4.6, 4.7, 4.8, 4.11, 8.2, 8.4–8.6, 13.3, 15.4, 15.8_

## Fase 4: filtros y búsqueda

- [x] 14. Filtros en el navegador
  - "Solo hallazgos", que se recuerda en `cgm.radar.onlyFindings`. Filtro de emisor. Indicador de filtros activos y "Limpiar filtros". Los contadores no cambian al filtrar. Todo se puede usar con teclado.
  - Prueba end-to-end: cada filtro, recargar conserva "Solo hallazgos" y olvida el emisor, y los contadores no cambian.
  - _Requirements: 5.2–5.6, 11.3, 12.5 (filtros)_

- [x] 15. Búsqueda en el servidor
  - `PUT /api/radar/session/[id]/search`:
    - valida de 3 a 100 caracteres;
    - busca como texto literal, sin distinguir mayúsculas y sin `RegExp`;
    - envía `match` como máximo 20 por segundo;
    - cuenta el último minuto en 60 casilleros;
    - al cambiar o borrar la búsqueda, se descarta la anterior.
  - En el navegador:
    - espera 300 ms sin escribir;
    - con menos de 3 caracteres no envía nada y muestra "Escribe al menos 3 caracteres para buscar";
    - muestra el contador del último minuto y aclara que el flujo muestra solo una muestra.
  - Pruebas:
    - `tests/unit/radar-matches.test.ts`;
    - `radar-hub.test.ts` (parte 3): búsqueda literal con `.*`, `(a+)+$`, `[`, `\` y `paypa1.`; `(a+)+$` responde sin demora; privacidad de la búsqueda;
    - end-to-end: búsqueda de 1 y 2 caracteres.
  - _Requirements: 5.1, 5.7–5.10, 10.9, 10.10, 12.8, 12.11–12.13_

## Fase 5: detalle

- [x] 16. Detalle de un Evento
  - **Punycode (4.12, de la revisión de UI/UX del 2026-12-13):**
    - el servidor agrega `displayDomain` a cada maleza, con las etiquetas `xn--` traducidas con `domainToUnicode`;
    - en el flujo, una maleza con punycode muestra `displayDomain` neutralizado y la etiqueta "Usa letras de otro alfabeto", nunca la forma `xn--`;
    - en el detalle se muestran las dos formas neutralizadas, con el enlace a crt.sh y "Copiar" sobre la forma `xn--`;
    - pruebas: unitaria de `displayDomain` (con y sin punycode, y con un punycode inválido, que se muestra tal cual); end-to-end de la fila y del detalle.
  - `GET /api/radar/session/[id]/event/[eventId]` (410 si ya salió de memoria) y `EventDetail`:
    - pausa el flujo y, al cerrar, lo reanuda si no estaba pausado;
    - muestra todos los dominios, el emisor, las fechas, el log y la hora;
    - en una maleza, el puntaje, la marca y los motivos traducidos;
    - el enlace a crt.sh, con el dominio codificado;
    - "Copiar" copia el dominio neutralizado;
    - en un brote, la explicación de por qué podría ser normal o preocupante;
    - abrir el detalle de un brote lo marca como revisado;
    - "Enter" abre el detalle.
  - Casos sin memoria:
    - un Evento normal que ya salió: aviso y enlace;
    - un Hallazgo con más de 100 dominios: "Se muestran 100 de N";
    - falla de red: el aviso con "Reintentar".
  - Pruebas:
    - unitaria de la ruta: 200, 410 y 404 sin la cookie;
    - end-to-end: detalle, "Copiar", Evento sin memoria (con `page.route` devolviendo 410) y Hallazgo con 1.000 dominios.
  - _Requirements: 4.12, 8.3, 8.6, 9.1–9.7, 11.3, 12.5 (detalle)_

## Fase 6: flores protegidas

- [x] 17. Panel "Flores protegidas"
  - Comportamiento:
    - agregar, editar y quitar marcas;
    - aviso si la marca ya está, y el límite de 50 con su motivo;
    - Dominios oficiales, cargando `tldts` con `import()` solo al abrir el panel;
    - sugerir como oficiales los dominios de Mi lista que contienen la marca, y marcarlos solo si el usuario confirma;
    - aviso de lista vacía con "Restaurar lista inicial";
    - control del umbral, de 50 a 95 de 5 en 5, que se recuerda (un valor inválido da 70);
    - `PUT` de la lista y del umbral;
    - las filas ya marcadas conservan su marca.
  - Pruebas:
    - unitaria: lectura de `cgm.radar.watchlist` y `cgm.radar.threshold` con datos dañados;
    - end-to-end: agregar con y sin Dominios oficiales, duplicado, límite, sugerencia confirmada y rechazada, umbral, lista vacía y restaurar.
  - _Requirements: 6.1–6.11, 7.3, 10.10, 12.5 (Lista de vigilancia)_

## Fase 7: exportación

- [x] 18. Exportar hallazgos (CSV)
  - `src/lib/client/radar-csv.ts`:
    - reutiliza `csvCell` y el BOM UTF-8 del MVP;
    - incluye los últimos 500 Hallazgos y las Emisiones guardadas, sin repetidos;
    - columnas con los términos técnicos y en el idioma elegido;
    - malezas neutralizadas y brotes con el dominio original;
    - escapa los valores que empiezan con `=`, `+`, `-` o `@`.
  - Botón "Exportar hallazgos (CSV)".
  - Pruebas:
    - unitaria `tests/unit/radar-csv.test.ts`: tildes y eñes, escape, sin repetidos y neutralización;
    - end-to-end: descarga.
  - _Requirements: 14.1–14.3, 15.9_

## Fase 8: adaptador CertStream

- [x] 19. Fuente CT en vivo
  - [x] 19.1 `src/lib/radar/source/certstream-source.ts`, con `ws`:
    - lee los mensajes `certificate_update` y los campos del diseño;
    - descarta latidos y mensajes inválidos;
    - envía un ping cada 30 s;
    - reintenta con 1, 2, 4, 8, 16 y 30 s;
    - 60 s de silencio cuenta como conexión perdida;
    - a los 30 s sin conectar avisa "no disponible";
    - se cierra a los 30 s sin sesiones en vivo.
    - `createSource` lee `CT_SOURCE_URL`.
    - Prueba: `tests/unit/radar-source.test.ts`, con un servidor WebSocket falso en `127.0.0.1` y relojes simulados.
    - _Requirements: 1.1–1.7, 2.4, 12.3_
  - [x] 19.2 Modo por sesión:
    - `RadarHub` con una sola instancia de cada fuente;
    - `status` y `lastLiveEventAt`;
    - "En vivo" y "Reconectando";
    - ofrecer el Modo demo después de 30 s sin la fuente, y volver a "En vivo" cuando vuelve;
    - selector de modo (solo si hay Fuente CT), que se recuerda en `cgm.radar.mode` y no cambia las pestañas ya abiertas.
    - Pruebas:
      - `radar-hub.test.ts` (parte 4): dos sesiones en modos distintos con una fuente falsa;
      - end-to-end con un stream simulado con `page.route` (`liveAvailable: true`): selector, recordar el modo y los ofrecimientos.
    - _Requirements: 1.5, 2.4, 2.7, 2.8, 2.9_
  - [x] 19.3 README: cómo apuntar `CT_SOURCE_URL` a un `certstream-server-go` propio. Probarlo a mano es opcional: no es necesario para terminar la tarea. Hecho el 2026-12-13, con la configuración mínima en `docs/certstream-server.yaml`. El comando de Docker no se probó (no hay Docker en el entorno de desarrollo del agente); la conexión del Radar con una fuente falsa en `127.0.0.1` sí se probó contra el servidor de producción.

## Fase 9: límites de capacidad

- [x] 20. Límites de capacidad
  - [x] 20.1 Máximo de sesiones y de configuraciones:
    - respuestas 429 con su `reason`;
    - `initialAvailable`;
    - `PUT` de la lista con los grupos llenos: el servidor conserva la lista anterior, y el navegador muestra "El radar está lleno: tus flores protegidas nuevas se guardaron…" con "Reintentar".
    - _Requirements: 10.11, 10.12, 10.13_
  - [x] 20.2 Sesiones sin señal:
    - expiración a los 60 s sin ping y limpieza cada 10 s;
    - `POST /api/radar/session/[id]/replace`, que comprueba la cookie;
    - el cliente usa `replace` al reconectar.
    - _Requirements: 1.9, 10.14, 10.15_
  - [x] 20.3 Cupo por IP, con `RADAR_TRUST_PROXY` y `Retry-After`. Solo cuentan las sesiones creadas. Muestra "Demasiadas conexiones seguidas. Vuelve a intentarlo en N segundos".
    - _Requirements: 10.16_
  - [x] 20.4 Aviso de radar lleno: el texto, "Reintentar", que no reintenta solo, el enlace a `/guia#radar-lleno` y "Usar la lista inicial" cuando corresponde. Nunca ofrece el Modo demo. En la Guía, el apartado `id="radar-lleno"`.
    - _Requirements: 3.5 (apartado), 10.11, 10.12, 10.18 (aviso)_
  - Pruebas:
    - `tests/unit/radar-capacity.test.ts` (parte 1): máximos, umbral sin grupo propio, `PUT` con los grupos llenos, 59 y 60 s, `replace` con y sin el secreto, y el séptimo intento de un minuto;
    - end-to-end: el aviso de radar lleno, con `page.route` devolviendo 429, sin el Modo demo y con el enlace a la Guía.

## Fase 10: pestañas ocultas

- [x] 21. Pestañas ocultas
  - `src/lib/client/radar-visibility.ts` (`visibilityAction`, una función pura que recibe el reloj):
    - a los 5 minutos oculta, cierra la conexión, revisándolo al llegar `counters`;
    - al volver a verse, reconecta sola, también si el navegador cortó el stream;
    - el aviso de 5 s en una región `aria-live`, en lugar del aviso del 1.9;
    - si recibe 429 al volver, muestra el aviso que corresponde y no reintenta sola.
  - Pruebas:
    - `tests/unit/radar-visibility.test.ts`: 4 min 59 s, 5 min, volver, stream cortado y 429;
    - end-to-end con `page.clock` y un `visibilitychange` simulado.
  - _Requirements: 10.19, 10.20_

## Fase 11: modo degradado

- [x] 22. Modo degradado y descartes por capacidad
  - `src/lib/radar/load.ts`:
    - nivel 1 con 70 % de carga y nivel 2 con 85 %, durante 3 s, y salida tras 10 s por debajo;
    - un texto para cada nivel;
    - con 95 %, rechazo de sesiones nuevas, con el aviso de radar lleno y la línea de log con cifras;
    - lector lento: solo a esa sesión se le pausan la muestra y las coincidencias, y sus Hallazgos se encolan hasta 500;
    - cola de entrada de 1.000: lo que no cabe se descarta, se cuenta y se escribe en el log una vez por minuto;
    - "N semillas sin analizar por saturación", solo si es mayor que 0.
  - Pruebas:
    - `radar-capacity.test.ts` (parte 2): ningún Evento que entra a la cola queda sin analizar, los Hallazgos siguen llegando en cada nivel, rechazo y log, descartes y log por minuto, y lector lento;
    - end-to-end: el contador oculto con 0 y visible con un valor simulado, y el aviso de cada nivel.
  - _Requirements: 10.17, 10.18, 10.21, 10.22_

- [x] 23. Pruebas de rendimiento (`npm run test:perf`)
  - `playwright.perf.config.ts` (puerto 3200, `RADAR_DEMO_RATE=500`) y `tests/perf/*.perf.ts`:
    - 7.6, con 10 sesiones en 10 grupos distintos de 50 marcas;
    - 11.1, con respuesta en menos de 100 ms en 19 de 20 intentos;
    - 11.2, con 30 minutos a 20 Eventos por segundo;
    - en las tres, `capacityDropped` en 0.
  - No forman parte de `npm test`, `npm run test:integration` ni `npm run test:e2e`. Si alguna falla, detenerse y reportar las cifras.
  - _Requirements: 7.6, 11.1, 11.2, 12.10_

## Cierre

- [x] 24. Documentación, Guía, README y capturas
  - [x] 24.1 Revisión completa de `docs/arquitectura.md` contra el código real: diagramas y texto juntos, y la línea "Última actualización".
  - [x] 24.2 Sección "Radar del jardín" de la Guía, completa en español e inglés:
    - qué es Certificate Transparency;
    - qué significa cada color;
    - cada término de la metáfora con su término técnico;
    - qué es un brote;
    - cada señal con un ejemplo neutralizado;
    - el apartado de radar lleno.
    - Prueba end-to-end de la sección.
    - _Requirements: 3.5, 13.1, 15.9_
  - [x] 24.3 README:
    - cómo abrir el Radar y qué significa cada color;
    - Modo demo y `CT_SOURCE_URL`;
    - los comandos `test:perf`, `radar:demo-data` y `radar:validation-*`;
    - las limitaciones conocidas: cookies en Safari en local si se confirmó, marcas de 5 letras al final de una palabra con guiones, y la tabla de confundibles parcial.
  - [x] 24.4 Capturas: agregar el Radar a `scripts/screenshots.ts` (en Modo demo, claro y oscuro) y actualizar `docs/img`.
  - [x] 24.5 Revisar que `structure.md` y `tech.md` coinciden con lo construido.

- [ ] 25. Verificación final
  - [x] 25.1 `npm run lint`, `npm test`, `npm run test:integration`, `npm run test:e2e` y `npm run test:perf` sin errores. El conjunto de validación queda probado o pendiente, según la tarea 12.
  - [x] 25.2 Skill `spec-sync` sobre cert-radar y cert-garden-monitor.
  - [ ] 25.3 Revisión manual en el navegador: escritorio, móvil, modo oscuro y solo teclado.
## Próxima iteración (registrado el 2026-12-19)
- [ ] 26. Bug: el menú del filtro "Emisor" se sale de la pantalla por la derecha
  - Qué pasa: al abrirlo, el menú se sale por el borde derecho, corta los nombres de los emisores y varios "Let's Encrypt…" se ven iguales, así que no se puede saber cuál se elige.
  - Qué debe pasar: se abre hacia la izquierda, dentro de la pantalla; muestra el nombre completo de cada emisor (con varias líneas si hace falta); y tiene desplazamiento interno cuando hay muchos.
  - Pruebas end-to-end: en escritorio y a 375 px, el menú queda dentro de la pantalla, no hay desplazamiento horizontal de la página, cada nombre se ve entero y la lista se desplaza por dentro.
  - _Requirements: 5.3, 11.5_
- [ ] 27. Auditoría de seguridad con una herramienta independiente
  - Revisar el Radar y el MVP con una herramienta o un revisor que no haya escrito el código: la cookie de sesión, las rutas de la API, la validación de entradas, el bloqueo de IPs privadas, los límites de capacidad y que no se escriban datos sensibles en los logs.
  - Registrar los hallazgos y cada corrección como una tarea propia, ligada a su requisito.
  - _Requirements: 10.1–10.16; MVP 9_
- [ ] 28. Completar la revisión manual en el navegador
  - La revisión de las tareas 25.3 de esta spec y 12.4 del MVP quedó parcial: falta terminarla en escritorio, móvil, modo oscuro y solo con el teclado.
  - Al terminar, marcar 25.3, 25 y la 12.4 del MVP, y registrar como tarea nueva cada problema que aparezca (como la 26).
  - _Requirements: 11.3, 11.5, 13; MVP 12_