---
name: requirements-review
description: Revisa el requirements.md de una spec de Kiro antes de generar el diseño. Detecta criterios que no se pueden probar, ambigüedades, contradicciones, casos límite sin definir, EARS mal escrito y decisiones técnicas disfrazadas de requisitos. Úsala cuando se pida revisar, validar o mejorar requisitos o historias de usuario, después de crear o editar un requirements.md, o antes de generar design.md.
---

# Revisión de requisitos (requirements.md)

Esta skill evalúa si los requisitos de una spec son claros, completos, comprobables y coherentes **antes** de diseñar. Es una revisión: **no modifiques ningún archivo** salvo que la usuaria lo pida de forma explícita después de leer el informe.

## Contexto de la usuaria

La dueña del proyecto no revisa código. Escribe todo el informe en **español y en lenguaje sencillo**. Cuando falte una decisión, pregúntale en términos de comportamiento ("¿qué debería ver el usuario si...?") y ofrécele opciones concretas.

## Paso 1: Reunir el material

1. Identifica la spec: `.kiro/specs/<nombre>/`. Si hay más de una y no está claro cuál, pregunta.
2. Lee completo `requirements.md`.
3. Lee todos los archivos de `.kiro/steering/`, para comprobar que los requisitos no contradigan las reglas del producto.
4. Si existen `design.md`, `tasks.md` o código, **no los uses para juzgar los requisitos**. Solo sirven para detectar requisitos que ya quedaron desactualizados; anótalos aparte.

## Paso 2: Revisar contra esta lista

Para cada punto, anota el requisito y el criterio exacto (por ejemplo `Req 4.3`).

### A. Comprobabilidad
- Cada criterio se puede verificar con una prueba que dé sí o no.
- Marca las palabras vagas que no se pueden medir: "rápido", "fácil", "amigable", "adecuado", "razonable", "intuitivo", "moderno", "seguro", "eficiente", "etc.", "y/o", "cuando sea posible", "si aplica". Propón un valor concreto para cada una.
- Los números tienen unidad y referencia: segundos o milisegundos, días calendario, UTC o local, incluido o excluido.

### B. Formato EARS
- Cada criterio sigue un patrón EARS: `WHEN <evento> THEN <sistema> SHALL <respuesta>`, `IF <condición no deseada> THEN ...`, `WHILE <estado> ...`, `WHERE <característica opcional> ...`.
- Cada criterio describe **un solo** comportamiento. Si tiene varios "y", sepáralo.
- El sujeto está claro: qué parte del sistema responde, según el glosario.
- No hay criterios redactados en negativo sin una condición clara ("el sistema no debe fallar").

### C. Ambigüedad y glosario
- Los términos importantes están en el glosario y se usan siempre igual. Marca sinónimos que puedan confundir (por ejemplo "usuario" y "visitante" usados como si fueran distintos).
- Dos personas leyendo el mismo criterio construirían lo mismo. Si no, explica las dos lecturas posibles.

### D. Casos límite y errores
Para cada requisito con lógica, revisa si está definido qué pasa con:
- Valores en el límite exacto de cada umbral, y justo antes y después.
- Entradas vacías, repetidas, demasiado largas, con formato inválido o con mayúsculas y espacios extra.
- Listas vacías, de un solo elemento y en el máximo permitido.
- Fallas externas: red caída, timeouts, servicios que no responden, respuestas inesperadas.
- Datos guardados corruptos o de una versión anterior.
- Acciones repetidas o simultáneas (doble clic, dos pestañas abiertas).
- Zonas horarias, cambios de día y fechas en el pasado o en el futuro.

### E. Contradicciones y duplicados
- Ningún criterio contradice a otro, ni contradice el steering.
- Los valores repetidos en varios requisitos coinciden (umbrales, límites, nombres de estados, orden).
- No hay requisitos duplicados con redacción distinta.
- Las referencias cruzadas ("ver Requirement 6") apuntan al requisito correcto y todavía existente.

### F. Requisito o decisión técnica
- Los requisitos describen **qué** hace el sistema y **para quién**, no **cómo** se construye.
- Marca las decisiones técnicas que deberían ir en `design.md` o en el steering (por ejemplo una librería, un framework o una estructura de base de datos), salvo que sean una restricción real del negocio.

### G. Completitud
- Cada historia de usuario tiene criterios que la cumplen por completo.
- Están cubiertos los aspectos que suelen olvidarse: accesibilidad, móvil, modo oscuro, estados vacíos, de carga y de error, mensajes de error, privacidad, seguridad de las entradas y qué se conserva al recargar o cerrar.
- La sección de fuera de alcance existe y deja claro qué no se va a construir.

### H. Valor y alcance
- Cada requisito aporta a alguna historia de usuario. Marca los que no responden a ninguna.
- El alcance es razonable para una iteración. Si es demasiado grande, sugiere qué mover a una fase siguiente.

## Paso 3: Clasificar los hallazgos

- **Bloqueante:** con este requisito así, el diseño tendrá que adivinar algo importante o construirá algo contradictorio.
- **Importante:** causará retrabajo o un comportamiento confuso.
- **Menor:** redacción, formato o claridad.
- **Pregunta:** una decisión de producto que solo la usuaria puede tomar.

## Paso 4: Entregar el informe

Usa exactamente esta estructura:

```markdown
# Revisión de requisitos: <nombre de la spec>

## Veredicto
<Listo para diseñar | Listo con ajustes | Requiere cambios antes de diseñar>
<2 a 4 frases explicando por qué, en lenguaje sencillo>

## Resumen
- Requisitos revisados: <n>
- Criterios de aceptación revisados: <n>
- Hallazgos: <n bloqueantes>, <n importantes>, <n menores>

## Hallazgos
| # | Severidad | Área (A–H) | Requisito | Qué pasa, explicado sin tecnicismos | Propuesta de redacción |
|---|---|---|---|---|---|

## Casos límite sin definir
| Requisito | Situación | Opciones posibles |
|---|---|---|

## Preguntas para ti
1. <pregunta en términos de comportamiento, con opciones>

## Requisitos posiblemente desactualizados
<solo si existe diseño o código y algo ya no coincide; si no, omite esta sección>

## Siguiente paso recomendado
<qué hacer ahora>
```

En la columna "Propuesta de redacción", escribe el criterio corregido **completo y en formato EARS**, listo para copiar. Ordena los hallazgos de más grave a menos grave. No inventes problemas: si un área está bien, dilo en una frase.

## Paso 5: Después del informe

- Espera la decisión de la usuaria. No corrijas nada por tu cuenta.
- Si pide aplicar los cambios: actualiza solo `requirements.md`, conserva la numeración existente (agrega requisitos nuevos al final en lugar de renumerar), y actualiza cualquier referencia cruzada en el steering que apunte a requisitos que cambiaron.
- Al terminar, vuelve a ejecutar esta revisión hasta que el veredicto sea **Listo para diseñar** o **Listo con ajustes** sin hallazgos bloqueantes.
