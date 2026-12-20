# Implementation Plan

- [x] 1. Proyecto base
  - Next.js, TypeScript estricto, Tailwind, ESLint y Prettier, Vitest y Playwright.
  - `npm run dev` con aviso si el puerto 3000 está ocupado.
  - _Requirements: 1.1–1.4, 1.6_

- [x] 2. Clasificación del estado de salud
  - `src/lib/health/classify.ts` y `tests/unit/classify.test.ts`.
  - _Requirements: 7.1–7.6, 10.1, 10.3_

- [x] 3. Normalización de dominios
  - `src/lib/domains/parse.ts` y `tests/unit/domains.test.ts`.
  - _Requirements: 4.2–4.5_

- [x] 4. Verificador y bloqueo de IP
  - `src/lib/checker/ip-guard.ts` y `tls-check.ts`.
  - _Requirements: 5.2–5.6, 9.1, 9.3_

- [x] 5. Servicio, caché y API
  - `service.ts`, `handle-request.ts` y `app/api/check/route.ts`, con `tests/unit/api.test.ts`.
  - _Requirements: 5.1, 5.7–5.9, 9.2, 10.4_

- [x] 6. Integración con badssl.com
  - `tests/integration/badssl.test.ts`.
  - _Requirements: 5.4, 10.2_

- [x] 7. Estructura, menú y estado compartido
  - `AppShell`, `Sidebar`, `TopBar`, `GardenProvider` y `local-store`.
  - _Requirements: 1.5, 2.1–2.8, 3.5, 3.6, 8.1–8.4_

- [x] 8. Vista Jardín
  - Plantas SVG por estado, detalle, orden, leyenda, animación y carga.
  - _Requirements: 3.1, 6.1–6.12_

- [x] 9. Vista Lista
  - _Requirements: 3.2, 3.3_

- [x] 10. Mis dominios
  - Agregar, quitar, errores, límite de 50, exportar e importar, y lista de ejemplo.
  - _Requirements: 3.4, 4.1–4.11_

- [x] 11. Pruebas end-to-end
  - `tests/e2e/app.spec.ts`.
  - _Requirements: 10.5_

- [x] 13. Comando de terminal
  - `src/lib/checker/cli.ts`, `scripts/check.ts` y `tests/unit/cli.test.ts`.
  - _Requirements: 11.1–11.5_

- [x] 14. Botón de colapsar solo con ícono e indicador de Next.js abajo a la derecha
  - _Requirements: 2.9, 2.10_

- [x] 15. Modo claro y oscuro
  - `ThemeToggle`, script sin parpadeo en `layout.tsx`.
  - _Requirements: 12.1–12.4_

- [x] 16. Español e inglés
  - `lib/i18n/en.ts`, `I18nProvider`, `LanguageSelect`.
  - _Requirements: 13.1–13.5_

- [x] 17. Guía de estados y jardín de muestra
  - `/guia`, `GuideView`, `sample-garden.ts`, dominio de ejemplo `no-existe.invalid`.
  - _Requirements: 14.1–14.5_

- [x] 18. Diseño de plantas y contenido
  - Margarita lila, "Expira en", tarjeta Podrida clara en modo claro, cortes de dominio después del punto, ancho completo y selector de idioma ES/EN.
  - _Requirements: 6.2, 15.1–15.6_

- [x] 19. Importar .txt con ayuda, exportar lista, reporte CSV y PDF
  - `ReportButtons`, `report.ts`.
  - _Requirements: 4.11, 16.1–16.8_

- [x] 20. Reintento ante cortes de conexión del servidor (`ECONNRESET`)
  - _Requirements: 5.2, 10.2_

- [x] 21. Tarjetas uniformes y contraste de Podrida en modo oscuro
  - `cardCaption`, `loadingCaption`, `errorsShort` (es/en), `CardBody` compartido por `PlantCard` y `LoadingCard`, fondo `#9a6672` en modo oscuro.
  - Pruebas: `tests/unit/ui-logic.test.ts` (Req 15.2, 15.8) y `tests/e2e/features.spec.ts` (Req 15.2, 15.3, 15.7, 15.8).
  - `docs/arquitectura.md` creado (steering `docs.md`).
  - _Requirements: 6.5, 6.7, 15.2, 15.3, 15.7, 15.8_

