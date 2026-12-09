---
inclusion: always
---

# Estructura del proyecto

```
cert-garden-monitor/
├── .kiro/
│   ├── specs/cert-garden-monitor/   # requirements.md, design.md, tasks.md
│   └── steering/                    # product.md, tech.md, structure.md
├── src/
│   ├── app/                         # Rutas de Next.js (App Router)
│   │   ├── layout.tsx               # Layout con el menú lateral
│   │   ├── page.tsx                 # Redirige a /jardin
│   │   ├── jardin/page.tsx          # Vista Jardín
│   │   ├── lista/page.tsx           # Vista Lista
│   │   ├── dominios/page.tsx        # Vista Mis dominios
│   │   ├── guia/page.tsx            # Vista Guía
│   │   └── api/check/route.ts       # Endpoint de la API que revisa dominios
│   ├── components/                  # Componentes de interfaz (menú, plantas, tabla, formularios)
│   │   └── plants/                  # Un SVG por estado: sana, marchita, seca, podrida, error, cargando
│   ├── lib/
│   │   ├── config/                  # Valores de configuración compartidos (límites de dominios)
│   │   ├── client/                  # Lógica del navegador: cliente de la API, formatos, reportes, vistas del menú
│   │   ├── i18n/                    # Textos de la interfaz en español e inglés
│   │   ├── checker/                 # Verificador TLS, resolución DNS, bloqueo de IPs, caché (solo servidor)
│   │   ├── health/                  # Clasificación de estados y cálculo de días restantes (lógica pura)
│   │   ├── domains/                 # Validación, normalización y cálculo de qué se agrega (compartida)
│   │   └── storage/                 # Acceso a localStorage (solo navegador)
│   └── types/                       # Tipos compartidos entre la API y la interfaz
├── scripts/
│   └── check.ts                     # Comando de terminal (Requirement 11)
├── tests/
│   ├── unit/                        # Vitest: lógica pura
│   ├── integration/                 # Vitest: Verificador contra badssl.com
│   └── e2e/                         # Playwright: menú, vistas y gestión de dominios
├── README.md
└── LICENSE
```

## Convenciones

- **Código, nombres de archivos, variables y funciones en inglés.** Textos que ve el usuario en español.
- Los textos de la interfaz se centralizan en un solo archivo (`src/lib/i18n/es.ts`), para poder traducir después.
- Los valores de estado en el código son en inglés y en mayúsculas (`HEALTHY`, `WILTING`, `DRY`, `ROTTEN`, `ERROR`); en la interfaz se muestran como Sana, Marchita, Seca, Podrida y Error.
- Archivos de componentes en `PascalCase.tsx`; el resto en `kebab-case.ts`.
- La lógica de `lib/health` y `lib/domains` no depende de Next.js ni del navegador, para poder probarla de forma aislada.
- Nada en `lib/checker` puede importarse desde componentes del navegador.
- El `README.md` explica en español cómo instalar, arrancar, probar y qué significa cada estado de las plantas.
