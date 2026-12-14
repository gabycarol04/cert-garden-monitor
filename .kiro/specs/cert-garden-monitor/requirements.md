# Requirements Document

## Introduction

**Cert Garden Monitor** (repositorio `cert-garden-monitor`) es una aplicación web que vigila los certificados HTTPS (TLS) de una lista de dominios y representa cada uno como una planta. El estado de la planta refleja cuántos días faltan para que venza el certificado: una planta sana indica que hay tiempo de sobra, una marchita indica que se acerca el vencimiento, una seca indica que vence en pocos días, una podrida indica que ya venció y una maceta vacía indica que no se pudo leer el certificado (ver Requirement 7).

La aplicación se abre en el navegador y se puede publicar en un dominio propio. Tiene un menú lateral izquierdo colapsable para cambiar de vista y para que cada usuario administre su propia lista de dominios.

Esta es la **Fase 1** del proyecto. La Fase 2 (radar de Certificate Transparency y detección de phishing) se especifica aparte, en la spec `cert-radar`, que modifica los Requirements 2, 3 y 14 de esta spec.

Solo se consulta información pública: el certificado que cualquier servidor HTTPS entrega al conectarse.

## Glossary

- **Sistema**: la aplicación Cert Garden Monitor completa (interfaz web + API + Verificador).
- **Interfaz web**: la parte que corre en el navegador del usuario.
- **API**: el servicio en el servidor que recibe pedidos de la Interfaz web y ejecuta el Verificador. Es necesario porque un navegador no puede leer directamente el certificado TLS de otro dominio.
- **Verificador**: el componente del servidor que se conecta a un dominio y obtiene su certificado.
- **Mi lista**: la lista de dominios que un usuario eligió vigilar.
- **Lista de ejemplo**: una lista predefinida de dominios que se muestra a quien abre la aplicación por primera vez.
- **Días restantes**: días enteros entre la fecha actual (UTC) y la fecha `notAfter` del certificado.
- **Estado de salud**: una de las categorías `SANA`, `MARCHITA`, `SECA`, `PODRIDA` o `ERROR`.
- **Certificado vencido**: certificado cuya fecha `notAfter` ya pasó en el momento de la revisión.
- **Límite de Mi lista**: cantidad máxima de dominios que se pueden guardar en Mi lista (50 por defecto).
- **Límite por petición**: cantidad máxima de dominios que la API acepta en una sola petición (50 por defecto).
- **Dominio repetido**: dominio que ya está en Mi lista, o que aparece más de una vez en el mismo texto o archivo, después de normalizarlo (por ejemplo `A.com` y `https://a.com/x` son el mismo dominio). Nunca se agrega dos veces.

## Requirements

### Requirement 1: Ejecución local en el navegador

**User Story:** Como dueña del proyecto, quiero levantar la aplicación en mi computadora con un solo comando y abrirla en el navegador con `localhost`, para probarla sin desplegar nada todavía.

#### Acceptance Criteria

1. WHEN la usuaria clona el repositorio y ejecuta los comandos de instalación y arranque documentados en el `README.md` THEN el Sistema SHALL quedar disponible en `http://localhost:3000`.
2. WHEN el Sistema arranca THEN la Interfaz web y la API SHALL levantarse juntas con un solo comando, sin configurar bases de datos ni servicios externos.
3. WHEN la usuaria abre `http://localhost:3000` en un navegador moderno (Chrome, Firefox, Safari o Edge en sus dos últimas versiones) THEN el Sistema SHALL mostrar la Interfaz web.
4. IF el puerto 3000 está ocupado THEN el Sistema SHALL mostrar en la terminal un mensaje claro que indique cómo usar otro puerto.
5. WHEN la pantalla mide menos de 768 px de ancho THEN la Interfaz web SHALL adaptarse a móvil sin desplazamiento horizontal.
6. WHEN se diseñe la solución THEN la arquitectura SHALL permitir publicarla más adelante en un dominio propio sin reescribir la aplicación.