- [x] 22. Límites en un único archivo de configuración
  - [x] 22.1 Crear `src/lib/config/limits.ts` con `LIST_DOMAIN_LIMIT = 50` y `REQUEST_DOMAIN_LIMIT = 50`, y eliminar `MAX_DOMAINS` de `lib/domains/parse.ts`.
    - Usan `LIST_DOMAIN_LIMIT`: `GardenProvider`, `DomainsView` y `local-store`.
    - Usan `REQUEST_DOMAIN_LIMIT`: `handle-request` (y, a través de él, el comando de terminal) y `api-client`.
    - _Requirements: 4.15, 9.2, 11.5_
  - [x] 22.2 Calcular `MAX_BODY_BYTES` como `max(20 000, REQUEST_DOMAIN_LIMIT × 300 + 1 000)`; con 50 dominios sigue en 20 000.
    - _Requirements: 4.15, 9.2_
  - [x] 22.3 `local-store` deja de recortar Mi lista guardada al leerla: conserva todos los dominios aunque superen el límite. La lista se considera llena si tiene tantos dominios como el límite o más.
    - _Requirements: 4.8, 4.15_
  - [x] 22.4 Pruebas unitarias del Límite de Mi lista, en un archivo de prueba propio: `tests/unit/limits-list.test.ts`, con `vi.mock('@/lib/config/limits')` y `LIST_DOMAIN_LIMIT = 3`.
    - `planAdd` agrega 3 y deja el cuarto en "sin espacio".
    - Una lista guardada de 4 dominios se lee completa y se considera llena.
    - _Requirements: 4.15, 4.8, 4.14_
  - [x] 22.5 Pruebas unitarias del Límite por petición, en otro archivo de prueba propio: `tests/unit/limits-request.test.ts`, con `REQUEST_DOMAIN_LIMIT = 2`.
    - `handleCheckRequest` rechaza 3 dominios con 400 y acepta 2.
    - `runCheckCli` termina con código 2 con 3 dominios.
    - `requestCheck` envía 5 dominios en 3 peticiones (`fetch` simulado).
    - _Requirements: 4.15, 9.2, 4.16_
  - [x] 22.6 Prueba de valores por defecto: los dos límites valen 50 y la API rechaza 51 dominios.
    - _Requirements: 4.15, 9.2_

- [x] 23. Revisión en tandas
  - [x] 23.1 `requestCheck` divide la lista en tandas de `REQUEST_DOMAIN_LIMIT` dominios y las envía una tras otra. Cada tanda que termina se informa con un callback.
    - _Requirements: 4.16_
  - [x] 23.2 `GardenProvider` va actualizando las tarjetas con cada tanda y actualiza "Última revisión" una sola vez, al final.
    - Si una tanda falla, conserva los resultados de las demás, deja esos dominios con su resultado anterior y muestra el error de la barra superior.
    - _Requirements: 4.16, 8.4_
  - [x] 23.3 Pruebas unitarias con `fetch` simulado y `REQUEST_DOMAIN_LIMIT = 2`:
    - Los resultados llegan en orden.
    - Una sola tanda cuando hay 2 dominios o menos.
    - Una tanda que falla no borra las demás.
    - _Requirements: 4.16_

- [x] 24. Cálculo de qué se agrega (`planAdd`)
  - [x] 24.1 Crear `src/lib/domains/plan-add.ts` con `planAdd(text, current, limit): AddPlan`, que devuelve `toAdd`, `duplicates`, `invalid`, `overLimit` y `empty`.
    - Un dominio que se repite dentro de la entrada cuenta como repetido desde su segunda aparición.
    - _Requirements: 4.2, 4.5, 4.6, 4.14, 16.9, 16.12, glosario "Dominio repetido"_
  - [x] 24.2 `GardenProvider.addFromText` usa `planAdd`, guarda `toAdd`, revisa esos dominios de inmediato y devuelve el `AddPlan`.
    - _Requirements: 4.1, 4.12_
  - [x] 24.3 Pruebas unitarias en `tests/unit/plan-add.test.ts`:
    - Repetidos contra Mi lista.
    - Repetidos dentro de la entrada (`A.com` y `https://a.com/x`).
    - Inválidos.
    - Justo en el límite.
    - Uno por encima del límite.
    - Lista ya llena.
    - Entrada vacía y entrada con solo espacios.
    - Los agregados conservan su orden.
    - _Requirements: 4.5, 4.6, 4.13, 4.14, 16.12_

