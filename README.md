# 🌱 Cert Garden Monitor

**TLS certificate monitor that turns your domains into a garden: plants bloom when certs are healthy and wilt as they near expiry.**

Cert Garden Monitor vigila los certificados HTTPS de una lista de dominios y muestra cada uno como una planta. De un vistazo sabes qué certificados están sanos, cuáles necesitan atención y cuáles ya causaron un problema.

![Licencia MIT](https://img.shields.io/badge/licencia-MIT-green)
![Node.js 24](https://img.shields.io/badge/Node.js-24_LTS-339933?logo=node.js&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-App_Router-000000?logo=next.js)
![Spec-driven development](https://img.shields.io/badge/built_with-spec--driven_development-7F77DD)

![Vista del jardín](docs/img/jardin.png)

## ¿Por qué?

Un certificado vencido tumba un sitio: el navegador muestra una advertencia de seguridad y los usuarios no pueden entrar. Es una de las causas de caídas más comunes y más evitables.

Y el problema va a crecer: la vida máxima de los certificados públicos bajó a 200 días en 2026, bajará a 100 en 2027 y a 47 en 2029. Renovar más seguido significa más oportunidades de que algo falle. Cert Garden Monitor hace visible ese riesgo de una forma que cualquiera entiende.

## Funcionalidades

- 🌸 **Jardín visual:** cada dominio es una planta cuyo estado refleja los días que le quedan al certificado.
- 📋 **Vista de lista** ordenable, con emisor, fechas y estado.
- ➕ **Gestión de dominios** desde la interfaz: agregar, pegar varios, importar y exportar.
- 📄 **Reportes** en CSV y PDF.
- 🌗 **Modo claro y oscuro**, y 🌎 **español e inglés**.
- ♿ **Accesible:** navegable con teclado y estados reconocibles sin depender del color.
- 📡 **Radar del jardín:** muestra los certificados HTTPS que se publican en Certificate Transparency y marca los dominios que imitan tus marcas y los certificados nuevos de tus propios dominios.
- 💻 **Comando de terminal** para revisar dominios y automatizar revisiones (CI, cron).
- 🔒 **Segura por diseño:** solo lee el certificado público durante el handshake TLS y bloquea direcciones privadas para evitar SSRF.

## Estados de las plantas

| Planta | Estado | Qué significa |
|---|---|---|
| 🌸 Verde y florecida | **Sana** | Faltan más de 30 días para que venza el certificado. |
| 🍂 Inclinada y ámbar | **Marchita** | Vence en 8 a 30 días. |
| 🥀 Seca y gris | **Seca** | Vence en 7 días o menos. |
| ☠️ Oscura, con hongos y borde rojo | **Podrida** | El certificado ya venció. |
| ⚠️ Maceta vacía | **Error** | No se pudo leer el certificado (el motivo aparece debajo). |

La app también incluye una **Guía** con todos los estados y un jardín de muestra.

## Capturas

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/img/jardin-oscuro.png" alt="Jardín en modo oscuro"><br><b>Modo oscuro.</b> El mismo jardín, con colores pensados para leerse bien de noche.</td>
    <td width="50%" valign="top"><img src="docs/img/lista.png" alt="Vista Lista"><br><b>Lista.</b> Tabla ordenable por dominio, emisor, vencimiento, días restantes o estado, con reportes CSV y PDF.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/img/mis-dominios.png" alt="Vista Mis dominios"><br><b>Mis dominios.</b> Agregar, pegar o importar dominios con vista previa, y exportar la lista o un reporte.</td>
    <td width="50%" valign="top"><img src="docs/img/guia.png" alt="Vista Guía"><br><b>Guía.</b> Qué significa cada estado y un jardín de muestra con una planta de cada tipo.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/img/radar.png" alt="Radar del jardín"><br><b>Radar.</b> En Modo demo, con una maleza imitadora (ámbar) y un brote en tu terreno (celeste) entre las semillas.</td>
    <td width="50%" valign="top"><img src="docs/img/radar-oscuro.png" alt="Radar del jardín en modo oscuro"><br><b>Radar en modo oscuro.</b> Los mismos colores, con el contraste pensado para la noche.</td>
  </tr>
</table>

<p align="center">
  <img src="docs/img/jardin-muestra.png" alt="Jardín de muestra de la Guía, con una planta en cada estado"><br>
  <b>Jardín de muestra.</b> El ejemplo de la Guía, con datos simulados: una planta en cada estado, de la podrida a las sanas.
</p>

<p align="center">
  <img src="docs/img/movil.png" alt="Jardín en el celular" width="300"><br>
  <b>Móvil.</b> El jardín en una pantalla de 390 px, con el menú cerrado.
</p>

Las capturas se generan con [`npm run screenshots`](#regenerar-las-capturas) a partir de los dominios de [`examples/dominios-prueba.txt`](examples/dominios-prueba.txt). El jardín de muestra usa los datos simulados de la Guía.

## Inicio rápido

### Requisitos

- [Node.js 24 LTS](https://nodejs.org/)
- [Git](https://git-scm.com/)
- macOS, Linux o Windows con [WSL](https://learn.microsoft.com/windows/wsl/install)

### Instalación

```bash
git clone https://github.com/gabycarol04/cert-garden-monitor.git
cd cert-garden-monitor
npm install
npm run dev
```

Abre **http://localhost:3000** en tu navegador.

Si el puerto 3000 está ocupado, usa otro:

```bash
# macOS, Linux o WSL
PORT=3001 npm run dev
```

```powershell
# Windows (PowerShell)
$env:PORT=3001; npm run dev
```

> **En Windows con WSL:** clona el proyecto dentro del sistema de archivos de Linux (por ejemplo en `~/proyectos`), no en `/mnt/c/...`. Las herramientas de Node.js son mucho más rápidas ahí.

### Probar con dominios de ejemplo

En [`examples/dominios-prueba.txt`](examples/dominios-prueba.txt) hay 50 dominios que cubren los estados Sana, Podrida y Error, incluidos casos de seguridad como direcciones privadas bloqueadas. Impórtalo desde **Mis dominios → Importar**.

## Revisar dominios desde la terminal

```bash
npm run check                               # revisa la lista de ejemplo
npm run check -- github.com example.com     # revisa los dominios que indiques
npm run check -- --json github.com          # resultado en formato JSON
```

| Código de salida | Significado |
|---|---|
| `0` | Todos los dominios están sanos o marchitos. |
| `1` | Algún dominio está seco, podrido o con error. |
| `2` | Uso incorrecto (por ejemplo, un dominio inválido). |

Gracias a los códigos de salida, el comando sirve para automatizar revisiones en un pipeline de CI o en una tarea programada.

## Radar del jardín

Abre la app (`npm run dev`) y entra a **Radar** en el menú, o a `http://localhost:3000/radar`. La primera vez aparece una explicación breve; el botón **(?)** de arriba a la derecha la vuelve a abrir cuando quieras. La sección **Radar del jardín** de la [Guía](http://localhost:3000/guia#radar) explica Certificate Transparency, cada término y cada señal de sospecha, con ejemplos.

| En el flujo | Qué es | Cómo se reconoce |
|---|---|---|
| **Semilla** (certificado nuevo) | Un certificado normal que se acaba de publicar. | Gris, sin ícono. |
| **Maleza imitadora** (dominio sospechoso) | Un dominio que se parece a una de tus marcas ("flores protegidas"). | Ámbar, borde continuo y un triángulo de alerta. |
| **Brote en tu terreno** (emisión inesperada) | Un certificado nuevo para uno de tus dominios. | Celeste, borde punteado y un brote. |

Los hallazgos son automáticos y pueden ser falsos positivos: no visites los dominios sospechosos (el radar los muestra con el último punto como `[.]`).

**Modo demo ("Invernadero").** Sin configurar nada, el Radar reproduce certificados grabados e inventados (el archivo `data/radar/demo-events.jsonl`, que se regenera con `npm run radar:demo-data`). No necesita internet. Para ver certificados reales, mira la sección siguiente: se activa con la variable `CT_SOURCE_URL`.

## Ver certificados reales en el Radar

Sin configurar nada, el Radar funciona en **Modo demo** ("Invernadero"): reproduce certificados grabados e inventados, y no necesita internet. Para ver los certificados que se emiten de verdad, el Radar se conecta a un servidor de [Certificate Transparency](https://certificate.transparency.dev/) compatible con CertStream. Lo más simple es levantar uno propio con [`certstream-server-go`](https://github.com/d-Rickyy-b/certstream-server-go).

Según su propia documentación, en reposo usa cerca de 14,5 Mbit/s de red y unos 40 MB de memoria, porque descarga certificados sin parar. Apágalo cuando no lo uses.

**1. Levantar `certstream-server-go` con Docker** (necesitas [Docker](https://docs.docker.com/get-docker/)). Desde la carpeta del proyecto:

```powershell
# Windows (PowerShell)
docker run -d --name certstream -p 127.0.0.1:8080:8080 -v "${PWD}/docs/certstream-server.yaml:/app/config.yaml" 0rickyy0/certstream-server-go
```

```bash
# macOS, Linux o WSL
docker run -d --name certstream -p 127.0.0.1:8080:8080 -v "$(pwd)/docs/certstream-server.yaml:/app/config.yaml" 0rickyy0/certstream-server-go
```

- `-p 127.0.0.1:8080:8080` publica el puerto **solo en tu computadora**: nadie más en tu red puede conectarse.
- [`docs/certstream-server.yaml`](docs/certstream-server.yaml) es una configuración mínima. Explica en comentarios por qué apaga la "recovery" (si no, descargaría todos los logs desde el principio) y por qué no limita las direcciones.
- Para comprobar que está vivo: `docker logs certstream`. Para apagarlo: `docker stop certstream && docker rm certstream`.

**2. Decirle al Radar dónde está.** Crea el archivo `.env.local` en la carpeta del proyecto (Git lo ignora) con esta línea:

```
CT_SOURCE_URL=ws://127.0.0.1:8080/
```

**3. Reiniciar la app** (`Ctrl+C` y `npm run dev` otra vez), porque la dirección se lee al arrancar. Abre `/radar`: el estado dice **En vivo**, y aparece un selector para cambiar entre "En vivo" e "Invernadero (modo demo)". El modo que elijas se recuerda en ese navegador.

Qué conviene saber:

- `CT_SOURCE_URL` es la dirección del servidor, con `ws://` o `wss://`. La del ejemplo (`/`) es el flujo reducido; no uses `/full-stream` ni `/domains-only`. Si la dirección no empieza con `ws://` o `wss://`, el Radar la ignora y funciona en Modo demo.
- Si ejecutas la app dentro de WSL, levanta Docker también desde WSL (Docker Desktop con integración WSL), para que `127.0.0.1` sea la misma máquina.
- Si el servidor no responde durante más de 30 segundos, el Radar te ofrece pasar al Invernadero, pero no cambia solo. Cuando vuelve, te ofrece regresar a "En vivo".
- El Radar muestra como máximo 10 certificados normales por segundo en el flujo, aunque lleguen unos 250 por segundo. Las malezas y los brotes siempre se muestran todos.
- Las pruebas automáticas nunca usan una Fuente CT real: ignoran `CT_SOURCE_URL` y usan el Modo demo.

## Cómo funciona

```mermaid
flowchart LR
    UI[Interfaz web<br/>Next.js + React] -->|lista de dominios| API[API /api/check]
    API --> Cache[(Caché<br/>1 hora)]
    API --> Checker[Verificador TLS]
    Checker -->|DNS + bloqueo de IPs privadas| Net((Sitios en internet))
    Checker --> Health[Clasificación<br/>Sana … Podrida]
    Health --> UI
```

1. La interfaz guarda tu lista de dominios en el navegador y le pide a la API que los revise.
2. La API valida los dominios y devuelve los resultados recientes desde la caché.
3. El verificador resuelve el DNS, **rechaza direcciones privadas** (protección contra SSRF), completa el handshake TLS y lee el certificado, sin enviar peticiones HTTP.
4. La clasificación calcula los días restantes en UTC y asigna el estado.

Más detalle en [`docs/arquitectura.md`](docs/arquitectura.md).

## Cómo se construyó

Este proyecto es un experimento de **spec-driven development** con [Kiro](https://kiro.dev): el código lo escribe un agente de IA a partir de una especificación, y la revisión humana se hace sobre el comportamiento, no sobre el código.

| Pieza | Dónde | Para qué |
|---|---|---|
| Requisitos en formato EARS | [`.kiro/specs/cert-garden-monitor/requirements.md`](.kiro/specs/cert-garden-monitor/requirements.md) | Qué debe hacer la app, con criterios comprobables |
| Diseño técnico | [`.kiro/specs/cert-garden-monitor/design.md`](.kiro/specs/cert-garden-monitor/design.md) | Cómo se construye |
| Tareas | [`.kiro/specs/cert-garden-monitor/tasks.md`](.kiro/specs/cert-garden-monitor/tasks.md) | En qué orden, ligadas a cada requisito |
| Steering | [`.kiro/steering/`](.kiro/steering/) | Reglas permanentes: stack, estructura, tono y documentación |
| Skills de revisión | [`.kiro/skills/`](.kiro/skills/) | Revisiones automáticas en cada etapa |

Cada iteración sigue este ciclo:

```
requirements-review → diseño → design-review → tareas → construcción → ui-ux-review → spec-sync
```

Cada prueba automática menciona el requisito que verifica, así que es posible rastrear cualquier comportamiento desde la spec hasta el código y su prueba.

## Cómo se construyó el Radar

El Radar se hizo con el mismo ciclo, y tres decisiones merecen contarse:

- **Una validación independiente reveló el sobreajuste.** Los pesos de la detección se eligieron con un conjunto de 115 ejemplos. Una primera validación con 50 dominios que el detector no conocía mostró el problema: 19 de 25 imitaciones y 3 falsos positivos de 25. Como las reglas se retocaron mirando esos fallos, ese conjunto quedó "contaminado", y se escribió otro (v2) sin acceso a los pesos. Desde entonces, los pesos y el conjunto de validación están congelados, con una huella que impide cambiarlos sin aprobación.
- **Se eligió una detección conservadora.** Con la validación v2, el Radar detecta **17 de 25 imitaciones y 0 falsos positivos de 25**. No llega a la meta del 85 % de detección, y se aceptó a propósito: es mejor perder alguna imitación que acusar a un sitio legítimo. La mejora prevista está en el [Roadmap](#roadmap).
- **Se optimizó sin cambiar ningún resultado.** Un archivo guardado antes de optimizar comprueba que cada puntaje, marca y señal sigue igual. Un certificado con 1.000 dominios pasó de unos **5,2 s a unos 30 ms**, porque cada par dominio-marca se calcula una sola vez y se descartan rápido los que no pueden puntuar. Y la respuesta de la interfaz a un clic, con 500 certificados por segundo, bajó de **134 a 39 ms**, porque la pantalla se actualiza cada 100 ms y las filas ya dibujadas no se vuelven a dibujar.

## Pruebas

```bash
npm test                  # lógica, sin internet
npm run test:integration  # conexión real con badssl.com y github.com (necesita internet)
npm run test:e2e          # navegador real: menú, vistas y gestión de dominios
npm run lint              # estilo y tipos
npm run test:perf         # rendimiento del Radar (servidor y latencia); tarda unos minutos
npm run test:soak         # memoria del Radar durante 30 minutos; dura unos 31 minutos
npm run radar:demo-data   # regenera el archivo del Modo demo del Radar
npm run radar:validation-check                          # revisa el formato del conjunto de validación (no calcula puntajes)
npm run radar:validation-hash -- --reason "<motivo>"    # regenera su huella; solo con aprobación (ver su diseño)
```
`test:perf` y `test:soak` no forman parte de `npm test` ni de `npm run test:e2e`. Córrelos por separado y con la máquina libre (sin otra prueba ni compilación en marcha), porque miden tiempos. Construyen la app y la arrancan en los puertos 3200 y 3201, así que no choca con un `npm run dev` abierto.

La primera vez, antes de `npm run test:e2e`, instala el navegador de pruebas:

```bash
npx playwright install chromium
npx playwright install-deps chromium   # en Linux puede pedir permisos de administrador
```

### Regenerar las capturas

```bash
npm run screenshots
```

El comando:

1. Compila y arranca la app en modo producción en `http://localhost:3100`, salvo que ya haya un servidor respondiendo en ese puerto.
2. Carga en Mi lista los dominios de [`examples/dominios-prueba.txt`](examples/dominios-prueba.txt).
3. Espera a que terminen las revisiones, salvo en el jardín de muestra, que usa datos simulados. Por eso `npm run screenshots -- jardin-muestra` funciona sin internet.
4. Guarda las capturas en [`docs/img/`](docs/img/): 1440 × 900 en escritorio y 390 × 844 en móvil, en español.
5. Si alguna pesa más de 600 KB, termina con error.

Necesita internet, porque revisa los sitios reales, y el navegador de Playwright instalado. Para usar otro puerto: `PORT=3200 npm run screenshots`.

## Stack

Next.js (App Router) · TypeScript · Tailwind CSS · Node.js `tls` · Vitest · Playwright

## Problemas conocidos

Pendientes para la próxima iteración, registrados en las tareas 26 a 28 de [`.kiro/specs/cert-radar/tasks.md`](.kiro/specs/cert-radar/tasks.md):

- **El menú del filtro "Emisor" se sale de la pantalla.** Se abre hacia la derecha, se sale por el borde, corta los nombres y varios "Let's Encrypt…" se ven iguales. Debería abrirse hacia la izquierda, mostrar el nombre completo y desplazarse por dentro.
- **Falta una auditoría de seguridad independiente.** El código tiene pruebas de seguridad propias, pero todavía no lo revisó una herramienta o una persona que no lo haya escrito.
- **La revisión manual en el navegador quedó parcial.** Falta terminarla en escritorio, móvil, modo oscuro y solo con el teclado.

## Limitaciones conocidas del Radar

- **La detección es conservadora:** prioriza no dar falsas alarmas sobre detectarlo todo (17 de 25 imitaciones en la validación, y ningún falso positivo). Ver [Cómo se construyó el Radar](#cómo-se-construyó-el-radar).
- **Marcas de 5 letras al final de una palabra con guiones:** con `apple`, `pineapple.com` cumple, pero `myapple-login.example` no. Las marcas de 6 o más letras cuentan en cualquier posición.
- **La tabla de caracteres confundibles es parcial:** un dominio con letras de otro alfabeto que no estén en la tabla no se detecta con esa señal.
- **Una marca real parecida a otra:** algunos nombres legítimos (por ejemplo, una tienda llamada Appie) se parecen lo bastante a una marca de la lista como para marcarse. Por eso existe la advertencia de uso responsable.
- **Certificados con muchas marcas muy repetidas:** si 500 marcas distintas coinciden con las palabras más repetidas de un certificado grande, analizarlo tarda unos 230 ms (sin bloquear el servidor más de 17 ms). No es un caso de la práctica.
- **Safari en local:** la sesión del Radar usa una cookie `Secure`, y Chrome, Edge y Firefox la aceptan en `http://localhost`. No se probó en Safari: si el Radar no abre ahí, es por esa cookie. Con HTTPS no aplica.

## Roadmap

- **Radar del jardín** (spec `cert-radar`): listo. Ya funciona en Modo demo y con una Fuente CT en vivo (ver [Ver certificados reales en el Radar](#ver-certificados-reales-en-el-radar)).
- **Detectar más imitaciones en el Radar:** hoy la detección es conservadora. En la validación v2 encontró 17 de 25 imitaciones y no dio ninguna falsa alarma. La mejora prevista es ampliar la lista de palabras de engaño (por ejemplo `devoluciones`, `mensajes` y `recuperar`, entre otras) y medir el cambio con una validación v3 nueva, escrita sin conocer los pesos.

## Licencia

[MIT](LICENSE) © Gaby

---

Hecho por **Gaby**, Site Reliability Engineer en Panamá 🇵🇦 · [GitHub](https://github.com/gabycarol04) · [LinkedIn](https://www.linkedin.com/in/gabycarol04/)
