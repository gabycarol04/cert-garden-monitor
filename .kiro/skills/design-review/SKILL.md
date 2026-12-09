---
name: design-review
description: Revisa el design.md de una spec de Kiro contra su requirements.md y los archivos de steering antes de generar o ejecutar tareas. Úsala cuando se pida revisar, auditar, validar o aprobar un diseño técnico, cuando se genere o actualice un design.md, o antes de crear tasks.md.
---

# Revisión del diseño técnico (design.md)

Esta skill evalúa si el diseño técnico de una spec cumple los requisitos, respeta las reglas del proyecto y está listo para convertirse en tareas. **Es una revisión: no modifiques ningún archivo** salvo que la usuaria lo pida de forma explícita después de leer el informe.

## Contexto de la usuaria

La dueña del proyecto no revisa código. Escribe todo el informe en **español y en lenguaje sencillo**. Cuando necesites su decisión, pregunta en términos de comportamiento ("¿qué debería ver el usuario si...?"), nunca en términos técnicos.

## Paso 1: Reunir el material

1. Identifica la spec: `.kiro/specs/<nombre>/`. Si hay más de una y no está claro cuál, pregunta.
2. Lee completos:
   - `.kiro/specs/<nombre>/requirements.md`
   - `.kiro/specs/<nombre>/design.md`
   - `.kiro/specs/<nombre>/tasks.md`, si existe
   - Todos los archivos de `.kiro/steering/`
3. Si el proyecto ya tiene código, revisa la estructura de carpetas y `package.json` para detectar diferencias entre el diseño y lo que ya existe. No hace falta leer todo el código.

## Paso 2: Revisar contra esta lista

Para cada punto, anota lo que encuentres con evidencia (sección del design.md o número de requisito).

### A. Cobertura de requisitos
- Cada requisito y cada criterio de aceptación de `requirements.md` tiene una sección del diseño que explica **cómo** se cumple.
- No hay componentes en el diseño que no respondan a ningún requisito (alcance inventado).
- Lo que la spec marca como fuera de alcance no aparece en el diseño.

### B. Coherencia con el steering
- El stack, las versiones y las dependencias coinciden con `tech.md`. Toda dependencia extra está justificada.
- La estructura de carpetas y las convenciones de nombres coinciden con `structure.md`.
- El tono, el idioma de la interfaz y la accesibilidad coinciden con `product.md`.
- Si el diseño contradice el steering, señálalo como problema aunque la decisión del diseño parezca mejor: la usuaria decide.

### C. Arquitectura
- Está claro qué corre en el servidor y qué en el navegador, y la lógica sensible (conexiones de red, validación de seguridad) solo corre en el servidor.
- La lógica de negocio (clasificación de estados, cálculo de fechas, validación de entradas) está separada de la interfaz y se puede probar de forma aislada.
- No hay complejidad innecesaria: ninguna base de datos, cola, servicio externo o capa extra que los requisitos no exijan.
- El diseño permite los cambios futuros que la spec menciona (por ejemplo, publicar en la nube o agregar vistas) sin reescribir.

### D. Datos y contratos
- Los tipos y modelos de datos incluyen todos los estados y campos que piden los requisitos (por ejemplo, todos los estados de salud).
- El contrato de la API está definido: rutas, formato de petición y respuesta, códigos de error y límites.
- Los valores concretos de la spec (umbrales, timeouts, límites, duración de caché) aparecen tal cual en el diseño, sin cambios silenciosos.

### E. Errores y casos límite
- Cada falla mencionada en los requisitos tiene un comportamiento definido: timeouts, DNS que no resuelve, conexión rechazada, certificados inválidos, datos corruptos en el almacenamiento local, listas vacías.
- Los valores límite están resueltos sin ambigüedad (por ejemplo, qué pasa exactamente en el día 30, 8, 7, 0 o en el segundo del vencimiento).
- Las fechas se manejan en UTC y el reloj se puede simular en pruebas.

### F. Seguridad
- Todas las entradas del usuario se validan en el servidor, no solo en la interfaz.
- Si el sistema se conecta a direcciones que da el usuario: el bloqueo de IPs privadas, loopback, link-local y metadatos de nube se aplica **después** de resolver el DNS y sobre la IP a la que realmente se conecta (para evitar DNS rebinding). Incluye IPv6.
- No se guardan ni registran datos sensibles. No hay credenciales en el código.

### G. Estrategia de pruebas
- Cada criterio de aceptación con lógica tiene una prueba planificada, y las pruebas mencionan el requisito que verifican.
- Hay pruebas de valores límite, de errores y de seguridad, no solo del camino feliz.
- Las pruebas de integración y end-to-end cubren los flujos principales de la interfaz.

### H. Ambigüedades y huecos de la spec
- Anota todo lo que el diseño tuvo que **suponer** porque los requisitos no lo decían. Cada suposición es candidata a convertirse en requisito.
- Anota contradicciones entre requisitos, o entre requisitos y steering.

## Paso 3: Clasificar los hallazgos

Usa estas severidades:

- **Bloqueante:** si se construye así, el resultado no cumplirá la spec o tendrá un problema de seguridad. Hay que corregir el diseño antes de crear tareas.
- **Importante:** causará retrabajo, deuda o un comportamiento confuso. Conviene corregirlo antes de crear tareas.
- **Menor:** mejora de claridad o de calidad. Se puede corregir después.
- **Pregunta:** algo que solo la usuaria puede decidir.

## Paso 4: Entregar el informe

Usa exactamente esta estructura:

```markdown
# Revisión del diseño: <nombre de la spec>

## Veredicto
<Aprobado | Aprobado con cambios | Requiere cambios antes de continuar>
<2 a 4 frases explicando por qué, en lenguaje sencillo>

## Cobertura de requisitos
| Requisito | Cubierto en el diseño | Observación |
|---|---|---|
| Req 1.1 | Sí / Parcial / No | ... |

## Hallazgos
| # | Severidad | Área (A–H) | Qué pasa, explicado sin tecnicismos | Dónde | Qué cambiar |
|---|---|---|---|---|---|

## Suposiciones del diseño que deberían ser requisitos
- ...

## Preguntas para ti
1. <pregunta en términos de comportamiento, con las opciones posibles>

## Siguiente paso recomendado
<qué hacer ahora: corregir el diseño, actualizar requirements.md o pasar a tasks.md>
```

Ordena los hallazgos de más grave a menos grave. Si no encuentras problemas en un área, no la inventes: dilo en una frase.

## Paso 5: Después del informe

- Espera la decisión de la usuaria. No corrijas nada por tu cuenta.
- Si pide correcciones: si el problema viene de un requisito ambiguo o faltante, propón primero el cambio a `requirements.md` y después el cambio a `design.md`, en ese orden.
- Al terminar las correcciones, vuelve a ejecutar esta revisión hasta que el veredicto sea **Aprobado** o **Aprobado con cambios** sin hallazgos bloqueantes.
