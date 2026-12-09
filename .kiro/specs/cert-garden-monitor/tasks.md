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

- [ ] 12. Verificación final
  - [x] 12.1 `npm run lint` sin errores
  - [x] 12.2 `npm test` (89 pruebas, unitarias e integración)
  - [x] 12.3 `npm run test:e2e` (6 pruebas)
  - [ ] 12.4 Revisión manual en el navegador (escritorio, móvil y modo oscuro)
