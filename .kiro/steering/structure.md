---
inclusion: always
---

# Estructura del proyecto

```
cert-garden-monitor/
├── .kiro/
│   ├── specs/cert-garden-monitor/   # requirements.md, design.md, tasks.md (MVP)
│   ├── specs/cert-radar/            # requirements.md, design.md, tasks.md (Fase 2: Radar)
│   └── steering/                    # product.md, tech.md, structure.md
├── src/
│   ├── app/                         # Rutas de Next.js (App Router)
│   │   ├── layout.tsx               # Layout con el menú lateral
│   │   ├── page.tsx                 # Redirige a /jardin
│   │   ├── jardin/page.tsx          # Vista Jardín
│   │   ├── lista/page.tsx           # Vista Lista
│   │   ├── dominios/page.tsx        # Vista Mis dominios
│   │   ├── guia/page.tsx            # Vista Guía
│   │   ├── radar/page.tsx           # Vista Radar (cert-radar)
│   │   ├── api/check/route.ts       # Endpoint de la API que revisa dominios
│   │   └── api/radar/session/       # Sesiones del Radar: crear, actualizar, ping, stream SSE, búsqueda y detalle (cert-radar)
│   ├── components/                  # Componentes de interfaz (menú, plantas, tabla, formularios)
│   │   ├── plants/                  # Un SVG por estado: sana, marchita, seca, podrida, error, cargando
│   │   └── radar/                   # Componentes de la vista Radar (cert-radar)
│   ├── lib/
│   │   ├── config/                  # Valores de configuración compartidos (límites de dominios y del Radar)
│   │   ├── client/                  # Lógica del navegador: cliente de la API, formatos, reportes, vistas del menú
│   │   ├── i18n/                    # Textos de la interfaz en español e inglés
│   │   ├── checker/                 # Verificador TLS, resolución DNS, bloqueo de IPs, caché (solo servidor)
│   │   ├── radar/                   # Radar: fuentes CT, RadarHub, sesiones, detección, capacidad (solo servidor)
│   │   ├── radar-shared/            # Radar: lógica que usan el navegador y el servidor (marcas, neutralizar, modo inicial)
│   │   ├── health/                  # Clasificación de estados y cálculo de días restantes (lógica pura)
│   │   ├── domains/                 # Validación, normalización y cálculo de qué se agrega (compartida)
│   │   └── storage/                 # Acceso a localStorage (solo navegador)
│   └── types/                       # Tipos compartidos entre la API y la interfaz
├── scripts/
│   ├── check.ts                     # Comando de terminal (Requirement 11)
│   ├── generate-demo-events.ts      # Genera el archivo del Modo demo (cert-radar)
│   └── radar-validation.ts          # Revisa el conjunto de validación y regenera su huella (cert-radar)
├── data/
│   └── radar/                       # Archivo grabado del Modo demo (cert-radar)
├── tests/
│   ├── unit/                        # Vitest: lógica pura
│   ├── fixtures/radar/              # Conjuntos de ajuste y de validación de la detección (cert-radar)
│   ├── integration/                 # Vitest: Verificador contra badssl.com
│   ├── e2e/                         # Playwright: menú, vistas y gestión de dominios
│   └── perf/                        # Pruebas de rendimiento del Radar, con su propio comando (cert-radar)
├── README.md
└── LICENSE
```

## Convenciones

- **Código, nombres de archivos, variables y funciones en inglés.** Textos que ve el usuario en español.
- Los textos de la interfaz se centralizan en un solo archivo (`src/lib/i18n/es.ts`), para poder traducir después.
- Los valores de estado en el código son en inglés y en mayúsculas (`HEALTHY`, `WILTING`, `DRY`, `ROTTEN`, `ERROR`); en la interfaz se muestran como Sana, Marchita, Seca, Podrida y Error.
- Archivos de componentes en `PascalCase.tsx`; el resto en `kebab-case.ts`.
- La lógica de `lib/health`, `lib/domains`, `lib/radar-shared` y `lib/radar/detect` no depende de Next.js ni del navegador, para poder probarla de forma aislada.
- Nada en `lib/checker` ni en `lib/radar` puede importarse desde componentes del navegador, `lib/client` ni `lib/storage`. Una regla de ESLint lo impone, y `tests/unit/radar-eslint.test.ts` comprueba que la regla sigue activa.
- Los límites del Radar se definen solo en `src/lib/config/radar-limits.ts` (cert-radar, Requirement 10.8).
- El `README.md` explica en español cómo instalar, arrancar, probar y qué significa cada estado de las plantas.
