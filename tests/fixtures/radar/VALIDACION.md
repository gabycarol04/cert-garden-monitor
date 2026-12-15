# Cómo completar el conjunto de validación del Radar

Este archivo explica cómo llenar `dataset-validation-v2.json`, en esta misma carpeta. Es el conjunto que comprueba que la detección de malezas imitadoras funciona con ejemplos **nuevos**, que no se usaron para elegir los pesos (spec `cert-radar`, Requirements 12.14 a 12.16).

## Por qué hay una versión 2

La versión 1 (`dataset-validation.json`) se usó el 2026-12-13 y, después, se cambiaron las reglas de detección mirando sus fallos. Por eso quedó contaminada: ya no sirve para comprobar la detección con ejemplos nuevos. Se guarda sin cambios, solo como registro, y la prueba ya no la usa. La versión 2 empieza vacía y usa el mismo formato.

## Quién lo escribe

- **No lo escribe el agente de IA** que construye la app, porque conoce los pesos y podría elegir, sin querer, ejemplos fáciles.
- Lo escribe la dueña del proyecto, o una herramienta que **no conozca** los pesos ni las reglas de detección del diseño.
- Escribe todos los dominios **antes** de ver cómo los puntúa la app. No pruebes un dominio en la app para decidir si lo pones.

## Qué tiene que tener

### 25 imitaciones

Dominios inventados que imitan a una de estas marcas: `paypal`, `apple`, `microsoft`, `google`, `amazon`, `netflix`, `facebook`, `instagram` y `whatsapp`.

- **Solo terminaciones reservadas:** cada una termina en `.example` o `.test`, que no existen en internet. Nunca uses un dominio de phishing real.
- **Al menos 5 de cada tipo:**

  | Señal | Qué es | Ejemplo (no lo copies) |
  |---|---|---|
  | `a` | La marca aparece tal cual, junto a otras palabras | `paypal-pagos-hoy.example` |
  | `b` | Letras cambiadas por números o letras parecidas: 0 por o, 1 por l o i, 5 por s, rn por m, vv por w | `micr0soft-cuenta.test` |
  | `c` | Un error de tipeo: una letra de más, de menos, cambiada o dos letras intercambiadas | `netlfix.example` |
  | `d` | Letras de otro alfabeto que se parecen a las latinas, por ejemplo la "о" cirílica | `gооgle.example` (se escribe en punycode, ver abajo) |

- **Mezcla:** más o menos un tercio "puras" (solo la señal, sin ninguna otra palabra) y el resto con otras pistas: palabras como "login", "cuenta" o "soporte", o muchos subdominios o guiones.
- **Letras de otro alfabeto (`d`):** el dominio va en punycode, la forma que empieza con `xn--`. Para obtenerla, en la terminal: `node -e "console.log(new URL('http://gооgle.example').hostname)"`.

### 25 legítimos

Dominios reales que **no** son imitaciones.

- **Incluye algunos difíciles**, que se parezcan a una marca sin serlo: plurales, palabras que contienen una marca o nombres a una letra de una marca.
- **Que existan:** confírmalo en `https://rdap.org/domain/<dominio>` (debe responder con los datos del dominio, no con "not found").
- **Que no sean de la marca:** no uses los Dominios oficiales de la lista inicial, como `paypal.com` o `apple.com`. Esos ya se prueban aparte.

### Sin repetir

Ningún dominio puede estar ya en `dataset-tuning.json`, el conjunto con el que se eligieron los pesos, ni en `dataset-validation.json`, la versión 1. El comando de revisión lo comprueba.

## Formato

```json
{
  "version": 1,
  "imitations": [
    { "domain": "paypal-pagos-hoy.example", "brand": "paypal", "signal": "a" }
  ],
  "legitimate": [
    { "domain": "ejemplo-real.com", "note": "opcional: por qué es difícil" }
  ]
}
```

- `domain`: en minúsculas, sin `https://` ni rutas.
- `brand`: la marca que imita, tal como aparece en la lista de arriba.
- `signal`: `"a"`, `"b"`, `"c"` o `"d"`.
- `note`: opcional.

## Cómo revisarlo

```bash
npm run radar:validation-check
```

El comando revisa el formato, las cantidades, los repetidos y las terminaciones. **No calcula puntajes**, para que no veas resultados mientras lo completas. Si hay problemas, dice cuáles. Corrígelos y vuelve a correrlo hasta que diga que está correcto.

## Cuando esté completo

1. Avísale al agente: la tarea 12 de `cert-radar` genera la huella y corre la prueba.
2. La huella se genera con:

   ```bash
   npm run radar:validation-hash -- --reason "Primera versión de la v2"
   ```

   Guarda la huella en `dataset-validation-v2.sha256`.

3. El archivo y su huella van en un commit propio, sin código ni pesos, cuyo mensaje empieza con `test(radar): actualizar conjunto de validación`. El comando imprime el mensaje completo.

Mientras el archivo esté vacío, la prueba `tests/unit/radar-validation.test.ts` queda en pausa con el mensaje "Falta completar el conjunto de validación", y no falla.

## Si después hay que cambiarlo

Solo con la aprobación de la dueña del proyecto, por un motivo legítimo, por ejemplo un dominio legítimo que dejó de existir. Se regenera la huella con `--reason` y se explica el cambio en el commit. Nunca se cambia el conjunto para que una prueba pase, y nunca en el mismo commit que los pesos (`src/lib/radar/detect/weights.ts`).
