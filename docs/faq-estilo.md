# Cómo escribir las respuestas de Preguntas frecuentes

Las respuestas se generan en `scripts/prerender.js` desde `data.json`. Cada una se arma con estas partes, en este orden:

| Parte | Obligatoria | Qué va |
| --- | --- | --- |
| `lead` | Sí | Una oración que responde la pregunta. La cifra o el veredicto clave va en `<strong>`. Máximo unas 25 palabras. |
| `table` | No | Los números para comparar: `{ head, rows }`. La primera columna es la fila (`th`). La primera celda de `head` nombra las filas ("Medio", "Opción", "Aspecto") y nunca va vacía. Para comparar proveedores, usá una columna por proveedor (por ejemplo, Ualá Bis contra Mercado Pago). |
| `points` | No | 2 o 3 viñetas cortas: "Elegí X si…", diferencias, pasos. Una idea por viñeta. |
| `note` | No | Letra chica: región, condiciones de contrato, IVA, normativa. |
| `source` | No | Enlace a la página oficial. |

## Plantillas por tipo de pregunta

- **Tasa** ("¿Cuánto cobra X?"): `lead` con la tasa principal y la acreditación, `table` con Medio · Comisión · Acreditación, `note` con condiciones, `source`.
- **Comparación** ("¿Qué conviene más: X o Y?"): `lead` con el veredicto, `table` con una columna por proveedor, `points` con "Si necesitás… / Si podés esperar…", `note` con el enlace a la calculadora.
- **Ranking** ("¿Cuánto me descuentan…?"): `lead` con el rango en pesos, `table` ordenada de más barato a más caro, `note` con normativa e IVA.
- **Definición** ("¿Qué es…?"): `lead` con la definición en una o dos oraciones, `table` con las diferencias prácticas.
- **Decisión** ("¿Conviene X o Y?"): `lead` con "Depende de…" y la regla general, `table` con las tasas, `points` con "Elegí X si…".
- **Cómo funciona el sitio**: `lead` corto, `points` con el detalle.

## Reglas

- La respuesta va primero. Nada de contexto antes del dato.
- Una sola cifra en negrita por `lead` (dos si la pregunta pide débito y crédito).
- Números en tabla, no en oraciones, cuando hay más de dos.
- Las advertencias van en `note`, nunca en el `lead`.
- Voseo, oraciones cortas, sin siglas sin explicar.
- Toda tasa sale de `data.json` con `need()`: si el dato deja de existir, el build falla.
- El JSON-LD (`FAQPage`) se arma con las mismas partes: cada fila de la tabla pasa a ser una oración.
