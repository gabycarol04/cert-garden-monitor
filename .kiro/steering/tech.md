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
| Pruebas unitarias e integración | Vitest | Rápido y compatible con TypeScript |
| Pruebas de la interfaz (end-to-end) | Playwright | Prueba el menú, las vistas y la gestión de dominios en un navegador real |
| Calidad de código | ESLint + Prettier (configuración por defecto de Next.js) | Estilo consistente |

## Comandos que deben existir

- `npm install`: instala todo.
- `npm run dev`: levanta la aplicación en `http://localhost:3000`.
- `npm test`: ejecuta las pruebas unitarias y de integración.
- `npm run test:e2e`: ejecuta las pruebas de Playwright.
- `npm run check`: ejecuta el comando de terminal del Requirement 11 de la spec (salida en tabla o `--json`).
- `npm run lint`: revisa el estilo del código.

## Reglas

1. **Sin servicios externos en local:** nada de bases de datos, Docker, cuentas en la nube ni variables de entorno obligatorias para arrancar.
2. **Dependencias mínimas:** no agregues una librería si la plataforma (Node.js, Next.js o el navegador) ya resuelve el problema. Si agregas una, justifícalo en `design.md`.
3. **El Verificador solo corre en el servidor**, nunca en el navegador. La Interfaz web solo habla con la API.
4. **Seguridad desde el inicio:** valida todas las entradas, aplica el bloqueo de IPs privadas del Requirement 9 *después* de resolver el DNS y nunca registres en logs datos sensibles.
5. **Toda regla de negocio va con pruebas:** cada criterio de aceptación con lógica (umbrales, validación de dominios, bloqueo de IPs) tiene al menos una prueba que menciona el número de requisito en su nombre, por ejemplo `Req 7.3: 7 días restantes es SECA`.
6. **Antes de marcar una tarea como terminada:** ejecuta `npm run lint`, `npm test` y, si la tarea toca la interfaz, `npm run test:e2e`. Todo debe pasar.
7. **Fechas siempre en UTC**, y la lógica de fechas recibe el reloj como parámetro para poder simularlo en las pruebas.
8. **Accesibilidad:** elementos interactivos navegables con teclado, etiquetas `aria` donde haga falta y contraste suficiente en modo claro y oscuro.
