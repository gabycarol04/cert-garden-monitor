<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Reglas del proyecto

Antes de trabajar en este proyecto, lee:

- La especificación: `.kiro/specs/cert-garden-monitor/` (requirements.md, design.md, tasks.md). Si el código y la spec no coinciden, pregunta antes de cambiar cualquiera de los dos.
- Las reglas permanentes: todos los archivos de `.kiro/steering/`.
- Las skills disponibles: `.kiro/skills/`.
- El mapa de arquitectura: `docs/arquitectura.md`.

Este proyecto es un experimento de spec-driven development: el código lo escribe un agente de IA a partir de la spec, y la revisión humana se hace sobre el comportamiento, no sobre el código. Por eso, al reportar cambios, describe qué hace la app y cómo comprobarlo, en español y en lenguaje claro.