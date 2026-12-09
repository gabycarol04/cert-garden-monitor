---
name: ui-ux-review
description: Revisa la interfaz y la experiencia de usuario de una app web en ejecución (localhost) con capturas en escritorio, tablet y móvil, en modo claro y oscuro. Evalúa claridad visual, usabilidad, accesibilidad, estados vacíos, de carga y de error, y textos. Úsala cuando se pida revisar, auditar o mejorar el diseño visual, la UI, la UX, la usabilidad o la accesibilidad de la app.
---

# Revisión de UI/UX

Esta skill evalúa cómo se ve y cómo se usa la aplicación **funcionando en el navegador**, no el código. Es una revisión: **no modifiques ningún archivo del proyecto** salvo que la usuaria lo pida de forma explícita después de leer el informe.

## Contexto de la usuaria

La dueña del proyecto no revisa código. Escribe todo el informe en **español y en lenguaje sencillo**. Describe los problemas como los vería una persona usando la app ("al tocar X no pasa nada", "no se entiende qué significa Y"), nunca en términos de CSS o componentes. Cuando necesites su decisión, pregunta en términos de lo que el usuario ve o hace.

## Paso 1: Reunir el contexto

1. Lee los archivos de `.kiro/steering/`, en especial `product.md` (tono, idioma, público y reglas de accesibilidad).
2. Lee el `requirements.md` de la spec activa en `.kiro/specs/<nombre>/`. Anota los requisitos que describen interfaz: vistas, menú, estados visuales, mensajes, comportamiento en móvil y accesibilidad.
3. Lee el `README.md` para saber cómo se arranca la app y en qué puerto.

## Paso 2: Levantar la app

1. Comprueba si la app ya responde en la URL del README (normalmente `http://localhost:3000`).
2. Si no responde, arráncala con el comando documentado (normalmente `npm run dev`) y espera a que esté lista.
3. Si el puerto está ocupado por otro programa, **no cierres procesos**. Usa otro puerto si el proyecto lo permite, o pídele a la usuaria que lo libere.
4. Si la app no arranca, detente y reporta el error en lenguaje sencillo. No intentes arreglarlo dentro de esta revisión.

## Paso 3: Capturar la app

Usa la herramienta de navegador disponible. Si no hay una, usa Playwright si el proyecto ya lo tiene instalado, con un script temporal **fuera del repositorio** (por ejemplo en `/tmp`). No agregues dependencias ni archivos de prueba al proyecto.

Guarda las capturas en `.kiro/reviews/ui-ux/<AAAA-MM-DD>/` con nombres descriptivos (`jardin-escritorio-claro.png`, `menu-colapsado-movil-oscuro.png`).

Captura **cada vista** en esta combinación:

| Tamaño | Ancho | Modo |
|---|---|---|
| Escritorio | 1440 px | claro y oscuro |
| Tablet | 768 px | claro |
| Móvil | 375 px | claro y oscuro |

Además, captura estos **estados**, provocándolos con datos de prueba seguros:

- **Primera visita**, con el almacenamiento local vacío.
- **Lista vacía**, si es distinta de la primera visita.
- **Cargando**: mientras se revisan los datos.
- **Error**: por ejemplo un dominio inexistente o un certificado inválido (`expired.badssl.com`, `self-signed.badssl.com`, `wrong.host.badssl.com`).
- **Lista larga**: agrega unos 15 elementos para ver cómo escala la vista.
- **Texto largo**: un dominio muy largo, para ver si rompe el diseño.
- **Menú expandido y colapsado**, y el menú abierto en móvil.
- **Detalle** de un elemento, si la app tiene vista de detalle.

## Paso 4: Recorrer los flujos principales

Recorre como lo haría una persona nueva, sin conocer la app:

1. Entrar por primera vez: ¿se entiende qué hace la app y qué hacer primero?
2. Agregar un elemento, uno bien escrito y uno mal escrito.
3. Ver el resultado en cada vista.
4. Abrir el detalle de un elemento.
5. Quitar un elemento.
6. Cambiar de vista con el menú, colapsarlo y expandirlo.
7. Recargar la página y comprobar qué se conserva.

Repite el recorrido **solo con teclado** (Tab, Shift+Tab, Enter, Espacio, Esc) y anota dónde se pierde el foco o algo no se puede alcanzar.

## Paso 5: Evaluar con esta lista

Para cada punto, anota la evidencia (captura o paso del recorrido).

### A. Claridad y primera impresión
- En 5 segundos se entiende qué hace la app.
- La acción principal de cada vista es obvia.
- Los íconos y metáforas visuales se entienden sin explicación, o tienen leyenda o tooltip.
- Cada estado se reconoce por algo más que el color (forma, ícono o texto).

