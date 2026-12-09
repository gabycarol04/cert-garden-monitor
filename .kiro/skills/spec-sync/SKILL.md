---
name: spec-sync
description: Compara el código actual del proyecto con su spec de Kiro (requirements.md, design.md, tasks.md) y el steering, y detecta desfases. Encuentra funcionalidades sin requisito, requisitos sin implementar, diseño contradicho por el código y tareas marcadas como hechas que no lo están. Úsala después de construir o corregir, antes de empezar una nueva iteración, o cuando se pida sincronizar, actualizar o auditar la spec contra el código.
---

# Sincronización de la spec con el código

Esta skill comprueba que la spec siga describiendo lo que realmente está construido. Primero **reporta** los desfases. **No modifiques ningún archivo** hasta que la usuaria apruebe qué hacer con cada uno.

## Principio

Cuando la spec y el código no coinciden, **no asumas que el código tiene razón ni que la spec tiene razón**. Cada desfase es una decisión de la usuaria:
- **Actualizar la spec**, porque el código hace lo correcto y la spec quedó vieja.
- **Corregir el código**, porque la spec es lo que se quería.
- **Eliminar**, porque sobra en los dos lados.

## Contexto de la usuaria

La dueña del proyecto no revisa código. Escribe todo el informe en **español y en lenguaje sencillo**. Explica cada desfase por lo que hace o deja de hacer la app, no por archivos o funciones; esos datos van en una columna aparte como referencia.

## Paso 1: Reunir el material

1. Identifica la spec: `.kiro/specs/<nombre>/`. Si hay más de una y no está claro cuál, pregunta.
2. Lee completos `requirements.md`, `design.md` y `tasks.md`.
3. Lee todos los archivos de `.kiro/steering/`.
4. Recorre el código: estructura de carpetas, dependencias (`package.json` o equivalente), rutas y vistas, API, lógica de negocio y pruebas.
5. Revisa el historial reciente de Git (`git log --oneline -30`) para entender qué cambió desde que se escribió la spec.

## Paso 2: Comprobar que el proyecto funciona

Ejecuta los comandos de verificación documentados en el steering o en el README (por ejemplo lint, pruebas unitarias y pruebas end-to-end). Anota cuáles pasan y cuáles fallan. **No corrijas fallas**: solo repórtalas, porque pueden indicar desfases.

## Paso 3: Buscar desfases

### A. Requisitos sin implementar
- Para cada criterio de aceptación, busca evidencia en el código **y** en las pruebas.
- Clasifícalo como: Implementado y probado / Implementado sin prueba / Parcial / No implementado.

### B. Funcionalidades sin requisito
- Comportamientos, vistas, opciones, endpoints o configuraciones que existen en la app pero no en `requirements.md`.
- Valores distintos a los de la spec: umbrales, límites, timeouts, textos, orden, nombres de estados.

### C. Diseño contradicho
- Decisiones de `design.md` que el código no sigue: arquitectura, contrato de la API, modelo de datos, manejo de errores, estrategia de pruebas.
- Componentes del diseño que no existen o que existen con otra responsabilidad.

### D. Tareas desalineadas
- Tareas marcadas como completas en `tasks.md` sin evidencia en el código o sin sus pruebas.
- Trabajo hecho en el código que no corresponde a ninguna tarea.
- Tareas pendientes que ya no tienen sentido.

### E. Steering incumplido o desactualizado
- Stack, dependencias, estructura de carpetas o convenciones que no coinciden con `tech.md` y `structure.md`.
- Comandos documentados en el steering que no existen o que funcionan distinto.
- Referencias del steering a requisitos que cambiaron de número o ya no existen.

### F. Documentación
- El `README.md` explica cómo instalar, arrancar y probar, y esas instrucciones funcionan.
- Los textos de ayuda o la guía dentro de la app coinciden con el comportamiento real.
- Si existe `docs/arquitectura.md`, sus diagramas y explicaciones coinciden con el código actual: mismos componentes, mismas conexiones, mismos flujos y mismo formato de datos. Si el steering tiene reglas de documentación viva (por ejemplo `.kiro/steering/docs.md`), comprueba que se cumplieron.

## Paso 4: Proponer qué hacer con cada desfase

Para cada desfase recomienda una de las tres acciones (actualizar la spec, corregir el código o eliminar), con una frase que explique por qué. Usa este criterio:
- Si el código hace algo **más seguro, más claro o más completo** que la spec y no contradice el steering, recomienda **actualizar la spec**.
- Si el código **incumple** un requisito explícito, una regla de seguridad o una regla del steering, recomienda **corregir el código**.
- Si algo no aporta a ninguna historia de usuario, recomienda **eliminar**.
- Si no está claro, conviértelo en una pregunta para la usuaria.

## Paso 5: Entregar el informe

Usa exactamente esta estructura:

```markdown
# Sincronización de la spec: <nombre de la spec> — <fecha>

## Estado general
<Sincronizada | Desfases menores | Desfases importantes>
<2 a 4 frases en lenguaje sencillo>

## Verificación
| Comando | Resultado |
|---|---|

## Cumplimiento de requisitos
| Requisito | Estado | Evidencia |
|---|---|---|

## Desfases
| # | Tipo (A–F) | Qué pasa, explicado sin tecnicismos | Spec dice | Código hace | Referencia | Recomendación |
|---|---|---|---|---|---|---|

## Preguntas para ti
1. <decisión con opciones>

## Plan propuesto
1. Cambios a la spec: <lista>
2. Cambios al código: <lista>
3. Cosas a eliminar: <lista>
```

Ordena los desfases poniendo primero los que afectan seguridad o comportamiento visible, y al final los de documentación.

## Paso 6: Aplicar los cambios aprobados

Solo cuando la usuaria apruebe el plan, total o parcialmente:

1. **Primero la spec, después el código.** Actualiza `requirements.md`, luego `design.md`, luego `tasks.md` y luego el steering, en ese orden.
2. En `requirements.md`, conserva la numeración existente: agrega requisitos nuevos al final y marca los eliminados como `(Eliminado en <fecha>: motivo)` en lugar de renumerar.
3. Agrega en `tasks.md` una tarea por cada corrección de código aprobada, ligada a su requisito. No corrijas código dentro de esta skill: las correcciones se ejecutan como tareas normales.
4. Actualiza el `README.md` y `docs/arquitectura.md` si el desfase era de documentación. El mapa de arquitectura siempre se basa en el código real.
5. Al terminar, vuelve a ejecutar esta revisión y confirma que el estado sea **Sincronizada** o **Desfases menores**.