### Requirement 2: Menú lateral colapsable

**User Story:** Como usuario, quiero un menú lateral a la izquierda que pueda colapsar, para moverme entre vistas sin perder espacio en pantalla.

#### Acceptance Criteria

1. WHEN el usuario abre la aplicación en una pantalla de 768 px o más THEN la Interfaz web SHALL mostrar un menú lateral izquierdo expandido, con un ícono y un nombre para cada opción.
2. WHEN el usuario presiona el botón de colapsar THEN la Interfaz web SHALL reducir el menú a una columna de solo íconos y SHALL ampliar el área de contenido.
3. WHEN el menú está colapsado y el usuario pasa el cursor o el foco sobre un ícono THEN la Interfaz web SHALL mostrar el nombre de esa opción como tooltip.
4. WHEN el usuario presiona el botón de expandir THEN la Interfaz web SHALL volver a mostrar el menú completo.
5. WHEN el usuario recarga la página THEN la Interfaz web SHALL recordar si el menú estaba colapsado o expandido.
6. WHEN la pantalla mide menos de 768 px THEN la Interfaz web SHALL ocultar el menú y mostrar un botón de menú que lo abra como panel superpuesto; al elegir una opción el panel SHALL cerrarse.
7. WHEN el usuario elige una opción del menú THEN la Interfaz web SHALL resaltar la opción activa y SHALL cambiar la URL (`/jardin`, `/lista`, `/dominios`, `/radar` o `/guia`; `/radar` lo agrega la spec `cert-radar`), para que cada vista se pueda abrir con un enlace directo.
8. WHEN el usuario navega con teclado THEN todas las opciones del menú y el botón de colapsar SHALL ser accesibles con Tab y Enter.
9. WHEN se muestra el botón de colapsar o expandir THEN la Interfaz web SHALL mostrarlo solo con un ícono (sin texto), con un nombre accesible para lectores de pantalla y un tooltip que diga "Colapsar menú" o "Expandir menú".
10. WHEN se muestra el menú THEN ningún otro elemento de la pantalla SHALL taparlo ni superponerse a sus botones.

### Requirement 3: Vistas disponibles

**User Story:** Como usuario, quiero ver mis certificados de distintas formas, para elegir entre una vista divertida y una vista con datos detallados.

#### Acceptance Criteria

1. WHEN el usuario elige "Jardín" en el menú THEN la Interfaz web SHALL mostrar la vista del jardín descrita en el Requirement 6.
2. WHEN el usuario elige "Lista" en el menú THEN la Interfaz web SHALL mostrar una tabla con dominio, emisor, fecha de vencimiento, días restantes y estado.
3. WHEN el usuario está en la vista "Lista" y presiona el encabezado de una columna THEN la Interfaz web SHALL ordenar la tabla por esa columna.
4. WHEN el usuario elige "Mis dominios" en el menú THEN la Interfaz web SHALL mostrar la pantalla de gestión de dominios descrita en el Requirement 4.
5. WHEN el usuario cambia de vista THEN la Interfaz web SHALL mostrar los mismos datos de la última revisión, sin volver a consultar los certificados.
6. WHERE se agregue la Fase 2 THEN el menú SHALL poder incorporar nuevas vistas (como "Radar") sin cambiar la estructura de las existentes.
7. WHEN el usuario elige "Guía" en el menú THEN la Interfaz web SHALL mostrar la guía de estados descrita en el Requirement 14. El menú SHALL mostrar las opciones en este orden: "Jardín", "Lista", "Mis dominios", "Radar" y "Guía" ("Radar" lo agrega la spec `cert-radar`, Requirement 3.1).

### Requirement 4: Gestión de la lista de dominios

**User Story:** Como usuario, quiero agregar y quitar desde la interfaz los dominios que quiero vigilar, para armar mi propia lista sin tocar archivos ni código.

#### Acceptance Criteria

