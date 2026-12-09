---
inclusion: always
---

# Documentación viva

El proyecto tiene un mapa de arquitectura en `docs/arquitectura.md`, con diagramas Mermaid y una explicación en español sencillo de cada componente.

## Regla

Una tarea **no está terminada** si cambió alguno de estos puntos y no actualizó `docs/arquitectura.md` en la misma tarea:

- Se agregó, quitó o renombró un componente, vista, endpoint o módulo.
- Cambió cómo se conectan los componentes o el orden de un flujo.
- Cambió el formato de los datos que viajan entre la interfaz y la API.
- Se agregó o quitó un servicio externo, una caché o un tipo de almacenamiento.

## Cómo actualizarlo

- Basa el mapa en el código real, no en la spec.
- Actualiza los diagramas y el texto juntos; nunca solo uno de los dos.
- Al final del documento, mantén una línea `Última actualización: <fecha> — <qué cambió>`.
- Si la tarea no tocó ninguno de los puntos anteriores, no modifiques el documento.