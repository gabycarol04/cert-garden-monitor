# Requirements Document

## Introduction

**Cert Radar** es la Fase 2 de Cert Garden Monitor. Agrega una vista "Radar" que muestra en vivo los certificados TLS que se emiten en el mundo, tomados de los logs públicos de **Certificate Transparency (CT)**, y resalta dos tipos de hallazgos:

1. **Dominios sospechosos de phishing:** dominios recién certificados que imitan a una marca conocida (por ejemplo `paypa1-login.com` o `bancoejemplo-seguro.example`).
2. **Emisiones inesperadas:** certificados nuevos para los dominios que el usuario ya vigila en su jardín, que podrían indicar un error de configuración o un ataque.

El radar es una herramienta de **observación y aprendizaje**. Solo lee datos públicos de los logs de CT. Nunca visita, contacta ni reporta los dominios que detecta.

Esta spec depende de la spec `cert-garden-monitor` (MVP). Los requisitos que modifican requisitos del MVP lo indican explícitamente. La vista Radar sigue las mismas reglas que el resto de la aplicación:
- modo claro y oscuro (Requirement 12 del MVP);
- idioma español e inglés (Requirement 13 del MVP);
- diseño: cortes de dominios largos, ancho completo y estilo de la barra superior (Requirements 15.4, 15.5 y 15.6 del MVP);
- exportación CSV (Requirements 16.4 y 16.7 del MVP).

Las reglas de las tarjetas de plantas (Requirements 15.2, 15.3, 15.7 y 15.8 del MVP) no aplican al Radar. El estilo de los dibujos del jardín (Requirements 6.2 a 6.7 y 15.1 del MVP) sí aplica a los íconos e ilustraciones del Radar (Requirement 15.7 de esta spec).

En la interfaz, el Radar usa los nombres de la metáfora del jardín (Requirement 15): "maleza imitadora" para un Dominio sospechoso, "brote en tu terreno" para una Emisión inesperada, "flores protegidas" para la Lista de vigilancia e "invernadero" para el Modo demo. En esta spec se usan los términos técnicos del glosario; cada criterio que muestra un texto en pantalla indica el nombre que ve el usuario.

Para arrancar en local no hace falta ningún servicio externo: si no hay una Fuente CT configurada, el Radar funciona en Modo demo (Requirement 2.6), como pide el Requirement 1.2 del MVP.

## Glossary

- **Sistema**: la aplicación Cert Garden Monitor completa, incluida la vista Radar.
- **Log de CT**: registro público donde las autoridades certificadoras publican cada certificado que emiten.
- **Fuente CT**: el servicio del que el Sistema recibe en tiempo real los certificados publicados en los logs de CT. Es opcional: se configura fuera del código.
- **Evento**: un certificado recibido de la Fuente CT o del Modo demo, con sus dominios (CN y SAN), emisor, fechas y log de origen.
- **Radar**: la vista que muestra los Eventos en vivo.
- **Lista de vigilancia**: marcas o palabras que el usuario quiere proteger de imitaciones (por ejemplo `paypal`, `bancoejemplo`).
- **Lista de vigilancia inicial**: las marcas que trae el Radar la primera vez que se abre (Requirement 6.1), cada una con sus Dominios oficiales documentados en el diseño.
- **Dominios oficiales**: los Dominios registrados que pertenecen de verdad a una marca (por ejemplo `paypal.com` para `paypal`). Para las marcas de la Lista de vigilancia inicial están documentados en el diseño; para las marcas que agrega el usuario, son los que él escribe, y si no escribe ninguno, la marca no tiene Dominios oficiales.
- **Dominio registrado**: la parte de un dominio que alguien registra a su nombre, según la Public Suffix List (por ejemplo `paypal.com` en `login.paypal.com`, o `banco.com.pa` en `www.banco.com.pa`).
- **Mi lista**: la lista de dominios que el usuario vigila en el jardín (definida en `cert-garden-monitor`).
- **Lista de ejemplo**: la lista predefinida de dominios del MVP que se muestra cuando Mi lista está vacía (Requirement 4.10 del MVP).
- **Puntaje de sospecha**: número de 0 a 100 que indica cuánto se parece un dominio a una imitación de una marca de la Lista de vigilancia.
- **Umbral de sospecha**: el Puntaje de sospecha a partir del cual un dominio se considera sospechoso. Vale 70 por defecto (Requirement 7.3).
- **Dominio sospechoso**: dominio cuyo Puntaje de sospecha es igual o mayor al Umbral de sospecha.
- **Emisión inesperada**: Evento que incluye un dominio vigilado (de Mi lista o, si Mi lista está vacía, de la Lista de ejemplo) o un subdominio de uno de ellos (Requirement 8.1).
- **Hallazgo**: un Dominio sospechoso o una Emisión inesperada.
- **Dominio neutralizado**: forma de mostrar un dominio que impide abrirlo por accidente, reemplazando el último punto por `[.]` (por ejemplo `paypa1-login[.]com`).
- **Modo demo**: modo en que el Sistema reproduce Eventos grabados en lugar de conectarse a la Fuente CT.
- **Conexión del Radar**: la conexión entre un navegador y el servidor mientras la vista Radar está abierta en una pestaña. Cada pestaña abierta es una Conexión del Radar distinta. No confundir con la conexión del servidor con la Fuente CT (Requirement 1.1 a 1.6).

## Requirements

### Requirement 1: Conexión a la fuente de Certificate Transparency

**User Story:** Como usuaria, quiero que el radar reciba los certificados nuevos en tiempo real, para ver qué se está emitiendo en el mundo en este momento.

#### Acceptance Criteria

1. WHEN el usuario abre la vista Radar, hay una Fuente CT configurada y el modo con que empieza es "En vivo" (Requirement 2.9) THEN el Sistema SHALL conectarse a ella y empezar a mostrar Eventos.
2. La dirección de la Fuente CT SHALL poder configurarse sin modificar el código, para usar un servicio público o uno propio, y SHALL ser opcional: el Sistema SHALL arrancar sin ella (ver Requirement 2.6).
3. WHEN ningún usuario tiene la vista Radar abierta THEN el servidor SHALL cerrar la conexión con la Fuente CT dentro de los 30 segundos siguientes.
4. IF la conexión con la Fuente CT se pierde THEN el Sistema SHALL reintentar la conexión con espera creciente (1, 2, 4, 8, 16 y luego cada 30 segundos) y SHALL mostrar el estado "Reconectando".
5. WHILE el Sistema está conectado a la Fuente CT THEN el Radar SHALL mostrar el estado "En vivo"; WHILE reintenta la conexión (criterio 4), SHALL mostrar "Reconectando"; WHILE el Radar funciona en Modo demo, SHALL mostrar "Invernadero (modo demo)". En los estados "Reconectando" e "Invernadero (modo demo)" SHALL mostrar también la hora del último Evento recibido de la Fuente CT, si hubo alguno.
6. IF la Fuente CT no envía ningún Evento durante 60 segundos THEN el Sistema SHALL tratar la conexión como perdida y aplicar el criterio 4.
7. IF un Evento llega incompleto o con un formato inválido THEN el Sistema SHALL descartarlo sin interrumpir el flujo y SHALL contarlo en un contador de Eventos descartados.

8. WHEN la Interfaz web recibe datos del Radar THEN SHALL recibirlos del servidor del Sistema, y nunca conectarse directamente desde el navegador a la Fuente CT. El servidor SHALL enviar a cada navegador solo: sus Hallazgos, una muestra de como máximo 10 Eventos normales por segundo, los contadores globales (Requirement 4.2 y 4.6) y, si hay una búsqueda activa, como máximo 20 coincidencias por segundo con el total del último minuto (Requirement 5.1 y 5.9).
9. IF se pierde la Conexión del Radar THEN la Interfaz web SHALL reintentarla con la misma espera creciente del criterio 4, SHALL mostrar "Reconectando", SHALL volver a enviar sus listas y su búsqueda activa al reconectarse (Requirement 10.9) y SHALL avisar que los Hallazgos de ese intervalo no se recuperan.
### Requirement 2: Modo demo