1. WHEN el usuario escribe un dominio en el campo "Agregar dominio" y lo confirma THEN el Sistema SHALL agregarlo a Mi lista y SHALL revisar su certificado de inmediato.
2. WHEN el usuario pega varios dominios a la vez, separados por saltos de línea, comas o espacios THEN el Sistema SHALL agregar cada dominio válido por separado.
3. WHEN el usuario escribe una URL completa (por ejemplo `https://github.com/usuario`) THEN el Sistema SHALL extraer solo el nombre del dominio (`github.com`).
4. WHEN un dominio incluye un puerto (por ejemplo `ejemplo.com:8443`) THEN el Sistema SHALL usar ese puerto; en caso contrario SHALL usar el puerto 443.
5. IF el texto ingresado no es un nombre de dominio válido THEN la Interfaz web SHALL no agregarlo y SHALL indicarlo en el resumen del Requirement 4.12, junto al campo.
6. IF el dominio es un Dominio repetido THEN la Interfaz web SHALL no duplicarlo y SHALL indicarlo en el resumen del Requirement 4.12, junto al campo.
7. WHEN el usuario presiona "Quitar" en un dominio THEN el Sistema SHALL eliminarlo de Mi lista y de todas las vistas.
8. IF Mi lista tiene tantos dominios como el Límite de Mi lista THEN la Interfaz web SHALL desactivar el campo "Agregar dominio", su botón "Agregar" y el botón "Importar archivo .txt", sin quitarlos de la pantalla, y SHALL mostrar justo arriba del campo "Agregar dominio" un aviso informativo (no de error) que explique que están desactivados porque Mi lista está llena y que hay que quitar algún dominio para agregar otro (ver Requirement 4.13 y 4.14).
9. WHEN el usuario cierra el navegador y vuelve a abrir la aplicación en el mismo navegador THEN el Sistema SHALL conservar Mi lista.
10. WHEN un usuario abre la aplicación por primera vez y Mi lista está vacía THEN el Sistema SHALL mostrar la Lista de ejemplo (por ejemplo `github.com`, `wikipedia.org`, `expired.badssl.com`) y una invitación a agregar sus propios dominios.
11. WHEN el usuario presiona "Exportar lista (.txt)" THEN el Sistema SHALL descargar Mi lista como archivo de texto; WHEN el usuario importa ese archivo y confirma la vista previa THEN el Sistema SHALL agregar los dominios que contiene (ver Requirement 16.9 a 16.13).
12. WHEN el usuario agrega, pega o importa uno o más dominios THEN la Interfaz web SHALL mostrar un resumen con la cantidad de dominios agregados y, por separado, la cantidad omitida por cada motivo (repetido, inválido o por encima del Límite de Mi lista), con una lista desplegable por motivo en lugar de mostrar todos los dominios en un solo párrafo; IF se omitió algún dominio THEN el resumen SHALL mostrarse como advertencia, y en caso contrario como confirmación.
13. WHEN Mi lista llega exactamente al Límite de Mi lista sin omitir ningún dominio THEN la Interfaz web SHALL mostrar un aviso informativo, no un mensaje de error.
14. IF un texto pegado o una importación contiene más dominios válidos de los que caben en Mi lista THEN el Sistema SHALL agregar solo los que caben, en el orden en que aparecen, y la Interfaz web SHALL mostrar un error que indique cuántos dominios no se agregaron por el Límite de Mi lista.
15. El Sistema SHALL definir el Límite de Mi lista y el Límite por petición cada uno en un único valor de configuración, con 50 por defecto, de modo que cambiar cualquiera de los dos no requiera modificar el código en más de un lugar.
16. WHEN Mi lista tiene más dominios que el Límite por petición THEN el Sistema SHALL revisar todos los dominios de Mi lista y SHALL mostrar los resultados igual que si fueran una sola revisión.

### Requirement 5: Obtención del certificado

**User Story:** Como usuario, quiero que el Sistema obtenga automáticamente el certificado de cada dominio, para conocer su fecha de vencimiento sin revisarla a mano.

#### Acceptance Criteria