- [x] 25. Resumen de resultados y aviso de Mi lista llena
  - [x] 25.1 Componente `components/AddSummary.tsx`.
    - Muestra una línea con los números y un `<details>` cerrado por cada motivo con al menos un dominio.
    - El tipo de aviso depende del resultado: confirmación si no se omitió nada, advertencia si hubo repetidos o inválidos, y error si algún dominio no cupo por el límite. El error tiene prioridad e indica cuántos no se agregaron.
    - Cada tipo lleva su ícono y su texto.
    - El resumen guarda los datos y no el texto ya armado, así cambia de idioma al momento.
    - _Requirements: 4.5, 4.6, 4.12, 4.14_
  - [x] 25.2 En `DomainsView`, el resumen reemplaza los mensajes actuales de agregado y error.
    - _Requirements: 4.12_
  - [x] 25.3 Con Mi lista llena:
    - Desactivar el campo, el botón "Agregar" y el botón "Importar archivo .txt", sin quitarlos de la pantalla.
    - Mostrar un aviso informativo (`role="status"`, ícono `Info`) como texto visible justo antes del campo, ligado con `aria-describedby`.
    - Llegar justo al límite sin omitir nada muestra la confirmación y el aviso informativo, nunca un error.
    - _Requirements: 4.8, 4.13_
  - [x] 25.4 Textos nuevos en `es.ts` y `en.ts`: `summaryAdded`, `summaryOmitted`, `groupDuplicates`, `groupInvalid`, `groupOverLimit`, `overLimitError` y `fullInfo`. Eliminar `invalid`, `duplicate`, `overLimit`, `full` y `added`.
    - _Requirements: 4.12–4.14, 13.2_

- [x] 26. Vista previa de importación
  - [x] 26.1 Componente `components/ImportPreview.tsx`: un panel dentro de la sección "Importar" con `role="region"` y el nombre "Vista previa de <archivo>".
    - Muestra el nombre del archivo, "Se agregarán n dominios", las cantidades de cada grupo y los bloques desplegables.
    - Los bloques los dibuja un componente interno, `DomainGroups`, que comparte con `AddSummary`.
    - _Requirements: 16.9, 16.14_
  - [x] 26.2 Botones "Importar n dominio(s)" (singular si n es 1, traducido) y "Cancelar".
    - Si `toAdd` está vacío, no hay botón de importar y se explica el motivo con las cantidades, o "El archivo está vacío".
    - _Requirements: 16.10, 16.12_
  - [x] 26.3 Flujo en `DomainsView`:
    - Validar la extensión y el tamaño antes de abrir la vista previa. Si fallan, se muestra el error y la vista previa no se abre.
    - Si pasan, guardar `{ fileName, text, plan }` sin modificar Mi lista.
    - Limpiar el `<input type="file">`, para que elegir el mismo archivo otra vez funcione.
    - El cálculo se hace contra Mi lista, aunque se esté mostrando la Lista de ejemplo.
    - _Requirements: 16.2, 16.9, 16.15_
  - [x] 26.4 Confirmar:
    - Una referencia (`useRef`) y el botón desactivado evitan importar dos veces.
    - `addFromText(text)` vuelve a calcular contra Mi lista actual, guarda y revisa.
    - Se cierra la vista previa y se muestra `AddSummary` con los números finales.
    - _Requirements: 16.13, 4.1, 4.12_
  - [x] 26.5 Cancelar o Esc: cierran la vista previa sin tocar Mi lista y devuelven el foco al botón "Importar archivo .txt". Al abrirse, la vista previa recibe el foco.
    - _Requirements: 16.11, 16.14_
  - [x] 26.6 Textos nuevos en `es.ts` y `en.ts`: `previewTitle`, `previewWillAdd`, `importConfirm`, `cancel`, `previewNothing` y `previewEmpty`.
    - _Requirements: 16.9, 16.10, 16.12, 13.2_

