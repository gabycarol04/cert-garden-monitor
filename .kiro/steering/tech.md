---
inclusion: always
---

# Stack técnico y reglas

## Stack

| Parte | Elección | Motivo |
|---|---|---|
| Runtime | Node.js 24 LTS | Un solo lenguaje para frontend y backend |
| Lenguaje | TypeScript en modo `strict` | Errores detectados antes de ejecutar |
| Framework | Next.js (App Router), última versión estable | Interfaz web y API en un solo proyecto y un solo comando; se puede publicar después sin reescribir |
| Estilos | Tailwind CSS | Diseño responsivo y modo oscuro sin CSS a mano |
| Íconos | `lucide-react` | Íconos consistentes y accesibles |
| Ilustraciones de plantas | Componentes SVG propios en React | Animables y sin dependencias externas |
| Verificador TLS | Módulo nativo `node:tls` (`tls.connect` + `getPeerCertificate`) | Sin dependencias externas |
| Resolución DNS y bloqueo de IPs privadas | Módulos nativos `node:dns` y `node:net` | Sin dependencias externas |
| Caché de 1 hora | En memoria del servidor (`Map` con expiración) | No requiere base de datos en local |
| Lista del usuario y estado del menú | `localStorage` del navegador | No requiere base de datos ni cuentas |
| Radar: servidor → navegador (cert-radar) | Server-Sent Events en un Route Handler, con latido cada 15 s | Funciona con `next start` sin un servidor propio; los WebSockets no funcionan en Route Handlers |
| Radar: navegador → servidor (cert-radar) | `POST`, `PUT` y `DELETE` en JSON, con una cookie de sesión `HttpOnly`, `Secure` y `SameSite=Strict` | El identificador secreto nunca va en la URL |
| Radar: sesiones, Eventos y contadores (cert-radar) | En memoria del servidor (una sola tarea) | No requiere base de datos ni almacén compartido |
| Radar: Dominio registrado (cert-radar) | `tldts`, versión fija | La plataforma no trae la Public Suffix List (justificado en el `design.md` de cert-radar) |
| Radar: cliente de la Fuente CT (cert-radar) | `ws`, versión fija, solo en el servidor | El WebSocket de Node 24 no puede enviar *pings* (justificado en el `design.md` de cert-radar) |
| Pruebas unitarias e integración | Vitest | Rápido y compatible con TypeScript |
| Pruebas de la interfaz (end-to-end) | Playwright | Prueba el menú, las vistas y la gestión de dominios en un navegador real |
| Calidad de código | ESLint + Prettier (configuración por defecto de Next.js) | Estilo consistente |

## Comandos que deben existir

- `npm install`: instala todo.
- `npm run dev`: levanta la aplicación en `http://localhost:3000`.
- `npm test`: ejecuta las pruebas que no dependen de internet (`tests/unit`).
- `npm run test:integration`: ejecuta las pruebas que se conectan a servicios reales (`tests/integration`, badssl.com y github.com). Necesita internet. Cada prueba tiene 15 segundos y un reintento automático.
- `npm run test:e2e`: ejecuta las pruebas de Playwright.
- `npm run check`: ejecuta el comando de terminal del Requirement 11 de la spec (salida en tabla o `--json`).
- `npm run lint`: revisa el estilo del código.
- `npm run screenshots`: regenera las capturas del README en `docs/img` (necesita internet y el navegador de Playwright; detalles en el README). `npm run screenshots -- radar guia` regenera solo esas.
- `npm run test:unit` (solo `tests/unit`, igual que `npm test`) y `npm run format` (Prettier) también existen.

Del Radar (cert-radar). Cada uno se agrega en la tarea que lo construye:

- `npm run radar:demo-data`: genera el archivo del Modo demo (tarea 2).
- `npm run radar:validation-check` y `npm run radar:validation-hash -- --reason "<motivo>"`: revisan el conjunto de validación y regeneran su huella (tarea 11).
- `npm run test:perf`: pruebas de rendimiento del Radar (el Req 7.6 con el servidor y la latencia del Req 11.1 con el navegador), aparte de `npm test`, `npm run test:integration` y `npm run test:e2e`; tarda unos minutos (tarea 23). **Se corre por separado y con la máquina libre:** nunca en la misma cadena que otra suite ni con otra compilación o `npm run test:e2e` en marcha, porque mide tiempos y otro proceso pesado los infla (el 2026-12-19 falló justo después de la suite e2e y pasó al repetirla sola).
- `npm run test:soak`: la prueba de memoria del Radar (Req 11.2): lo deja abierto 30 minutos y compara la memoria con la de los 5 minutos. Dura unos 31 minutos, por eso va aparte de todo lo demás y no forma parte de `npm run test:perf` (tarea 23).

## Reglas

1. **Sin servicios externos en local:** nada de bases de datos, Docker, cuentas en la nube ni variables de entorno obligatorias para arrancar. Sin `CT_SOURCE_URL`, el Radar funciona en Modo demo, y las pruebas siempre lo usan.
2. **Dependencias mínimas:** no agregues una librería si la plataforma (Node.js, Next.js o el navegador) ya resuelve el problema. Si agregas una, justifícalo en `design.md`.
3. **El Verificador y el Radar solo corren en el servidor**, nunca en el navegador. La Interfaz web solo habla con la API. El Radar nunca conecta el navegador con la Fuente CT.
4. **Seguridad desde el inicio:** valida todas las entradas, aplica el bloqueo de IPs privadas del Requirement 9 *después* de resolver el DNS y nunca registres en logs datos sensibles.
5. **Toda regla de negocio va con pruebas:** cada criterio de aceptación con lógica (umbrales, validación de dominios, bloqueo de IPs) tiene al menos una prueba que menciona el número de requisito en su nombre, por ejemplo `Req 7.3: 7 días restantes es SECA`.
6. **Antes de marcar una tarea como terminada:** ejecuta `npm run lint`, `npm test`, `npm run test:e2e` si la tarea toca la interfaz, y `npm run test:integration` si la tarea toca el Verificador (`src/lib/checker`). Todo debe pasar. Si `test:integration` falla por un sitio externo que no responde, se informa y se vuelve a intentar más tarde; no se cambia el código para que pase.
7. **Fechas siempre en UTC**, y la lógica de fechas recibe el reloj como parámetro para poder simularlo en las pruebas.
8. **Accesibilidad:** elementos interactivos navegables con teclado, etiquetas `aria` donde haga falta y contraste suficiente en modo claro y oscuro.