1. WHEN la Interfaz web necesita revisar dominios THEN la Interfaz web SHALL pedírselo a la API, y la API SHALL ejecutar el Verificador en el servidor.
2. WHEN el Verificador revisa un dominio THEN el Verificador SHALL abrir una conexión TLS usando SNI con el nombre del dominio y obtener el certificado que entrega el servidor.
3. WHEN el Verificador obtiene un certificado THEN el Verificador SHALL extraer como mínimo: fecha `notAfter`, fecha `notBefore`, emisor (issuer), nombre común (CN) y nombres alternativos (SAN).
4. WHEN el certificado está vencido, es autofirmado o no coincide con el dominio THEN el Verificador SHALL igualmente leer sus datos y registrar el motivo del problema, en lugar de descartarlo.
5. IF la conexión no se completa en 10 segundos THEN el Verificador SHALL cancelarla y marcar el dominio con estado `ERROR` y motivo `timeout`.
6. IF el dominio no resuelve por DNS o rechaza la conexión THEN el Verificador SHALL marcar el dominio con estado `ERROR` y el motivo correspondiente.
7. WHEN falla la revisión de un dominio THEN el Sistema SHALL continuar revisando los demás.
8. WHEN se piden varios dominios a la vez THEN el Verificador SHALL revisarlos de forma concurrente, con un máximo configurable de conexiones simultáneas (por defecto 10).
9. WHEN un dominio ya se revisó hace menos de 1 hora THEN la API SHALL devolver el resultado guardado en caché en lugar de conectarse de nuevo.
10. WHEN el certificado no tiene nombre de titular (subject vacío, como en `no-subject.badssl.com`) THEN el Verificador SHALL leer igualmente sus datos, SHALL dejar vacío el nombre común (CN) y SHALL asignar el estado según los días restantes, sin marcarlo como `ERROR`.

### Requirement 6: Vista del jardín

**User Story:** Como usuario, quiero ver mis dominios como un jardín de plantas, para entender el estado de los certificados de forma visual y divertida.

#### Acceptance Criteria

1. WHEN el usuario abre la vista "Jardín" THEN la Interfaz web SHALL mostrar una planta por cada dominio de Mi lista, con el nombre del dominio y los días restantes.
2. WHEN un dominio tiene estado `SANA` THEN la Interfaz web SHALL mostrar una planta verde y florecida, una margarita lila (ver Requirement 15).
3. WHEN un dominio tiene estado `MARCHITA` THEN la Interfaz web SHALL mostrar una planta inclinada y de color ámbar.
4. WHEN un dominio tiene estado `SECA` THEN la Interfaz web SHALL mostrar una planta seca y gris.
5. WHEN un dominio tiene estado `PODRIDA` THEN la Interfaz web SHALL mostrar una planta corrompida (oscura, con hongos o espinas y un borde rojo de peligro) y, en dos líneas, el texto "Vencido hace" y los días que lleva vencido (por ejemplo "Vencido hace" / "12 días"; ver Requirement 15.2).
6. WHEN un dominio tiene estado `PODRIDA` THEN la Interfaz web SHALL distinguirla de las demás plantas con algo más que el color (por ejemplo un ícono de peligro), para que sea reconocible por personas con daltonismo.
7. WHEN un dominio tiene estado `ERROR` THEN la Interfaz web SHALL mostrar una maceta vacía con un ícono de alerta y el motivo del error (motivo corto en la tarjeta y completo en el detalle; ver Requirement 15.8).
8. WHEN el usuario selecciona una planta THEN la Interfaz web SHALL mostrar el detalle del certificado: emisor, fechas de validez, SAN y fecha de la última revisión.
9. WHEN se muestra el jardín THEN la Interfaz web SHALL ordenar las plantas de la más urgente a la más sana (`PODRIDA`, `ERROR`, `SECA`, `MARCHITA`, `SANA`).
10. WHEN se muestra el jardín THEN la Interfaz web SHALL incluir una leyenda que explique qué significa cada estado.
11. WHEN el estado de una planta cambia entre revisiones THEN la Interfaz web SHALL animar la transición de la planta.
12. WHEN un dominio se está revisando THEN la Interfaz web SHALL mostrar una maceta con una animación de carga en su lugar.