**User Story:** Como usuaria, quiero poder usar el radar sin conexión a la Fuente CT, para hacer demostraciones, probar la app y que funcione aunque el servicio externo falle.

#### Acceptance Criteria

1. WHERE el Modo demo esté activado THEN el Sistema SHALL reproducir Eventos desde un archivo grabado incluido en el proyecto, a un ritmo configurable (por defecto 20 Eventos por segundo), y al terminar SHALL volver a empezar.
2. WHEN el Modo demo está activo THEN el Radar SHALL mostrar de forma visible la etiqueta "Invernadero (modo demo)" (en inglés, "Greenhouse (demo mode)").
3. WHEN se incluye el archivo grabado THEN SHALL contener al menos 1.000 Eventos, con ejemplos de Dominios sospechosos para cada señal del Requirement 7.2 y Emisiones inesperadas para dominios de la Lista de ejemplo del MVP que tienen certificado (por ejemplo `github.com` y `wikipedia.org`). Los Dominios sospechosos SHALL ser inventados, con terminaciones reservadas que no existen en internet (`.example` o `.test`); el archivo SHALL no contener ningún dominio de phishing real. Los Eventos legítimos y las Emisiones inesperadas SHALL poder usar dominios reales.
4. IF la Fuente CT configurada no está disponible al abrir el Radar durante más de 30 segundos THEN el Sistema SHALL ofrecer al usuario cambiar al Modo demo, sin cambiar automáticamente.
5. WHEN se ejecutan las pruebas automáticas THEN SHALL usar el Modo demo y nunca la Fuente CT real.
6. IF no hay ninguna Fuente CT configurada THEN el Radar SHALL arrancar en Modo demo, SHALL mostrar la etiqueta del criterio 2 y SHALL mostrar un aviso de una línea que explique cómo configurar una Fuente CT real.
7. IF el usuario cambió al Modo demo (criterio 4) y la Fuente CT vuelve a estar disponible THEN el Radar SHALL seguir en Modo demo y SHALL ofrecer volver a "En vivo", sin cambiar automáticamente.
8. WHERE hay una Fuente CT configurada THEN el Radar SHALL mostrar siempre un control para elegir entre "En vivo" e "Invernadero (modo demo)", y el cambio SHALL aplicarse solo a esa Conexión del Radar, sin afectar a otros usuarios ni a otras pestañas ya abiertas.
9. WHEN el usuario elige un modo (criterio 8, o los ofrecimientos de los criterios 4 y 7) THEN el Sistema SHALL recordarlo en ese navegador, igual que el modo oscuro, el idioma y el estado del menú, y SHALL usarlo cada vez que se abra el Radar. IF el usuario nunca eligió un modo y hay una Fuente CT configurada THEN el Radar SHALL empezar en "En vivo". IF no hay ninguna Fuente CT configurada THEN el Radar SHALL empezar en "Invernadero (modo demo)" (criterio 6), aunque el usuario hubiera elegido "En vivo", y SHALL conservar esa elección guardada para cuando vuelva a haber una Fuente CT.

### Requirement 3: Vista Radar en el menú

**User Story:** Como usuaria, quiero entrar al radar desde el mismo menú lateral, para que se sienta parte de la misma app.

> Este requisito modifica los Requirements 2, 3 y 14 de `cert-garden-monitor`:
> - **Requirement 2.7 del MVP:** se agrega la URL `/radar`.
> - **Requirement 3.7 del MVP:** el orden del menú pasa a ser "Jardín", "Lista", "Mis dominios", "Radar" y "Guía".
> - **Requirement 14 del MVP:** la Guía suma una sección "Radar del jardín".
> - **Requirement 2 del MVP:** la opción "Radar" muestra un indicador de Emisiones inesperadas sin revisar (ver criterio 8.6 de esta spec).

#### Acceptance Criteria

1. WHEN el Sistema muestra el menú lateral THEN SHALL incluir la opción "Radar" (en inglés, "Radar") con su ícono, después de "Mis dominios" y antes de "Guía", y su URL SHALL ser `/radar`. El título de la vista, en la barra superior, SHALL ser "Radar del jardín" (Requirement 15.1).
2. WHEN el usuario abre la vista Radar THEN la Interfaz web SHALL mostrar, de arriba hacia abajo: la franja decorativa (Requirement 15.4), el aviso de uso responsable (Requirement 10.4), el aviso de Modo demo si corresponde (Requirement 2.6), la explicación de la primera visita si corresponde (criterio 4), el estado de la conexión, los contadores, los filtros y el flujo de Eventos.
3. WHEN el menú está colapsado o la app se ve en móvil THEN la opción "Radar" SHALL comportarse igual que las demás opciones del menú.
4. WHEN el usuario visita el Radar por primera vez THEN la Interfaz web SHALL mostrar una explicación breve de qué es Certificate Transparency y qué significan los colores, con un enlace a la Guía, que se puede cerrar y no vuelve a aparecer.
5. WHEN el usuario abre la vista "Guía" THEN SHALL incluir una sección "Radar del jardín" que explique qué es Certificate Transparency, qué significa cada color del flujo, cada término de la metáfora con su término técnico (Requirement 15.9), qué es un brote en tu terreno, cada señal de sospecha del Requirement 7.2 con un ejemplo neutralizado y qué significa que el radar esté lleno (Requirement 10.11), con un enlace directo a esa parte de la sección.

### Requirement 4: Flujo de eventos en vivo

**User Story:** Como usuaria, quiero ver los certificados que van llegando, para entender cuántos se emiten y detectar a simple vista los que importan.

#### Acceptance Criteria

1. WHEN llega un Evento THEN el Radar SHALL mostrarlo arriba del flujo con: hora local del navegador (HH:MM:SS), dominio principal, cantidad de dominios adicionales del SAN y emisor.
2. WHEN la Fuente CT envía más de 10 Eventos por segundo THEN el servidor SHALL enviar a cada navegador todos sus Hallazgos y, además, como máximo 10 Eventos normales por segundo elegidos entre los recibidos; el Radar SHALL mostrar en el flujo solo lo que recibe, con los Hallazgos siempre incluidos en el flujo (nunca descartados por la muestra), y los contadores SHALL seguir contando todos los Eventos con los valores globales que envía el servidor.
3. WHEN el flujo supera 200 filas visibles THEN el Radar SHALL eliminar las más antiguas.
4. WHEN el usuario presiona "Pausar" THEN el flujo SHALL dejar de moverse para poder leerlo, los contadores SHALL seguir actualizándose y el botón SHALL cambiar a "Reanudar".
5. WHEN el usuario pasa el cursor sobre el flujo en escritorio THEN el flujo SHALL pausarse mientras el cursor esté encima.
6. WHEN se muestran los contadores THEN el Radar SHALL incluir: Eventos recibidos en los últimos 60 segundos y total de Eventos desde que se abrió la vista (contadores globales, iguales para todos los usuarios), y Dominios sospechosos y Emisiones inesperadas detectados para este usuario desde que se abrió la vista, con los nombres de la metáfora ("semillas", "malezas imitadoras" y "brotes en tu terreno").
7. WHEN un Evento es una Emisión inesperada THEN su fila SHALL resaltarse en celeste, con un borde punteado, un ícono y la etiqueta "Brote en tu terreno" (en inglés, "Sprout on your plot").
8. WHEN un Evento contiene un Dominio sospechoso THEN su fila SHALL resaltarse en ámbar, con un borde continuo, un ícono de alerta, la etiqueta "Maleza imitadora" (en inglés, "Look-alike weed") y la marca imitada (por ejemplo "Parecida a paypal"; en inglés, "Looks like paypal").
9. WHEN un Evento contiene un Dominio sospechoso THEN todos los dominios de ese Evento SHALL mostrarse como Dominios neutralizados, en el flujo y en el detalle.
10. WHERE el sistema operativo del usuario pida reducir el movimiento THEN el flujo SHALL actualizarse sin animaciones de desplazamiento.
11. WHEN un Evento es una Emisión inesperada THEN su fila SHALL mostrarse solo como Emisión inesperada, aunque alguno de sus dominios se parezca a una marca, según la regla de prioridad del Requirement 8.7.
12. WHEN un Dominio sospechoso tiene caracteres internacionales (punycode, `xn--`) THEN el flujo SHALL mostrarlo con el nombre traducido a sus letras originales y neutralizado (por ejemplo `gоogle[.]example`, con una "о" cirílica), junto a la etiqueta "Usa letras de otro alfabeto" (en inglés, "Uses letters from another alphabet"), y SHALL no mostrar la forma `xn--` en el flujo. El detalle (Requirement 9.1) SHALL mostrar las dos formas, la traducida y la `xn--`, ambas neutralizadas.