### B. Usabilidad (heurísticas de Nielsen)
- **Visibilidad del estado:** el usuario siempre sabe qué está pasando (cargando, guardado, error, última actualización).
- **Lenguaje del usuario:** sin jerga técnica innecesaria. Si hay términos técnicos, se explican.
- **Control y libertad:** se puede deshacer o cancelar. Las acciones destructivas piden confirmación o se pueden revertir.
- **Consistencia:** el mismo elemento se ve y se comporta igual en todas las vistas.
- **Prevención de errores:** las entradas inválidas se detectan antes de enviarlas.
- **Reconocer antes que recordar:** la opción activa del menú está resaltada y no hay que memorizar nada.
- **Mensajes de error útiles:** dicen qué pasó y qué hacer, sin culpar al usuario.

### C. Diseño visual
- Hay una jerarquía clara: lo importante destaca.
- El espaciado, la alineación y los tamaños de texto son consistentes.
- El estilo coincide con el tono de `product.md`.
- El modo oscuro está completo: no quedan fondos blancos, textos ilegibles ni ilustraciones que desaparecen.
- Las animaciones ayudan a entender y no distraen. Se respeta la preferencia de movimiento reducido del sistema.

### D. Responsive
- No hay desplazamiento horizontal en móvil.
- Los elementos tocables miden al menos 44 × 44 px y no están pegados entre sí.
- El texto se lee sin hacer zoom.
- Las tablas y listas largas tienen una versión adaptada en móvil.

### E. Accesibilidad (WCAG 2.2 AA)
- El contraste del texto es de al menos 4.5:1, y de 3:1 en texto grande y en íconos importantes.
- Todo se puede usar con teclado, con un foco visible y en un orden lógico.
- Las imágenes e ilustraciones con significado tienen texto alternativo. Las decorativas se ocultan a lectores de pantalla.
- Los botones de solo ícono tienen nombre accesible.
- Los campos de formulario tienen etiqueta, y sus errores están asociados al campo.
- Los cambios dinámicos importantes, como resultados o errores, se anuncian a lectores de pantalla.

### F. Estados
- **Vacío:** invita a actuar, no solo dice "no hay nada".
- **Cargando:** indica que algo está pasando y no hace saltar el diseño.
- **Error:** se ve distinto de un estado normal y ofrece una salida.
- **Éxito:** confirma la acción sin interrumpir.

### G. Textos
- El idioma es consistente, sin mezclar idiomas por accidente.
- Ortografía y tildes correctas.
- Los botones dicen lo que hacen, empezando por un verbo.
- El tono coincide con `product.md`.

### H. Cumplimiento de la spec
- Cada requisito de interfaz que anotaste en el Paso 1 se ve cumplido en la app. Marca los que no.

## Paso 6: Clasificar los hallazgos

- **Crítico:** impide completar un flujo principal, o deja fuera a usuarios de teclado o lector de pantalla.
- **Alto:** confunde a la mayoría de usuarios o incumple un requisito de la spec.
- **Medio:** molesta o se ve descuidado, pero no impide usar la app.
- **Bajo:** pulido visual o mejora menor.
- **Idea:** algo que no es un error pero mejoraría la experiencia.

## Paso 7: Entregar el informe

Guarda el informe en `.kiro/reviews/ui-ux/<AAAA-MM-DD>/informe.md` y muéstralo en el chat con esta estructura:

```markdown
# Revisión de UI/UX: <nombre de la app> — <fecha>

## Resumen
<3 a 5 frases: impresión general, lo mejor y lo más urgente>

## Calificación por área
| Área | Nota (1–10) | Comentario |
|---|---|---|
| A. Claridad | | |
| B. Usabilidad | | |
| C. Diseño visual | | |
| D. Responsive | | |
| E. Accesibilidad | | |
| F. Estados | | |
| G. Textos | | |
| H. Cumplimiento de la spec | | |

## Hallazgos
| # | Severidad | Área | Qué ve o vive el usuario | Dónde (vista, tamaño, modo) | Captura | Sugerencia |
|---|---|---|---|---|---|---|

## Lo que funciona bien
- <para no cambiar lo que ya está bien>

## Preguntas para ti
1. <decisión de diseño que solo la usuaria puede tomar, con opciones>

## Los 5 cambios que haría primero
1. ...
```

Ordena los hallazgos de más grave a menos grave. No inventes problemas para llenar un área: si está bien, dilo en una frase.

## Paso 8: Después del informe

- Espera la decisión de la usuaria. No corrijas nada por tu cuenta.
- Si un hallazgo revela un comportamiento que la spec no define, propón primero el cambio a `requirements.md` y después la corrección.
- Si levantaste la app en el Paso 2, déjala como estaba: detén el proceso que iniciaste tú, y no toques los que ya estaban corriendo.
- Sugiere agregar `.kiro/reviews/` al `.gitignore` si la usuaria no quiere subir las capturas al repositorio.