### Requirement 7: Clasificación del estado de salud

**User Story:** Como usuario, quiero que cada certificado tenga un estado claro según los días que le quedan, para saber de un vistazo cuáles necesitan atención.

#### Acceptance Criteria

1. WHEN los días restantes son mayores a 30 THEN el Sistema SHALL asignar el estado `SANA`.
2. WHEN los días restantes están entre 8 y 30, ambos incluidos, THEN el Sistema SHALL asignar el estado `MARCHITA`.
3. WHEN los días restantes están entre 0 y 7, ambos incluidos, y el certificado todavía no ha vencido THEN el Sistema SHALL asignar el estado `SECA`.
4. WHEN el certificado está vencido THEN el Sistema SHALL asignar el estado `PODRIDA`, sin importar si el certificado tiene otros problemas (autofirmado o con un dominio que no coincide).
5. WHEN la revisión del dominio falló y no se pudo leer ningún certificado THEN el Sistema SHALL asignar el estado `ERROR`.
6. WHEN se calculan los días restantes THEN el Sistema SHALL usar la hora UTC y redondear hacia abajo al día entero.

### Requirement 8: Actualización de las revisiones

**User Story:** Como usuario, quiero que los datos estén al día sin tener que pensar en ello, y poder forzar una revisión cuando quiera.

#### Acceptance Criteria

1. WHEN el usuario abre la aplicación THEN el Sistema SHALL revisar todos los dominios de Mi lista.
2. WHILE la aplicación permanece abierta THEN el Sistema SHALL volver a revisar Mi lista cada 6 horas.
3. WHEN el usuario presiona "Revisar ahora" THEN el Sistema SHALL revisar de nuevo todos los dominios de Mi lista, respetando la caché del Requirement 5.
4. WHEN se muestra cualquier vista del jardín ("Jardín", "Lista", "Mis dominios" y "Guía") THEN la Interfaz web SHALL indicar la fecha y hora de la última revisión. La vista "Radar" no la muestra, porque no se refiere a sus datos (spec `cert-radar`, Requirement 13.6).

### Requirement 9: Seguridad de la API

**User Story:** Como dueña del proyecto, quiero que la API no se pueda usar para llegar a direcciones internas, para que la aplicación ya sea segura cuando la publique.

#### Acceptance Criteria

1. IF un dominio resuelve a una dirección IP privada, de loopback, link-local o de metadatos de la nube (por ejemplo `10.0.0.0/8`, `127.0.0.0/8`, `169.254.169.254`) THEN la API SHALL rechazar la revisión y SHALL devolver el estado `ERROR` con motivo `dirección no permitida`.
2. IF una petición incluye más dominios que el Límite por petición (Requirement 4.15) THEN la API SHALL rechazarla con un error de validación.
3. WHEN el Verificador se conecta a un dominio THEN el Verificador SHALL solo completar el handshake TLS y leer el certificado, sin enviar peticiones HTTP ni descargar contenido.

### Requirement 10: Pruebas

**User Story:** Como desarrolladora, quiero pruebas automáticas ligadas a cada requisito, para comprobar que la implementación cumple la spec.

#### Acceptance Criteria

1. WHEN se ejecuta la suite de pruebas THEN el Sistema SHALL incluir pruebas unitarias para cada umbral del Requirement 7, incluidos los valores límite (30, 8 y 7 días) y el paso de `SECA` a `PODRIDA` (un certificado que vence en 1 segundo frente a uno que venció hace 1 segundo).
2. WHEN se ejecutan las pruebas de integración (`npm run test:integration`, aparte de `npm test` porque necesitan internet) THEN el Sistema SHALL incluir pruebas contra `expired.badssl.com`, `self-signed.badssl.com` y `wrong.host.badssl.com`.
3. WHEN se prueba la lógica de fechas THEN las pruebas SHALL usar un reloj simulado, para no depender de la fecha real.
4. WHEN se prueba la API THEN las pruebas SHALL verificar que se rechazan las direcciones IP privadas del Requirement 9.
5. WHEN se prueba la Interfaz web THEN las pruebas SHALL cubrir colapsar y expandir el menú, cambiar de vista y agregar y quitar dominios.

