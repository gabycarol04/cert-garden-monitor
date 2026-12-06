# cert-garden-monitor
🌱 TLS certificate monitor that turns your domains into a garden: plants bloom when certs are healthy and wilt as they near expiry.

Cert Garden Monitor vigila los certificados HTTPS de una lista de dominios y muestra cada uno como una planta.

| Planta | Estado | Qué significa |
|---|---|---|
| 🌸 Verde y florecida | Sana | Faltan más de 30 días para que venza el certificado. |
| 🍂 Inclinada y ámbar | Marchita | Vence en 8 a 30 días. |
| 🥀 Seca y gris | Seca | Vence en 7 días o menos. |
| ☠️ Oscura, con hongos y borde rojo | Podrida | El certificado ya venció. |
| ⚠️ Maceta vacía | Error | No se pudo leer el certificado (el motivo aparece debajo). |

La especificación está en `.kiro/specs/cert-garden-monitor/`.

## Cómo arrancarla

Se usa desde WSL (Ubuntu 24.04) con Node.js 24.

```bash
cd "/mnt/c/Users/Administrator/Documents/07-Proyectos de Software/cert-garden-monitor"
npm install      # solo la primera vez
npm run dev
```

Abre **http://localhost:3000** en el navegador.

Si el puerto 3000 está ocupado, usa otro con `PORT=3001 npm run dev` y abre http://localhost:3001.

## Revisar dominios desde la terminal

```bash
npm run check                               # revisa la lista de ejemplo
npm run check -- github.com ejemplo.com     # revisa los dominios que indiques
npm run check -- --json github.com          # resultado en formato JSON
```

El comando termina con código `0` si todo está sano o marchito, `1` si algún dominio está seco, podrido o con error, y `2` si el uso es incorrecto (por ejemplo, un dominio inválido).

## Cómo probarla

```bash
npm test           # pruebas de la lógica y de conexión real con badssl.com (necesita internet)
npm run test:e2e   # pruebas en un navegador real: menú, vistas y gestión de dominios
npm run lint       # revisión de estilo y tipos
```

La primera vez, antes de `npm run test:e2e`, instala el navegador de pruebas:

```bash
npx playwright install chromium
sudo npx playwright install-deps chromium   # librerías del sistema, pide tu contraseña
```