### Requirement 5: Filtros

**User Story:** Como usuaria, quiero filtrar el flujo, para concentrarme en lo que me interesa.

#### Acceptance Criteria

1. WHEN el usuario escribe en el filtro de búsqueda un texto de 3 a 100 caracteres y deja de escribir durante 300 milisegundos THEN la Interfaz web SHALL enviar ese texto al servidor, y el servidor SHALL buscarlo en todos los Eventos que lleguen desde ese momento, no solo en la muestra del Requirement 4.2, y SHALL reenviar a ese navegador los que contienen el texto en alguno de sus dominios; el flujo SHALL mostrar solo esas coincidencias.
2. WHEN el usuario activa "Solo hallazgos" THEN el flujo SHALL mostrar solo Dominios sospechosos y Emisiones inesperadas.
3. WHEN el usuario elige uno o más emisores en el filtro de emisor THEN el flujo SHALL mostrar solo Eventos de esos emisores.
4. WHEN hay filtros activos THEN el Radar SHALL indicarlo de forma visible y ofrecer "Limpiar filtros".
5. WHEN se aplican filtros THEN los contadores del Requirement 4.6 SHALL seguir contando todos los Eventos, no solo los filtrados.
6. WHEN el usuario recarga la página THEN el Sistema SHALL conservar el estado de "Solo hallazgos" y SHALL descartar el texto de búsqueda y los emisores elegidos.
7. WHEN el servidor busca el texto del criterio 1 THEN SHALL tratarlo como texto literal, sin distinguir mayúsculas, y SHALL no interpretarlo como expresión regular ni como patrón: los caracteres especiales (por ejemplo `.`, `*`, `+`, `(`, `[` o `\`) SHALL buscarse tal cual, para evitar búsquedas que bloqueen el servidor (ReDoS).
8. IF el texto de búsqueda tiene menos de 3 caracteres THEN la Interfaz web SHALL no enviarlo al servidor, SHALL mostrar el flujo sin filtrar por texto y SHALL indicar "Escribe al menos 3 caracteres para buscar".
9. WHEN hay más de 20 coincidencias por segundo THEN el servidor SHALL reenviar a ese navegador como máximo 20 por segundo, y la Interfaz web SHALL mostrar un contador con el total de coincidencias del último minuto y aclarar que el flujo muestra solo una muestra de ellas.
10. WHEN el usuario cambia el texto de búsqueda, lo borra o se cierra la Conexión del Radar THEN el servidor SHALL descartar la búsqueda anterior de esa Conexión del Radar (ver Requirement 10.9).

### Requirement 6: Lista de vigilancia de marcas

**User Story:** Como usuaria, quiero elegir qué marcas proteger, para detectar imitaciones de las marcas que me importan, incluidas las de mi país.

#### Acceptance Criteria

1. WHEN el usuario abre el Radar por primera vez THEN la Lista de vigilancia SHALL contener la Lista de vigilancia inicial: marcas de uso masivo (por ejemplo `paypal`, `apple`, `microsoft`, `google`, `amazon`, `netflix`, `facebook`, `instagram`, `whatsapp`), cada una con sus Dominios oficiales.
2. WHEN el usuario abre el panel de la Lista de vigilancia, llamado "Flores protegidas" (en inglés, "Protected flowers"), THEN SHALL poder agregar y quitar marcas.
3. WHEN el usuario agrega una marca THEN el Sistema SHALL normalizarla a minúsculas, sin espacios ni tildes, convertir la "ñ" en "n", y SHALL aceptar solo letras de la "a" a la "z", números y guiones, entre 3 y 30 caracteres. IF queda algún otro carácter THEN la Interfaz web SHALL rechazar la marca y explicar qué caracteres se aceptan.
4. IF la marca ya está en la Lista de vigilancia THEN la Interfaz web SHALL avisarlo y no duplicarla.
5. IF la Lista de vigilancia llega a 50 marcas THEN el Sistema SHALL impedir agregar más y mostrar el motivo.
6. WHEN el usuario cierra y vuelve a abrir la app en el mismo navegador THEN el Sistema SHALL conservar su Lista de vigilancia, con los Dominios oficiales de cada marca.
7. WHEN cambia la Lista de vigilancia THEN la detección del Requirement 7 SHALL aplicarse a los Eventos que lleguen desde ese momento, sin reprocesar los anteriores; las filas ya marcadas SHALL conservar su marca aunque se quite la marca de la Lista de vigilancia.
8. WHEN el usuario agrega una marca THEN la Interfaz web SHALL ofrecer un campo opcional "Dominios oficiales", donde el usuario puede escribir uno o más Dominios registrados de esa marca (por ejemplo `bancoejemplo.example`), validados con las reglas de dominio del MVP (Requirements 4.3 a 4.5), convertidos a su Dominio registrado (`www.bancoejemplo.example` se guarda como `bancoejemplo.example`) y hasta 20 por marca. IF el campo queda vacío THEN ningún dominio SHALL tratarse como oficial para esa marca.
9. WHEN el usuario edita una marca de la Lista de vigilancia THEN SHALL poder agregar o quitar sus Dominios oficiales, incluidas las marcas de la Lista de vigilancia inicial.
10. Un dominio de Mi lista SHALL no contar como Dominio oficial de ninguna marca de forma automática. WHEN el usuario agrega una marca y Mi lista tiene dominios cuyo nombre contiene esa marca THEN la Interfaz web SHALL sugerir marcarlos como Dominios oficiales de la marca, y SHALL marcarlos solo si el usuario lo confirma.
11. IF la Lista de vigilancia queda vacía THEN el Radar SHALL indicarlo junto al contador de Dominios sospechosos ("No tienes flores protegidas: no se buscan imitaciones") y SHALL ofrecer "Restaurar lista inicial".

### Requirement 7: Detección de dominios sospechosos

**User Story:** Como usuaria, quiero que el radar detecte dominios que imitan marcas, para aprender cómo se ven las técnicas de phishing reales.

#### Acceptance Criteria

1. WHEN llega un Evento THEN el Sistema SHALL calcular un Puntaje de sospecha para cada dominio del Evento contra cada marca de la Lista de vigilancia, y SHALL quedarse con el puntaje más alto. El Puntaje de sospecha SHALL ser la suma de los pesos de las señales del criterio 2 que se cumplen, con un máximo de 100. Las señales (e) y (f) SHALL sumar solo si se cumple también alguna de las señales (a) a (d) para la misma marca.
2. WHEN se calcula el Puntaje de sospecha THEN el Sistema SHALL considerar como mínimo estas señales, cada una con su peso documentado en el diseño:
   - a. **Marca contenida:** la marca aparece en el dominio como palabra separada (entre puntos o guiones, o al inicio o al final de una etiqueta), o aparece en cualquier posición si tiene 6 o más caracteres, y el Dominio registrado no es uno de los Dominios oficiales de la marca (por ejemplo `paypal.seguridad-cuenta.com`). Esta señal SHALL tener dos pesos, documentados en el diseño:
     - **peso completo**, cuando una etiqueta o una de sus palabras separadas por guiones es exactamente la marca (por ejemplo `paypal.seguridad-cuenta.com` o `apple-id.com`);
     - **peso reducido, menor que el completo**, cuando la marca solo aparece dentro de una palabra más larga que no es la marca (por ejemplo `amazonpedidos-envio.example`) y el dominio no tiene ninguna palabra de engaño de la señal (e). IF la marca aparece dentro de una palabra más larga y el dominio tiene alguna palabra de engaño (por ejemplo `netflixcuenta-renovar.test`) THEN la señal SHALL sumar el peso completo.
     Las coincidencias dentro de una palabra de la Lista de excepciones del criterio 11 (por ejemplo `applebees.com` o `amazonas.com`) SHALL no sumar.
   - b. **Sustitución de caracteres:** la marca aparece con caracteres parecidos (`0`↔`o`, `1`↔`l`↔`i`, `rn`↔`m`, `vv`↔`w`, `5`↔`s`).
   - c. **Error tipográfico:** para marcas de 5 o más caracteres, una etiqueta del dominio, o una de sus palabras separadas por guiones, está a una distancia de edición de 1 de la marca (una letra de más, de menos, cambiada o dos letras intercambiadas; por ejemplo `paypai-login.com`). Esta señal SHALL no sumar cuando esa misma etiqueta o palabra ya cumple la señal (a) para la misma marca (por ejemplo `apples.com`, que contiene `apple` y está a una letra de ella), para no contar dos veces la misma parecida. Su peso SHALL ser el mismo para todas las marcas y SHALL ser menor que el Umbral de sospecha por defecto (70), para que un error tipográfico solo no marque un dominio. IF un mismo cambio de letra cumple a la vez esta señal y la señal (b) para la misma marca (por ejemplo `paypa1.com`, donde el `1` es una sustitución y también una letra cambiada) THEN SHALL sumar solo la señal de mayor peso.
   - d. **Caracteres internacionales (IDN):** una etiqueta del dominio está en punycode (`xn--`) y, al convertirla y reemplazar los caracteres que se confunden con letras latinas, la etiqueta o una de sus palabras separadas por guiones queda igual a la marca o a una distancia de edición de 1.
   - e. **Palabras de engaño:** además de la marca, el dominio contiene, en cualquiera de sus etiquetas, alguna de estas 26 palabras, en cualquier posición de una etiqueta, también pegada a otras palabras (por ejemplo `paypalverificacion.com`): `login`, `secure`, `seguro`, `verify`, `verificar`, `account`, `cuenta`, `update`, `soporte`, `support`, `wallet`, `pago`, `billing`, `gift`, `gifts`, `regalo`, `deals`, `promo`, `premio`, `prime`, `id`, `reembolso`, `refund`, `online`, `auth` o `portal`. Cada palabra SHALL reconocerse también en plural y en otras formas de la misma raíz (por ejemplo `regalos`, `cuentas`, `verificacion`, `verified`, `security` o `seguridad`), según la tabla de raíces del diseño. La palabra `id` SHALL contar solo cuando es una etiqueta completa o una palabra separada por guiones (por ejemplo `apple-id.com` o `id.apple-login.com`), y nunca cuando está al inicio o al final de otra palabra (por ejemplo `applepaid.com`).
   - f. **Estructura anómala:** 4 o más etiquetas antes del Dominio registrado, o 3 o más guiones en una misma etiqueta. En una etiqueta con caracteres internacionales (punycode, que empieza con `xn--`), los guiones SHALL contarse sobre el nombre ya traducido, sin el prefijo `xn--` ni el guion que agrega el formato (por ejemplo `xn--pypal-4ve`, que se traduce a `раypal`, tiene 0 guiones).
3. WHEN el Puntaje de sospecha es igual o mayor al Umbral de sospecha THEN el Sistema SHALL marcar el dominio como Dominio sospechoso. El Umbral de sospecha SHALL valer 70 por defecto y SHALL poder cambiarse en el panel "Flores protegidas" (criterio 6.2) con un control de 50 a 95, de 5 en 5, que se conserva al recargar. IF el valor guardado está fuera de ese rango THEN el Sistema SHALL usar 70.
4. WHEN el Dominio registrado es uno de los Dominios oficiales de la marca (por ejemplo `login.paypal.com` o `www.apple.com`) THEN el Sistema SHALL asignar puntaje 0 para esa marca. La lista de Dominios oficiales de cada marca de la Lista de vigilancia inicial SHALL estar documentada en el diseño.
5. WHEN se marca un Dominio sospechoso THEN el Sistema SHALL guardar los motivos que sumaron puntaje, en lenguaje sencillo (por ejemplo "Usa el número 1 en lugar de la letra l" o "Combina la marca con la palabra login").
6. WHEN el servidor calcula la sospecha para el máximo de Conexiones del Radar simultáneas del Requirement 10.11, cada una con 50 marcas en su Lista de vigilancia, THEN SHALL procesar en promedio cada Evento de hasta 10 dominios, para todas las conexiones juntas, en menos de 1 milisegundo, y cada Evento de hasta 1.000 dominios en menos de 50 milisegundos, medido sobre el archivo del Modo demo y con marcas realistas, es decir, nombres de marcas conocidas que no están escritas en casi todos los dominios de un mismo certificado, para soportar al menos 500 Eventos por segundo. El caso extremo de 500 marcas distintas que coinciden con las palabras más repetidas de un certificado grande queda fuera de esta meta y se documenta como límite conocido en el diseño.
7. WHEN se muestra un Dominio sospechoso THEN la Interfaz web SHALL describirlo como "maleza imitadora", "sospechoso" o "parecido a", y nunca afirmar que es fraudulento o malicioso.
8. IF dos o más marcas empatan en el puntaje más alto THEN el Sistema SHALL quedarse con la que aparece primero en la Lista de vigilancia.
9. WHEN un dominio del Evento es un comodín (por ejemplo `*.paypa1.com`) THEN el Sistema SHALL quitar `*.` antes de calcular el Puntaje de sospecha.
10. WHEN llega un Evento THEN el servidor SHALL calcular los Dominios sospechosos y las Emisiones inesperadas por separado para cada Conexión del Radar abierta, con la Lista de vigilancia y Mi lista que envió ese navegador (Requirement 10.9), y SHALL enviar a cada navegador solo sus propios Hallazgos.
11. **Lista de excepciones:** WHEN la marca, o una parecida a la marca, aparece dentro de una palabra de la Lista de excepciones THEN esa coincidencia SHALL no sumar para las señales (a), (b) y (c) del criterio 2, y el resto del dominio SHALL seguir analizándose (por ejemplo `apple-pineapple.example` sigue sumando por la palabra `apple`). La Lista de excepciones SHALL contener palabras reales que contienen una marca pero no la imitan, al menos: `pineapple`, `crabapple`, `applebees`, `applejack`, `snapple` y `scrapple` para apple; `amazonas`, `amazonia` y `amazonite` para amazon; y `googol` y `googly` para google. SHALL estar documentada en el diseño y SHALL poder ampliarse agregando una palabra en un solo lugar, sin cambiar el resto del código. Cada palabra nueva necesita la aprobación de la dueña del proyecto (Requirement 12.16).

### Requirement 8: Emisiones inesperadas para mis dominios

**User Story:** Como usuaria, quiero enterarme si alguien emite un certificado para uno de mis dominios, para detectar errores o ataques a tiempo.

#### Acceptance Criteria

1. WHEN llega un Evento que incluye un dominio de Mi lista (o de la Lista de ejemplo, si Mi lista está vacía), o un subdominio de uno de ellos, THEN el Sistema SHALL marcarlo como Emisión inesperada. La comparación SHALL hacerse sin el puerto (`ejemplo.com:8443` cuenta como `ejemplo.com`), y un comodín `*.ejemplo.com` SHALL contar como subdominio de `ejemplo.com`.
2. WHEN se detecta una Emisión inesperada mientras el Radar está abierto THEN el Radar SHALL mostrar una notificación con el dominio, el emisor y la hora, que el usuario puede cerrar y que no tapa el menú (Requirement 2.10 del MVP). IF llega otra Emisión inesperada mientras hay una notificación visible THEN el Radar SHALL reemplazarla por una sola con la cantidad ("N brotes nuevos en tu terreno"; en inglés, "N new sprouts on your plot"), en lugar de apilar notificaciones. Las Emisiones inesperadas solo se detectan mientras la vista Radar está abierta (ver Requirement 1.3).
3. WHEN el usuario abre el detalle de una Emisión inesperada THEN la Interfaz web SHALL explicar en lenguaje sencillo por qué podría ser normal (una renovación automática) o preocupante (un emisor que no reconoce o un subdominio que no creó), y qué revisar.
4. WHEN se detectan Emisiones inesperadas THEN el Sistema SHALL conservar las últimas 50 en el navegador, para que el usuario pueda revisarlas después de cerrar la app. WHEN llega la número 51 THEN SHALL descartar la más antigua.
5. WHEN el usuario marca una Emisión inesperada como "Esperada" THEN la Interfaz web SHALL dejar de resaltarla y SHALL conservarla en el historial con esa marca.
6. WHEN hay Emisiones inesperadas que el usuario todavía no revisó THEN la opción "Radar" del menú SHALL mostrar un indicador con la cantidad, visible desde cualquier vista. Una Emisión inesperada SHALL contar como revisada cuando el usuario abre su detalle, la marca como "Esperada" o presiona "Marcar todas como revisadas"; el indicador SHALL desaparecer cuando no queda ninguna sin revisar.
7. **Regla de prioridad:** IF algún dominio de un Evento está en Mi lista (o en la Lista de ejemplo, si Mi lista está vacía), o es un subdominio de uno de ellos THEN el Sistema SHALL clasificar el Evento como Emisión inesperada y SHALL no marcar ninguno de sus dominios como Dominio sospechoso, para no generar dos alertas por el mismo certificado.

### Requirement 9: Detalle de un evento

**User Story:** Como usuaria, quiero ver más información de un certificado del radar, para entender por qué se marcó y aprender a leerlo.

#### Acceptance Criteria

1. WHEN el usuario selecciona una fila del flujo THEN la Interfaz web SHALL pausar el flujo y mostrar el detalle: todos los dominios (CN y SAN), emisor, fechas de validez, log de CT de origen y hora de recepción.
2. WHEN el Evento es un Dominio sospechoso THEN el detalle SHALL mostrar el Puntaje de sospecha, la marca imitada y la lista de motivos del Requirement 7.5.
3. WHEN se muestra el detalle THEN SHALL incluir un enlace a la búsqueda de ese dominio en un buscador público de logs de CT (por ejemplo crt.sh), abierto en una pestaña nueva.
4. WHEN el usuario cierra el detalle THEN el flujo SHALL reanudarse si no estaba pausado antes.
5. WHEN el usuario presiona "Copiar" en un Dominio sospechoso THEN el Sistema SHALL copiar el Dominio neutralizado, no el dominio original.
6. IF el usuario abre el detalle de un Evento que el servidor ya no conserva en memoria (un Evento normal que salió de los últimos 1.000, o un Hallazgo que salió de los últimos 500 de su Conexión del Radar; Requirement 10.6) THEN la Interfaz web SHALL mostrar los datos que ya tiene de ese Evento (hora, dominio principal, cantidad de dominios adicionales y emisor), SHALL avisar "Este certificado ya no está en la memoria del radar (se guardan los últimos 1.000), así que no se pueden mostrar todos sus dominios ni sus fechas. Puedes verlo completo en crt.sh" (en inglés, "This certificate is no longer in the radar's memory (the last 1,000 are kept), so all its domains and dates can't be shown. You can see it in full on crt.sh") y SHALL mantener el enlace del criterio 3 y, si es un Dominio sospechoso, el "Copiar" del criterio 5 y la neutralización del Requirement 4.9. IF la petición del detalle falla por la red THEN la Interfaz web SHALL mostrar el mismo aviso con un botón "Reintentar".
7. WHEN el usuario abre el detalle de uno de los últimos 500 Hallazgos de su Conexión del Radar THEN la Interfaz web SHALL mostrar el detalle completo de los criterios 1 y 2, aunque el Evento ya no esté entre los últimos 1.000 del servidor, con hasta 100 de sus dominios. IF el certificado tiene más de 100 dominios THEN SHALL indicar "Se muestran 100 de N dominios" (en inglés, "Showing 100 of N domains") junto al enlace del criterio 3.

### Requirement 10: Seguridad y uso responsable

**User Story:** Como dueña del proyecto, quiero que el radar no ponga en riesgo a quien lo usa ni a terceros, para poder publicarlo con tranquilidad.

#### Acceptance Criteria

1. WHEN el Sistema procesa un Evento THEN SHALL usar solo los datos del certificado recibidos de la Fuente CT o del Modo demo, y nunca SHALL resolver DNS, conectarse ni descargar contenido de los dominios del Evento.
2. WHEN se muestra un Dominio sospechoso THEN la Interfaz web SHALL mostrarlo como texto no clicable.
3. WHEN se muestra cualquier dato de un Evento THEN la Interfaz web SHALL tratarlo como texto no confiable y escaparlo, para evitar que un dominio o campo malicioso inyecte contenido en la página.
4. WHEN el usuario abre el Radar THEN la Interfaz web SHALL mostrar un aviso visible: "Los hallazgos son automáticos y pueden ser falsos positivos. No visites los dominios sospechosos."
5. WHEN el Sistema funciona THEN SHALL no enviar reportes automáticos de dominios a terceros.
6. WHEN el servidor recibe Eventos THEN SHALL mantener en memoria como máximo los últimos 1.000 Eventos en total y, por cada Conexión del Radar abierta, sus listas (criterio 9) y sus últimos 500 Hallazgos, para limitar el uso de memoria.
7. WHEN varios usuarios tienen el Radar abierto THEN el servidor SHALL mantener una sola conexión con la Fuente CT, SHALL procesar cada Evento una vez por Conexión del Radar (Requirement 7.10) y SHALL enviar a cada navegador solo lo indicado en el Requirement 1.8.
8. El Sistema SHALL definir cada límite del Radar (50 marcas, 20 Dominios oficiales por marca, 200 filas visibles, 10 Eventos normales por segundo por navegador, 50 Emisiones inesperadas guardadas en el navegador, 1.000 Eventos en el servidor, 500 Hallazgos por Conexión del Radar, 500 Hallazgos guardados en el navegador para exportar (Requirement 14.1), 100 dominios guardados por Hallazgo (Requirement 9.7), la cantidad máxima de Conexiones del Radar del criterio 11, la cantidad máxima de configuraciones distintas del criterio 12, los 60 segundos del criterio 14, las Conexiones del Radar por dirección IP por minuto del criterio 16, los niveles de carga y los tiempos de los criterios 17 y 18, los 5 minutos y los 5 segundos de los criterios 19 y 20, los 1.000 Eventos en espera del criterio 21, y para la búsqueda: 3 y 100 caracteres, 300 milisegundos de espera y 20 coincidencias por segundo) en un único valor de configuración, como el Requirement 4.15 del MVP.
9. **Privacidad de las listas:** WHEN el navegador se conecta al Radar THEN SHALL enviar al servidor su Lista de vigilancia (con los Dominios oficiales de cada marca) y Mi lista, y SHALL volver a enviarlas cada vez que cambian. El servidor SHALL guardar esas listas, y el texto de búsqueda activo (Requirement 5.1), solo en memoria mientras dura la Conexión del Radar; SHALL no escribirlos nunca en disco, en logs ni en métricas; SHALL descartar el texto de búsqueda al cambiarlo o borrarlo; y SHALL descartar las listas, la búsqueda y los Hallazgos de esa Conexión del Radar al cerrarse.
10. WHEN el servidor recibe las listas de un navegador THEN SHALL validarlas con las mismas reglas que la Interfaz web (Requirements 6.3, 6.5 y 6.8, y los límites de Mi lista del MVP) y, IF no las cumplen, SHALL rechazarlas sin abrir la Conexión del Radar e indicar el motivo. WHEN recibe un texto de búsqueda THEN SHALL rechazarlo si tiene menos de 3 o más de 100 caracteres.
11. IF ya hay tantas Conexiones del Radar abiertas como el máximo configurado (por defecto 10) THEN el servidor SHALL rechazar la nueva y la Interfaz web SHALL mostrar el **aviso de radar lleno**: "El radar está lleno. Vuelve a intentarlo en unos minutos" (en inglés, "The radar is full. Try again in a few minutes"), con un botón "Reintentar" y un enlace a la sección "Radar del jardín" de la Guía (Requirement 3.5). La Interfaz web SHALL no ofrecer el Modo demo en ese caso. Cada pestaña cuenta como una Conexión del Radar, y cada una muestra sus propias notificaciones.
12. IF ya hay en uso tantas configuraciones distintas de Lista de vigilancia como el máximo configurado (por defecto 10, igual que el máximo del criterio 11 y que la prueba del Requirement 7.6, que se mide con 10 listas distintas) THEN el servidor SHALL rechazar la Conexión del Radar nueva que agregue otra configuración distinta, y la Interfaz web SHALL mostrar el aviso de radar lleno del criterio 11, sin ofrecer el Modo demo. IF la configuración de la Lista de vigilancia inicial ya está en uso THEN el aviso SHALL ofrecer además "Usar la lista inicial". Dos configuraciones son iguales cuando tienen las mismas marcas, en el mismo orden, con los mismos Dominios oficiales; el Umbral de sospecha no cuenta. El máximo SHALL poder cambiarse sin modificar el código.
13. IF un usuario cambia su Lista de vigilancia y el cambio agregaría una configuración distinta por encima del máximo del criterio 12 THEN el Sistema SHALL guardar el cambio en el navegador (Requirement 6.6), el servidor SHALL seguir usando la lista anterior de esa Conexión del Radar y la Interfaz web SHALL mostrar "El radar está lleno: tus flores protegidas nuevas se guardaron, pero se aplicarán cuando haya lugar" (en inglés, "The radar is full: your new protected flowers were saved, but they'll apply when there's room") con un botón "Reintentar".
14. WHILE la Conexión del Radar está abierta THEN la Interfaz web SHALL avisar al servidor que la pestaña sigue activa al menos cada 20 segundos, también cuando la pestaña está en segundo plano. IF el servidor no recibe ese aviso ni ninguna otra petición de la pestaña durante 60 segundos, aunque la Conexión del Radar parezca abierta THEN SHALL cerrar esa Conexión del Radar y descartar sus datos como indica el criterio 9.
15. WHEN una pestaña se reconecta (Requirement 1.9) THEN el servidor SHALL cerrar la Conexión del Radar anterior de esa pestaña antes de abrir la nueva, para que cada pestaña ocupe un solo lugar del máximo del criterio 11.
16. IF desde una misma dirección IP se abren en un minuto más Conexiones del Radar que el máximo configurado (por defecto 6) THEN el servidor SHALL rechazar las siguientes hasta que pase el minuto, y la Interfaz web SHALL indicar cuántos segundos esperar. Solo cuentan las Conexiones del Radar que el servidor llega a abrir. El máximo SHALL poder cambiarse sin modificar el código.
17. WHILE el análisis de los Eventos ocupa el 70 % o más de cada segundo durante 3 segundos seguidos THEN el servidor SHALL dejar de enviar la muestra de Eventos normales a todas las Conexiones del Radar; WHILE ocupa el 85 % o más durante 3 segundos seguidos, SHALL dejar de enviar también las coincidencias de búsqueda. En los dos casos el servidor SHALL seguir analizando todos los Eventos que recibe, sin dejar ninguno sin analizar salvo los descartados por capacidad del criterio 21, y SHALL seguir enviando todos los Hallazgos y los contadores. En el primer nivel, la Interfaz web SHALL mostrar "El radar está saturado: se pausó la muestra de semillas. Los hallazgos siguen llegando" (en inglés, "The radar is overloaded: the seed sample is paused. Findings keep arriving"); en el segundo, "El radar está saturado: se pausaron la muestra de semillas y la búsqueda. Los hallazgos siguen llegando" (en inglés, "The radar is overloaded: the seed sample and search are paused. Findings keep arriving"). Cada pausa SHALL terminar después de 10 segundos seguidos por debajo de su nivel.
18. IF el análisis de los Eventos ocupa el 95 % o más de cada segundo durante 3 segundos seguidos THEN el servidor SHALL rechazar las Conexiones del Radar nuevas, y la Interfaz web SHALL mostrar el aviso de radar lleno del criterio 11, sin ofrecer el Modo demo, hasta que la carga baje de ese nivel durante 10 segundos seguidos. El servidor SHALL registrar en los logs cada rechazo por saturación, solo con cifras (Requirement 10.9).
19. IF una pestaña con el Radar abierto lleva más de 5 minutos seguidos oculta (por ejemplo, detrás de otra pestaña, con la ventana minimizada o con la pantalla bloqueada) THEN la Interfaz web SHALL cerrar su Conexión del Radar, y el servidor SHALL liberar su lugar del máximo del criterio 11 y descartar sus datos como indica el criterio 9. Mientras esté cerrada, esa pestaña SHALL no detectar Hallazgos (Requirement 8.2).
20. WHEN una pestaña cuya Conexión del Radar se cerró por el criterio 19 vuelve a verse THEN la Interfaz web SHALL reconectarse sola, como en el Requirement 1.9, sin que el usuario haga nada, y SHALL mostrar durante 5 segundos, en lugar del aviso del Requirement 1.9, "El radar se pausó mientras no lo mirabas y ya se reconectó. Los hallazgos de ese tiempo no se recuperan" (en inglés, "The radar paused while you were away and has reconnected. Findings from that time can't be recovered").
21. IF llegan de la Fuente CT, o del Modo demo, más Eventos de los que el servidor puede analizar y ya hay 1.000 Eventos esperando a ser analizados THEN el servidor SHALL descartar los Eventos que llegan sin analizarlos y SHALL contarlos como "descartados por capacidad", por separado de los Eventos con formato inválido (Requirement 1.7). Mientras ese contador aumente, el servidor SHALL escribir en los logs, una vez por minuto, cuántos se descartaron en ese minuto y el total desde que arrancó, solo con cifras (criterio 9).
22. WHEN la cantidad de Eventos descartados por capacidad (criterio 21) desde que se abrió la vista es mayor que cero THEN el Radar SHALL mostrarla junto a los contadores del Requirement 4.6 como "N semillas sin analizar por saturación" (en inglés, "N seeds not analyzed (overload)"), con su tooltip (Requirement 15.3). IF esa cantidad es cero THEN el Radar SHALL no mostrar ese contador.

### Requirement 11: Rendimiento y accesibilidad

**User Story:** Como usuaria, quiero que el radar siga siendo fluido y usable aunque lleguen miles de certificados por minuto.

#### Acceptance Criteria

1. WHILE el servidor recibe 500 Eventos por segundo del Modo demo THEN el tiempo entre un clic o una tecla y la respuesta visible en la Interfaz web SHALL ser menor de 100 milisegundos en al menos 19 de 20 intentos, medido en una prueba end-to-end.
2. WHILE el Radar está abierto 30 minutos en Modo demo a 20 Eventos por segundo THEN la memoria usada por la página al final SHALL ser como máximo 1,5 veces la medida a los 5 minutos.
3. WHEN se usa el Radar con teclado THEN SHALL poder pausarse, filtrarse y abrir el detalle de una fila sin ratón.
4. WHEN se usa un lector de pantalla THEN el flujo SHALL no anunciar cada Evento; SHALL anunciar solo los nuevos hallazgos, como máximo uno cada 10 segundos.
5. WHEN se ve el Radar en modo claro u oscuro, o en móvil THEN SHALL cumplir las mismas reglas visuales y de accesibilidad que el resto de la app.
6. WHILE el servidor recibe 500 Eventos por segundo y el usuario no tiene Hallazgos THEN cada navegador SHALL recibir como máximo 10 Eventos normales por segundo, una actualización de los contadores por segundo y, si hay una búsqueda activa, como máximo 20 coincidencias por segundo, para limitar el consumo de datos y batería en móviles y el costo de transferencia al publicar la app.

### Requirement 12: Pruebas

**User Story:** Como desarrolladora, quiero pruebas automáticas ligadas a cada requisito, para comprobar que el radar cumple la spec sin depender de servicios externos.

#### Acceptance Criteria

1. WHEN se ejecuta la suite de pruebas THEN SHALL incluir pruebas unitarias para cada señal del Requirement 7.2, con al menos un ejemplo que debe detectarse y uno que no, y para el Umbral de sospecha con puntajes de 69, 70 y 71.
2. WHEN se ejecuta la suite de pruebas THEN SHALL incluir un conjunto fijo, guardado en el proyecto, con:
   - al menos 50 imitaciones, con al menos 5 por cada señal del Requirement 7.2 de la (a) a la (d);
   - al menos 50 dominios legítimos generales, con al menos 10 difíciles (palabras que contienen una marca, como `pineapple.com`, o dominios a una letra de una marca) y, además, estos 10 legítimos inventados que combinan una palabra que contiene una marca con una palabra de engaño: `pineapple-deals.com`, `snapple-promo.com`, `applebees-gift.com`, `grapple-id.com`, `amazonas-regalo.com`, `pineapple-premio.com`, `dapple-refund.com`, `amazonia-reembolso.org`, `applebees-gifts.com` y `snapple-prime.com`. Los 10 inventados cuentan dentro de los 50 legítimos generales;
   - todos los Dominios oficiales de la Lista de vigilancia inicial, con al menos un subdominio de cada uno.

   Con el Umbral de sospecha por defecto (70) y la Lista de vigilancia inicial, el Sistema SHALL cumplir las metas del criterio 15.
3. WHEN se prueba la conexión THEN las pruebas SHALL simular la caída de la Fuente CT y verificar la reconexión del Requirement 1.4.
4. WHEN se prueban las Emisiones inesperadas THEN las pruebas SHALL usar Eventos del Modo demo con dominios de Mi lista y sus subdominios.
5. WHEN se prueba la Interfaz web THEN las pruebas end-to-end SHALL cubrir pausa y reanudación, filtros, Lista de vigilancia, detalle y neutralización de dominios.
6. WHEN se prueba la seguridad THEN las pruebas SHALL verificar que un Evento con contenido HTML o scripts en sus dominios se muestra como texto y no se ejecuta.
7. WHEN se prueba la regla de prioridad del Requirement 8.7 THEN las pruebas SHALL verificar que un Evento con un dominio de Mi lista, o un subdominio de uno de ellos, que además se parece a una marca de la Lista de vigilancia, genera una sola alerta, como Emisión inesperada, y ninguna como Dominio sospechoso.
8. WHEN se prueba la privacidad del Requirement 10.9 THEN las pruebas SHALL verificar que, después de que un navegador envía sus listas y un texto de búsqueda y se desconecta, el servidor ya no conserva ninguna lista, búsqueda ni Hallazgo de esa Conexión del Radar; que al cambiar o borrar la búsqueda el servidor deja de reenviar coincidencias del texto anterior; y que los logs del servidor durante la prueba no contienen ninguna marca, dominio ni texto de búsqueda.
9. WHEN se prueba lo que recibe cada navegador (Requirements 1.8 y 7.10) THEN las pruebas SHALL verificar, con dos Conexiones del Radar con listas distintas, que cada una recibe solo sus propios Hallazgos y como máximo 10 Eventos normales por segundo.
10. WHEN se ejecutan las pruebas de rendimiento de los Requirements 7.6, 11.1 y 11.2 THEN SHALL poder ejecutarse con un comando propio, aparte de las pruebas unitarias y end-to-end de cada tarea, porque la de memoria dura 30 minutos.
11. WHEN se prueba la búsqueda con un texto de 1 o 2 caracteres THEN las pruebas SHALL verificar que la Interfaz web no lo envía al servidor, que el flujo no se filtra por texto y que aparece el aviso del Requirement 5.8.
12. WHEN se prueba la búsqueda con más de 20 coincidencias por segundo en el Modo demo THEN las pruebas SHALL verificar que el navegador recibe como máximo 20 por segundo y que el contador del Requirement 5.9 muestra el total de coincidencias del último minuto, con el aviso de que es una muestra.
13. WHEN se prueba la búsqueda con caracteres especiales (por ejemplo `.*`, `(a+)+$`, `[`, `\` o `paypa1.`) THEN las pruebas SHALL verificar que se buscan como texto literal: solo coinciden los dominios que contienen exactamente esos caracteres, y una búsqueda como `(a+)+$` responde sin demora contra un dominio largo de letras `a`.
14. WHEN se congela el conjunto fijo del criterio 2 THEN SHALL guardarse en dos partes separadas:
    - el **conjunto de ajuste**: el que se usó para elegir los pesos del Requirement 7.2, con la composición del criterio 2;
    - el **conjunto de validación**: al menos 20 imitaciones (al menos 5 por cada señal del Requirement 7.2 de la (a) a la (d), con nombres inventados en `.example` o `.test`) y al menos 20 dominios legítimos generales, ninguno repetido del conjunto de ajuste.

    IF los pesos o las reglas del Requirement 7.2 cambian después de que el conjunto de validación se usó en una prueba THEN ese conjunto SHALL considerarse contaminado: SHALL conservarse solo como registro, SHALL dejar de probarse y SHALL reemplazarse por uno nuevo, ninguno de cuyos dominios esté en el conjunto de ajuste ni en un conjunto de validación anterior. El 2026-12-13 la versión 1 quedó contaminada por los cambios a las señales (a), (c) y (e) y por la Lista de excepciones (Requirement 7.11), y se reemplazó por la versión 2.

    El conjunto de validación SHALL no usarse nunca para elegir ni ajustar pesos.
15. WHEN se ejecuta la prueba del conjunto fijo THEN las metas del criterio 2 SHALL cumplirse por separado en cada conjunto, en proporción a su tamaño:
    - al menos el 85 % de las imitaciones marcadas como sospechosas con la marca imitada correcta, redondeando hacia arriba (51 de 60, 17 de 20 o 22 de 25);
    - como máximo el 5 % de los dominios legítimos generales marcados, redondeando hacia abajo (2 de 55, 1 de 20 o 1 de 25);
    - ninguno de los Dominios oficiales ni de sus subdominios marcado.
16. IF el conjunto de validación no cumple alguna meta del criterio 15 THEN la prueba SHALL fallar y SHALL mostrar cada dominio que falló (imitaciones no detectadas o detectadas con otra marca, y legítimos marcados), con su puntaje y sus señales. Los pesos del Requirement 7.2 y el contenido del conjunto de validación SHALL no cambiarse para que la prueba pase sin la aprobación explícita de la dueña del proyecto.
17. **Resultado conocido de la validación v2:** WHEN se ejecuta la prueba del conjunto de validación v2 THEN SHALL mostrar el resultado contra las metas del criterio 15 y SHALL fallar solo si empeora respecto a la línea base aprobada el 2026-12-13: menos de 17 de las 25 imitaciones detectadas con la marca correcta, o más de 0 de los 25 legítimos marcados. La línea base, los dominios que no se detectan y sus causas SHALL estar documentados en el diseño. La línea base SHALL no cambiarse sin la aprobación explícita de la dueña del proyecto.

### Requirement 13: Consistencia con el resto de la aplicación

**User Story:** Como usuaria, quiero que el Radar se sienta parte de la misma app, en mi idioma y en mi modo preferido.

#### Acceptance Criteria

1. WHEN el usuario cambia el idioma (Requirement 13 del MVP) THEN todos los textos del Radar SHALL mostrarse en ese idioma de inmediato, incluidos los estados de conexión, los contadores, los motivos de sospecha, los avisos, los nombres de la metáfora (Requirement 15.1 y 15.2) y la sección "Radar del jardín" de la Guía, sin interrumpir la conexión con la Fuente CT.
2. WHEN se detectan palabras de engaño (Requirement 7.2.e) THEN la detección SHALL funcionar igual con palabras en español y en inglés, sin importar el idioma elegido en la interfaz.
3. WHEN el usuario cambia entre modo claro y oscuro (Requirement 12 del MVP) THEN los textos de las filas resaltadas SHALL tener un contraste de al menos 4.5:1 con su fondo, sus íconos de al menos 3:1, y los dos tipos de hallazgo SHALL distinguirse entre sí por el ícono, la etiqueta y el estilo del borde (continuo en las malezas imitadoras, punteado en los brotes en tu terreno), además del color, en ambos modos. Los colores de los dos tipos SHALL distinguirse entre sí también con los tres tipos de daltonismo más comunes (protanopía, deuteranopía y tritanopía), con una diferencia de color CIEDE2000 de al menos 8 entre sus fondos y de al menos 30 entre sus bordes y etiquetas, medida en modo claro y oscuro.
4. WHEN el nombre de un dominio no cabe en una línea THEN el Radar SHALL cortarlo según el Requirement 15.4 del MVP; en un Dominio neutralizado SHALL cortarlo después de `[.]` y nunca dentro de los corchetes.
5. WHEN se muestra la vista Radar en una pantalla ancha THEN SHALL ocupar todo el ancho disponible según el Requirement 15.5 del MVP.
6. WHEN se muestra la vista Radar THEN la barra superior SHALL no mostrar la hora de la última revisión ni el botón "Revisar ahora" del jardín (Requirement 8.4 del MVP), porque no se refieren al Radar.
7. WHEN se muestra la vista Radar en una pantalla de menos de 640 px de ancho THEN los cuatro contadores del Requirement 4.6 SHALL ordenarse en una cuadrícula de 2 × 2.

### Requirement 14: Exportar hallazgos

**User Story:** Como usuaria, quiero descargar los hallazgos del radar, para analizarlos o compartirlos.

#### Acceptance Criteria

1. WHEN el usuario presiona "Exportar hallazgos (CSV)" en el Radar THEN el Sistema SHALL descargar un archivo `.csv` con una fila por Hallazgo: los recibidos desde que se abrió la vista, hasta los últimos 500 (Requirement 10.8), más las Emisiones inesperadas guardadas en el navegador (Requirement 8.4), sin repetir ninguno. Las columnas SHALL ser tipo (dominio sospechoso o emisión inesperada, con los términos técnicos; ver Requirement 15.9), dominio, marca imitada, puntaje, motivos, emisor y hora, con los encabezados, el tipo y los motivos en el idioma elegido (Requirement 13.4 del MVP).
2. WHEN se genera el CSV THEN SHALL cumplir las mismas reglas que el reporte CSV del MVP: abrirse bien en Excel y Google Sheets, incluir tildes y eñes (Requirement 16.4 del MVP) y escapar los valores que empiecen con `=`, `+`, `-` o `@` (Requirement 16.7 del MVP).
3. WHEN se exportan Dominios sospechosos THEN el archivo SHALL contenerlos solo como Dominios neutralizados, nunca los dominios originales. Las Emisiones inesperadas SHALL exportarse con el dominio original, porque son dominios del usuario.

### Requirement 15: Identidad visual del jardín

**User Story:** Como usuaria, quiero que el Radar use la misma metáfora del jardín, para que se sienta parte de la app y se entienda sin conocimientos técnicos.

> Este requisito usa los Requirements 6.2 a 6.7, 12, 13 y 15.1 de `cert-garden-monitor`.

#### Acceptance Criteria

1. WHEN se muestra el Radar en español THEN la Interfaz web SHALL usar estos nombres: "Radar del jardín" para el título de la vista (en el menú, la opción se llama "Radar"; ver Requirement 3.1), "semilla" para un Evento normal, "maleza imitadora" para un Dominio sospechoso, "brote en tu terreno" para una Emisión inesperada, "flores protegidas" para la Lista de vigilancia e "invernadero" para el Modo demo. Los textos exactos que ve el usuario son los de los Requirements 1.5, 2.2, 4.6, 4.7, 4.8, 6.2 y 8.2.
2. WHEN se muestra el Radar en inglés THEN la Interfaz web SHALL usar estos nombres: "Garden radar", "seed", "look-alike weed", "sprout on your plot", "protected flowers" y "greenhouse", respectivamente.
3. WHEN aparece un término de la metáfora THEN la Interfaz web SHALL ofrecer, en cada aparición, un tooltip que se muestra al pasar el cursor o con el foco del teclado, con su significado técnico (por ejemplo, "Maleza imitadora: dominio que se parece a una marca de tu lista").
4. WHEN se muestra el Radar THEN SHALL incluir arriba una franja decorativa con semillas que cruzan con el viento. Cada semilla de la franja SHALL representar un grupo de Eventos, de modo que la franja se vea con movimiento a cualquier ritmo, desde 1 hasta 500 Eventos por segundo, y su cantidad refleje el ritmo de Eventos, con semillas de color distinto para las malezas imitadoras y los brotes en tu terreno.
5. WHERE el sistema operativo pida reducir el movimiento THEN la franja SHALL mostrarse estática.
6. WHEN se muestra la franja THEN SHALL ser decorativa y estar oculta para lectores de pantalla; toda la información SHALL estar también en el flujo de texto y en los contadores.
7. WHEN se muestran íconos, colores e ilustraciones del Radar THEN SHALL seguir el mismo estilo visual que los dibujos de las plantas del jardín (Requirements 6.2 a 6.7 y 15.1 de `cert-garden-monitor`), en modo claro y oscuro.
8. WHEN se distinguen malezas imitadoras y brotes en tu terreno THEN SHALL diferenciarse por ícono, texto y estilo del borde además del color (Requirement 13.3).
9. WHEN un término de la metáfora aparece en la sección "Radar del jardín" de la Guía o en el CSV de hallazgos THEN SHALL ir acompañado de su término técnico (por ejemplo "Maleza imitadora (dominio sospechoso)" en la Guía), y en el CSV SHALL usarse solo el término técnico, para que el archivo se entienda fuera de la app. El aviso de uso responsable (Requirement 10.4) SHALL usar el término técnico "dominios sospechosos", para que no haya dudas sobre el riesgo.

## Out of Scope

- Notificaciones fuera de la app (email, Telegram, notificaciones del navegador).
- Reportar dominios sospechosos a registradores, navegadores o listas de bloqueo.
- Guardar el historial completo de Eventos en una base de datos.
- Detección con modelos de machine learning.
- Visitar o capturar los sitios sospechosos para analizarlos.
- Monitorear logs de CT para fechas pasadas (solo tiempo real; para el pasado se enlaza a un buscador público).