### Requirement 11: Comando de terminal

**User Story:** Como desarrolladora, quiero revisar dominios desde la terminal, para probar el Verificador sin abrir la interfaz web y poder automatizarlo después.

#### Acceptance Criteria

1. WHEN la usuaria ejecuta `npm run check -- <dominio> [<dominio>...]` THEN el Sistema SHALL revisar esos dominios y mostrar una tabla con dominio, fecha de vencimiento, días restantes y estado.
2. WHEN no se pasan dominios THEN el Sistema SHALL revisar la Lista de ejemplo.
3. WHERE se pase el flag `--json` THEN el Sistema SHALL imprimir los resultados en formato JSON.
4. WHEN al menos un dominio tiene estado `SECA`, `PODRIDA` o `ERROR` THEN el comando SHALL terminar con código de salida distinto de 0; en caso contrario SHALL terminar con código 0.
5. WHEN el comando revisa dominios THEN SHALL usar el mismo Verificador, clasificación y bloqueo de IPs que la API.

### Requirement 12: Modo claro y oscuro

**User Story:** Como usuario, quiero elegir entre modo claro y modo oscuro, para usar la aplicación cómodamente a cualquier hora.

#### Acceptance Criteria

1. WHEN el usuario abre la aplicación por primera vez THEN la Interfaz web SHALL usar el modo (claro u oscuro) que tenga configurado su sistema.
2. WHEN el usuario presiona el botón de cambio de modo THEN la Interfaz web SHALL cambiar entre modo claro y modo oscuro de inmediato, sin recargar la página.
3. WHEN el usuario recarga la página o vuelve a abrir la aplicación THEN la Interfaz web SHALL recordar el modo elegido, sin mostrar un parpadeo del otro modo al cargar.
4. WHEN se muestra el botón de cambio de modo THEN la Interfaz web SHALL indicar con un ícono el modo al que se va a cambiar y SHALL tener un nombre accesible.

### Requirement 13: Idioma español e inglés

**User Story:** Como usuario, quiero cambiar el idioma de la interfaz entre español e inglés, para que la aplicación la pueda usar cualquier persona.

#### Acceptance Criteria

1. WHEN el usuario abre la aplicación por primera vez THEN la Interfaz web SHALL mostrarse en español.
2. WHEN el usuario elige otro idioma en el selector de idioma THEN la Interfaz web SHALL mostrar todos sus textos en ese idioma de inmediato, sin recargar la página ni volver a revisar los certificados.
3. WHEN el usuario recarga la página THEN la Interfaz web SHALL recordar el idioma elegido.
4. WHEN cambia el idioma THEN las fechas, los nombres de los estados, los motivos de error y los textos de los reportes exportados SHALL mostrarse en ese idioma.
5. WHEN cambia el idioma THEN la Interfaz web SHALL actualizar el idioma declarado de la página, para que los lectores de pantalla lo pronuncien bien.

### Requirement 14: Guía de estados

**User Story:** Como usuario, quiero una sección que explique todos los estados de las plantas, para consultarlos en cualquier momento aunque ya tenga mis propios dominios.

#### Acceptance Criteria