- [x] 27. Pruebas end-to-end (`tests/e2e/import.spec.ts`, API simulada)
  - [x] 27.1 Confirmar: un archivo con 3 válidos, 1 repetido dentro del archivo, 1 ya en Mi lista y 1 inválido.
    - La vista previa muestra 3, 2 y 1, con los grupos desplegables.
    - Mi lista no cambia hasta presionar "Importar 3 dominios".
    - Después aparecen el resumen de advertencia y las 3 tarjetas en el jardín, sin duplicados.
    - _Requirements: 16.9, 16.10, 16.13, 4.12_
  - [x] 27.2 Cancelar y Esc: Mi lista (en localStorage y en pantalla) queda igual, y el foco vuelve al botón de importar.
    - _Requirements: 16.11, 16.14_
  - [x] 27.3 Archivo sin dominios válidos, y también un archivo vacío: no aparece el botón de importar, se explica el motivo y Mi lista no cambia.
    - _Requirements: 16.12_
  - [x] 27.4 Archivo que supera el límite: con 49 dominios en Mi lista, se importa un archivo con 3 válidos.
    - La vista previa muestra "Se agregarán 1" y "Sin espacio (2)".
    - Al confirmar, Mi lista llega a 50 y aparece el error "no se agregaron 2".
    - El campo y el botón de importar quedan desactivados, con el aviso informativo.
    - _Requirements: 16.9, 4.14, 4.8_
  - [x] 27.5 Doble clic en "Importar": los dominios se agregan una sola vez.
    - _Requirements: 16.13_
  - [x] 27.6 Llegar justo a 50 sin omitir nada: aparece la confirmación y el aviso informativo, sin ningún mensaje de error.
    - _Requirements: 4.13, 4.8_
  - [x] 27.7 Resumen al pegar texto en el campo, con cambio de idioma mientras está abierto.
    - _Requirements: 4.12, 13.2_
  - [x] 27.8 Actualizar las pruebas existentes que dependen de los mensajes anteriores.
    - En `app.spec.ts`: "Ya está en Mi lista", "No es un dominio válido" y "Llegaste al máximo de 50 dominios".
    - En `features.spec.ts`: la importación directa del archivo `.txt`.
    - El resto de las pruebas no cambia.
    - _Requirements: 4.5, 4.6, 4.8, 16.2_

- [x] 28. Documentación y steering
  - [x] 28.1 Actualizar `docs/arquitectura.md` (steering `docs.md`):
    - Agregar el archivo de límites, `planAdd`, `AddSummary`, `ImportPreview` y la revisión en tandas.
    - Ajustar los diagramas y el texto juntos, y la línea "Última actualización".
    - _Requirements: 4.15, 4.16, 16.9_
  - [x] 28.2 Actualizar `structure.md` con `lib/config/` y las carpetas que ya existen (`lib/client/`, `lib/i18n/`).
  - [x] 28.3 Actualizar el README si menciona el límite o la importación (no los menciona: sin cambios).

- [x] 29. Verificación
  - [x] 29.1 `npm run lint`, `npx vitest run` y `npx playwright test` sin errores.
  - [x] 29.2 Comprobar que, fuera de la vista previa y de los mensajes de resultado, la app se comporta igual: las demás pruebas end-to-end pasan sin cambios.
  - [x] 29.3 Skill `spec-sync` para confirmar que la spec y el código coinciden.

- [x] 30. Certificado sin nombre de titular
  - `readName` en `tls-check.ts` acepta un nombre vacío. Antes, `no-subject.badssl.com` daba "Error / Interno".
  - Prueba: `tests/unit/no-subject.test.ts`, con el certificado guardado en `tests/fixtures/no-subject.der`.
  - _Requirements: 5.3, 5.10_
- [x] 31. Pruebas de reglas de negocio que faltaban y ajustes de la revisión spec-sync (2026-12-19)
  - Pruebas nuevas, cada una con el número de requisito en su nombre (`tech.md` regla 5):
    - `tests/e2e/mvp-rules.spec.ts`: revisión al abrir (8.1), cada 6 horas con reloj simulado y con la lista del momento (8.2), "Revisar ahora" (8.3), columnas y orden de la Lista con ratón y teclado (3.2 y 3.3), orden del jardín (6.9), nombres largos cortados después de un punto (15.4) y archivo de más de 100 KB (16.15);
    - `tests/unit/handshake-only.test.ts`: el Verificador solo hace el handshake y no envía HTTP, contra un servidor TLS local con un certificado autofirmado de prueba (`tests/fixtures/test-tls-*.pem`) (9.3);
    - `tests/unit/dev-port.test.ts`: el mensaje de puerto ocupado (1.4).
  - `scripts/dev.mjs` y el README muestran cómo usar otro puerto en macOS, Linux o WSL (`PORT=3001 npm run dev`) y en PowerShell (`$env:PORT=3001; npm run dev`) (1.4).
  - La barra superior no muestra "Última revisión" ni "Revisar ahora" en la vista Radar (8.4; spec `cert-radar`, Requirement 13.6).
  - Las pruebas de 4.10 y 7.5 citan su requisito en el nombre.
  - Se borran `design.md` y `tasks.md` de la raíz del proyecto, que estaban vacíos y no se usaban.
  - _Requirements: 1.4, 3.2, 3.3, 4.10, 6.9, 7.5, 8.1–8.4, 9.3, 15.4, 16.15_

- [ ] 12. Verificación final
  - [x] 12.1 `npm run lint` sin errores
  - [x] 12.2 `npm test` y `npm run test:integration` sin errores
  - [x] 12.3 `npm run test:e2e` sin errores
  - [ ] 12.4 Revisión manual en el navegador (escritorio, móvil y modo oscuro)
