---
inclusion: always
---

# Producto: Cert Garden Monitor

## Qué es

Una aplicación web que vigila los certificados HTTPS (TLS) de una lista de dominios y muestra cada dominio como una planta. La planta florece cuando el certificado está sano, se marchita cuando se acerca su vencimiento, se seca cuando faltan pocos días y se pudre cuando ya venció.

La especificación completa está en `.kiro/specs/cert-garden-monitor/requirements.md`. Ese documento manda: si algo de este archivo lo contradice, gana la spec.

## Para quién es

- La dueña del proyecto, que lo usará como pieza de portafolio y para practicar spec-driven development.
- Cualquier persona que quiera vigilar los certificados de sus propios sitios.

## Etapa actual

- Solo se ejecuta en local, en `http://localhost:3000`. Todavía no hay despliegue en la nube.
- La arquitectura debe permitir publicarla más adelante sin reescribirla.

## Cómo trabaja la dueña del proyecto

La dueña **no va a leer ni revisar el código**. Está probando spec-driven development como si no supiera programar. Por eso:

- Explica cada cambio en lenguaje sencillo y en español: qué se hizo, qué requisito cumple y cómo comprobarlo en el navegador.
- No le pidas que elija entre opciones técnicas. Toma la decisión más simple que cumpla la spec y anótala en `design.md`.
- Si un requisito es ambiguo o contradictorio, pregúntale en términos de comportamiento ("¿qué debería ver el usuario si...?"), nunca en términos de código.
- Al terminar cada tarea, dile exactamente qué comando ejecutar y qué debería ver en pantalla.

## Tono y estilo visual

- Divertido pero profesional: ilustraciones de plantas simples, planas y amables; sin aspecto infantil.
- Textos de la interfaz en **español**, en oraciones normales (no Title Case).
- Los estados deben reconocerse sin depender solo del color (íconos y etiquetas además del color).
- Debe verse bien tanto en modo claro como en modo oscuro.