1. WHEN el usuario elige "Guía" en el menú THEN la Interfaz web SHALL mostrar la vista `/guia` con todos los estados: Sana, Marchita, Seca, Podrida y Error.
2. WHEN se muestra la guía THEN cada estado SHALL incluir su planta, su nombre, su ícono y la regla que lo define (por ejemplo "más de 30 días para que venza").
3. WHEN se muestra la guía THEN la Interfaz web SHALL incluir un jardín de muestra con datos simulados, claramente marcado como ejemplo, donde aparezca al menos una planta de cada estado.
4. WHEN el usuario ya agregó dominios propios THEN la guía SHALL seguir disponible en el menú y SHALL mostrar el mismo contenido.
5. WHEN se muestra la Lista de ejemplo THEN la Interfaz web SHALL incluir al menos un dominio que produzca el estado Error, y SHALL incluir un enlace a la guía para ver todos los estados.
6. WHEN se muestra la guía THEN SHALL incluir, después del jardín de muestra, la sección "Radar del jardín" que define el Requirement 3.5 de la spec `cert-radar`. Las secciones anteriores de la guía SHALL conservar su orden.

### Requirement 15: Diseño de las plantas y del contenido

**User Story:** Como usuario, quiero que las plantas y las pantallas se vean ordenadas y legibles, para entender el jardín de un vistazo en cualquier modo.

#### Acceptance Criteria

1. WHEN un dominio tiene estado Sana THEN la Interfaz web SHALL mostrar siempre la misma planta: una margarita lila de cinco pétalos.
2. WHEN se muestra la tarjeta de un dominio en el jardín o en el jardín de muestra THEN la Interfaz web SHALL mostrar debajo del nombre dos líneas: una etiqueta pequeña y, en la línea siguiente, un valor en negrita, según esta tabla:

   | Estado | Etiqueta (es / en) | Valor (es / en) |
   |---|---|---|
   | Sana, Marchita, Seca | "Expira en" / "Expires in" | días restantes: "74 días" / "74 days" |
   | Podrida, vencido hace 1 día o más | "Vencido hace" / "Expired" | "12 días" / "12 days ago" |
   | Podrida, vencido hace menos de 1 día | "Vencido" / "Expired" | "hoy" / "today" |
   | Error | "Error" / "Error" | motivo corto (Requirement 15.8) |
   | Revisando | "Revisando…" / "Checking…" | "—" |

3. WHEN un dominio tiene estado Podrida THEN la tarjeta SHALL tener el borde rojo de peligro; en modo claro SHALL usar un fondo claro (no negro), y en modo oscuro SHALL usar un fondo más claro que el fondo de la página, con una relación de contraste de al menos 3:1 entre el fondo y el tallo y las espinas de la planta, y de al menos 4.5:1 entre el fondo y los textos de la tarjeta.
4. WHEN el nombre de un dominio no cabe en una línea THEN la Interfaz web SHALL cortarlo después de un punto (por ejemplo "tienda.example." / "com") y no en medio de una palabra.
5. WHEN se muestra cualquier vista en una pantalla ancha THEN el contenido SHALL ocupar todo el ancho disponible junto al menú, sin dejar una franja vacía a la derecha.
6. WHEN se muestra el selector de idioma THEN SHALL tener el mismo estilo que los demás botones de la barra superior (bordes, colores y modo oscuro), sin la lista desplegable nativa del navegador.
7. WHEN se muestran varias tarjetas en una misma cuadrícula THEN todas SHALL tener la misma altura, sin importar el estado ni el largo del dominio, y la zona de texto (nombre, etiqueta y valor) SHALL no contener íconos ni emojis; el nombre SHALL ocupar como máximo dos líneas y, si no cabe, SHALL terminar en "…" y mostrar el nombre completo al pasar el cursor y en el nombre accesible de la tarjeta.
8. WHEN un dominio tiene estado Error THEN la tarjeta SHALL mostrar un motivo corto de hasta tres palabras en el idioma elegido (por ejemplo "Timeout", "DNS", "IP no permitida"), y el detalle del certificado SHALL mostrar el motivo completo.

### Requirement 16: Importar y exportar

**User Story:** Como usuario, quiero saber qué archivos puedo importar, revisar qué se va a agregar antes de confirmarlo y poder descargar un reporte de mis certificados, para compartir el estado de mis dominios.

#### Acceptance Criteria

1. WHEN se muestra el botón "Importar" THEN la Interfaz web SHALL indicar junto a él qué archivo acepta: un archivo de texto `.txt` con un dominio por línea (también se aceptan comas o espacios), como el que se descarga con "Exportar lista".
2. IF el usuario elige un archivo que no es `.txt` THEN la Interfaz web SHALL mostrar un error que explique qué tipo de archivo se acepta y SHALL no agregar nada.
3. WHEN el usuario presiona "Exportar lista (.txt)" THEN el Sistema SHALL descargar Mi lista como archivo de texto, con un dominio por línea.
4. WHEN el usuario presiona "Reporte CSV" THEN el Sistema SHALL descargar un archivo `.csv` con una fila por dominio y las columnas dominio, estado, días restantes, válido desde, válido hasta, emisor, problemas y última revisión, que se abra correctamente en Excel y Google Sheets (incluidas tildes y eñes).
5. WHEN el usuario presiona "Reporte PDF" THEN el Sistema SHALL abrir el diálogo de impresión del navegador con un reporte limpio (sin menú ni botones) que se pueda guardar como PDF.
6. WHEN se genera un reporte THEN el reporte SHALL incluir la fecha de generación y los datos de la última revisión, sin volver a consultar los certificados.
7. IF un valor del reporte CSV empieza con `=`, `+`, `-` o `@` THEN el Sistema SHALL escaparlo para que una hoja de cálculo no lo ejecute como fórmula.
8. WHEN se muestra la vista "Lista" THEN la Interfaz web SHALL ofrecer también los botones "Reporte CSV" y "Reporte PDF".
9. WHEN el usuario elige un archivo `.txt` válido para importar THEN la Interfaz web SHALL mostrar una vista previa antes de agregar nada, con: el nombre del archivo, la cantidad de dominios que se agregarían, la cantidad de dominios repetidos, inválidos y por encima del Límite de Mi lista, y una lista desplegable por cada grupo.
10. WHEN se muestra la vista previa THEN la Interfaz web SHALL ofrecer los botones "Importar <n> dominio(s)" (en singular si n es 1) y "Cancelar", traducidos al idioma elegido, y SHALL no agregar ningún dominio hasta que el usuario confirme.
11. WHEN el usuario presiona "Cancelar" o cierra la vista previa THEN Mi lista SHALL quedar exactamente igual que antes.
12. IF el archivo no contiene ningún dominio para agregar THEN la vista previa SHALL indicar la cantidad por cada motivo (archivo vacío, repetidos, inválidos o por encima del Límite de Mi lista) y SHALL no mostrar el botón de importar.
13. WHEN el usuario confirma la importación THEN el Sistema SHALL volver a calcular los dominios contra Mi lista actual, SHALL agregarlos una sola vez aunque se presione el botón más de una vez, SHALL revisar sus certificados de inmediato (Requirement 4.1) y SHALL mostrar el resumen del Requirement 4.12 con los números finales.
14. WHEN se muestra la vista previa THEN la Interfaz web SHALL mostrarla como un panel dentro de la sección "Importar" de "Mis dominios" (no como una ventana encima del contenido), SHALL mover el foco a ese panel, SHALL permitir cerrarlo con "Cancelar" o con la tecla Esc y, al cerrarlo, SHALL devolver el foco al botón "Importar archivo .txt".
15. IF el usuario elige un archivo de más de 100 KB THEN la Interfaz web SHALL mostrar un error de tamaño antes de la vista previa y SHALL no agregar nada, igual que con un archivo que no es `.txt` (Requirement 16.2).

## Out of Scope

### Publicación (más adelante)

- Despliegue en la nube y dominio propio con HTTPS.
- Pipeline de despliegue automático.
- Rate limiting por IP de origen y restricción de CORS.

### Fase 2

El radar en vivo de Certificate Transparency y la detección de dominios sospechosos de phishing ya no están fuera de alcance del proyecto: se especifican en la spec `cert-radar`. Siguen fuera de alcance de esta spec:

- Notificaciones por email, Slack o Telegram.
- Cuentas de usuario y sincronización de Mi lista entre dispositivos.
