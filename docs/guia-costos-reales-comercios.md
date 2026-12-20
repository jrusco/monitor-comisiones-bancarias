<!-- Archivo generado por scripts/build-guide.js a partir de data.json, docs/guia-costos/fuentes.json y docs/guia-costos/guia.template.md. No lo edites a mano: cambiá la fuente y volvé a correr `node scripts/build-guide.js`. -->

# Cuánto te cuesta de verdad cobrar con tarjeta y QR

Guía para dueños de comercios chicos (kiosco, almacén, ferretería) sobre el costo real de cobrar: comisiones, plazos de acreditación, costos fijos de terminal, impuestos y retenciones, y cuotas.

Cada cifra tiene una nota al pie con su fuente, la fecha desde la que rige y la fecha en que la verificamos. Las comisiones de las entidades que compara cobrocontarjeta.com.ar (Mercado Pago, Ualá, Getnet, Naranja X, Banco Galicia, Clover, Payway y Banco Provincia) salen de data.json, el mismo archivo que actualiza cobrocontarjeta.com.ar cada semana. Si una cifra lleva más de 90 días sin verificar, lo indicamos en las notas al pie.

## Índice

1. [Lo esencial](#1-lo-esencial)
2. [Qué cobra cada uno](#2-qué-cobra-cada-uno)
3. [Cuánto te cuesta esperar la plata](#3-cuánto-te-cuesta-esperar-la-plata)
4. [Costos fijos y letra chica](#4-costos-fijos-y-letra-chica)
5. [Impuestos y retenciones](#5-impuestos-y-retenciones)
6. [Cuotas: el costo que no se ve](#6-cuotas-el-costo-que-no-se-ve)
7. [Cuánto pagás por mes según tu comercio](#7-cuánto-pagás-por-mes-según-tu-comercio)
8. [Lo que no pudimos verificar](#8-lo-que-no-pudimos-verificar)

## 1. Lo esencial

- **No hay un tope legal de comisión.** El DNU 70/2023 reemplazó el artículo 15 de la Ley de Tarjetas de Crédito por un deber de informar la tasa de financiación[^dnu70][^ley25065]. Hoy cada procesador y cada agregador publica su propia comisión, y las cifras de 0,8 % en débito y 1,8 % en crédito que circulan como «topes» no salen de la ley vigente. Como referencia histórica, desde 2005 la Ley 26.010 había fijado en el art. 15 un máximo de descuento al comercio de 3% en crédito y 1,5% en débito bancario; el DNU 70/2023 eliminó ese tope[^ley25065_original].
- **Si sos monotributista, la comisión de débito con terminal Payway es 0 %** (pagás igual la conectividad de la terminal, ver sección 4). La Ley 27.253 prohíbe comisiones en las operaciones con débito que alcanza y manda al Poder Ejecutivo eliminar ese costo para los monotributistas[^ley27253]. Payway lo publica como comisión 0 % en débito para monotributistas[^payway_monotributo_debito]. Mercado Pago y Ualá no publican esa excepción en sus tablas.
- **Cobrar en el momento tiene precio.** En la Provincia de Buenos Aires, Mercado Pago Point cobra 6,29 % + IVA[^dj-mercadopago] en crédito en el momento y 4,40 % + IVA[^dj-mercadopago] si esperás 10 días: 1,89 puntos de diferencia, bastante más que lo que te cuesta la inflación en esos días (0,72 %, ver sección 3).
- **El IVA de la comisión es costo si sos monotributista.** Un responsable inscripto lo recupera como crédito fiscal; un monotributista no[^monotributo_iva].
- **La terminal bancaria «gratis» dura 12 meses.** Getnet cobra $51.500 + IVA por mes por terminal, con 12 meses bonificados para altas hasta el 31/12/2026[^getnet_terminal]. Revisá qué pasa en el mes 13 antes de firmar.

## 2. Qué cobra cada uno

### 2.1 Comisiones que sigue cobrocontarjeta.com.ar

Estas filas salen tal cual de `data.json`. Las comisiones de Mercado Pago son las de la Provincia de Buenos Aires: Mercado Pago cobra distinto según la provincia de tu domicilio.

| Entidad | Concepto | Plazo | Comisión | Verificado por cobrocontarjeta.com.ar |
| --- | --- | --- | --- | --- |
| Payway (vía BNA) [^dj-bna] | Débito (Terminal/QR) | 1 día hábil | Hasta 1,4 % - 1,6 % + IVA (según marca) | 20 de dic de 2026 |
| Payway (vía BNA) [^dj-bna] | Crédito (Terminal/QR) | 8 días hábiles (micro/pequeña) | Hasta 2 % + IVA | 20 de dic de 2026 |
| Payway (vía BNA) [^dj-bna] | QR (Transferencias) | Inmediato | Hasta 0,8 % + IVA | 20 de dic de 2026 |
| Banco Provincia [^dj-bapro] | Débito | 24 hs hábiles | 0,8 % + IVA | 20 de dic de 2026 |
| Banco Provincia [^dj-bapro] | Crédito | 8-10 días hábiles | 1,8 % + IVA | 20 de dic de 2026 |
| Banco Provincia [^dj-bapro] | Clave DNI (Token) | Inmediato | 0,6 % | 20 de dic de 2026 |
| Banco Provincia [^dj-bapro] | QR (Saldo en Cuenta) | Inmediato | 0,8 % + IVA | 20 de dic de 2026 |
| Mercado Pago [^dj-mercadopago] | Point - Débito | En el momento | 3,14 % + IVA | 20 de dic de 2026 |
| Mercado Pago [^dj-mercadopago] | Point - Crédito | En el momento | 6,29 % + IVA | 20 de dic de 2026 |
| Mercado Pago [^dj-mercadopago] | Point - Crédito | 10 días | 4,40 % + IVA | 20 de dic de 2026 |
| Mercado Pago [^dj-mercadopago] | QR | En el momento | 0,80 % - 6,29 % + IVA (según medio) | 20 de dic de 2026 |
| Ualá (Bis) [^dj-uala] | mPOS - Débito | En el momento | 2,9 % + IVA | 20 de dic de 2026 |
| Ualá (Bis) [^dj-uala] | mPOS - Crédito | En el momento | 4,9 % + IVA | 20 de dic de 2026 |
| Ualá (Bis) [^dj-uala] | Link de Pago | En el momento | 4,9 % + IVA | 20 de dic de 2026 |
| Getnet [^dj-getnet] | Débito | 1 día hábil | Hasta 1 % + IVA | 20 de dic de 2026 |
| Getnet [^dj-getnet] | Débito | Inmediata (cuenta Santander) | Hasta 1,53 % + IVA | 20 de dic de 2026 |
| Getnet [^dj-getnet] | Crédito | 8 días hábiles | Hasta 2 % + IVA | 20 de dic de 2026 |
| Getnet [^dj-getnet] | Crédito | Inmediata (cuenta Santander) | Hasta 7,28 % + IVA | 20 de dic de 2026 |
| Getnet [^dj-getnet] | QR (Dinero en cuenta) | Inmediata | Hasta 0,8 % + IVA | 20 de dic de 2026 |
| Naranja X [^dj-naranjax] | Débito (Tap/QR) | Inmediata | 1,2 % + IVA | 20 de dic de 2026 |
| Naranja X [^dj-naranjax] | Crédito (Tap/QR) | Inmediata | 4,5 % + IVA | 20 de dic de 2026 |
| Naranja X [^dj-naranjax] | QR (Dinero en cuenta) | Inmediata | 0,8 % + IVA | 20 de dic de 2026 |
| Banco Galicia (Nave) [^dj-galicia] | Débito | Inmediata | 1,6 % + IVA | 20 de dic de 2026 |
| Banco Galicia (Nave) [^dj-galicia] | Débito | 1 día | 0,8 % + IVA (máximo publicado) | 20 de dic de 2026 |
| Banco Galicia (Nave) [^dj-galicia] | Crédito | Inmediata | 5,8 % + IVA | 20 de dic de 2026 |
| Banco Galicia (Nave) [^dj-galicia] | Crédito | Hasta 18 días hábiles | 1,8 % + IVA (máximo publicado) | 20 de dic de 2026 |
| Banco Galicia (Nave) [^dj-galicia] | QR (Dinero en cuenta) | Inmediata | 0,8 % + IVA | 20 de dic de 2026 |
| Clover [^dj-clover] | Débito | 1 día hábil | 1 % + IVA | 20 de dic de 2026 |
| Clover [^dj-clover] | Crédito | 8 días hábiles (persona física o pequeña empresa) | 1,8 % + IVA | 20 de dic de 2026 |
| Clover [^dj-clover] | QR (Transferencias) | Inmediato | 0,8 % + IVA | 20 de dic de 2026 |

### 2.2 Otras comisiones publicadas

- **Mercado Pago en otras provincias.** En CABA, Corrientes, Jujuy, La Pampa, Misiones, Neuquén, Salta, San Luis, Tierra del Fuego y Tucumán: débito 2,99 % en el momento o 2,75 % a 2 días; crédito 5,99 % en el momento, 5,19 % a 5 días o 4,19 % a 10 días[^mp_caba]. En Buenos Aires también podés elegir débito 2,89 % a 2 días; crédito 5,45 % a 5 días[^mp_pba_plazos]. Las tarjetas de crédito extranjeras suman +3%[^mp_extranjeras]. No hay plazos de 18 ni 35 días.
- **Payway, tabla completa:** débito 1,4 % (Visa, Cabal, Discover) y 1,6 % (Mastercard); crédito y prepaga 2 %; American Express 2,8 %; pagos con transferencia 0,8 % (comisiones máximas, por terminal o QR)[^payway_aranceles]. Son comisiones máximas: tu contrato puede tener una menor.
- **Banco Provincia.** Banco Provincia vende terminales de Payway y de Fiserv con comisiones distintas de las que publica Payway por su cuenta: débito vía Payway 1,2% + IVA (Visa) y 1,4% + IVA (Mastercard); débito vía Fiserv 0,8% + IVA en 24 horas hábiles; crédito en 1 pago vía Fiserv 1,8% + IVA y vía Payway 2% + IVA, en 8, 10 o 18 días hábiles; American Express 2,8%; cuotas acreditadas a las 48 horas hábiles[^bapro_aranceles]. Clave DNI cuesta 0,6 %[^dj-bapro] con acreditación inmediata: la página del banco no le suma IVA.
- **Getnet (Santander):** plazo estándar: débito hasta 1% + IVA (1 día hábil), crédito en 1 pago hasta 2% + IVA (8 días hábiles); acreditación inmediata: débito hasta 1,53% + IVA, crédito hasta 7,28% + IVA, solo con cuenta Santander; +0,7% en Visa y Mastercard internacionales; QR con dinero en cuenta 0,80% + IVA[^getnet_aranceles]. Getnet publica comisiones «hasta», así que la tuya puede ser menor.
- **Pagos con transferencia (QR interoperable).** El BCRA fija un precio de 0,6% a 0,8% del monto; gratis los primeros 3 meses calendario completos para comercios pequeños, hasta 1.000 UVA por mes[^pct_bcra].
- **Débito en dólares:** los comercios pueden cobrar en dólares con tarjeta de débito desde el 28/02/2025[^usd_debito].

## 3. Cuánto te cuesta esperar la plata

Si la plata de una venta llega dentro de unos días, con inflación esa plata vale menos cuando llega. Lo calculamos así:

> costo de esperar = monto × (1 − 1 / (1 + inflación mensual)^(días corridos / 30))

Usamos la inflación de octubre de 2026: 2,2% mensual y 33,1% interanual (octubre de 2026)[^indec_ipc]. Para pasar días hábiles a corridos multiplicamos por 7/5 (8 días hábiles ≈ 11,2 días corridos; no cuenta feriados).

- Una venta de $100.000 en crédito acreditada a 8 días hábiles pierde $809 (0,81 %).
- La misma venta a 10 días corridos pierde $723 (0,72 %).

**Plazos que fija el BCRA.** Las tarjetas de crédito en 1 pago se acreditan en un máximo de 8 días hábiles para micro y pequeños comercios; 10 para medianas empresas; 18 para grandes empresas[^bcra_a7305]. Payway los aplica así: débito 1 día hábil; crédito en 1 pago 5, 8, 10 o 18 días hábiles según categoría BCRA (8 para micro y pequeñas, 10 para medianas y grandes de gastronomía, salud, turismo y alojamiento, 18 para el resto de las grandes); Cuotas MiPyME 10 días hábiles; pagos con transferencia inmediato[^payway_plazos]. Un kiosco o un almacén micro o pequeño cobra el crédito a 8 días hábiles, no a 18. Payway pide estar inscripto como PyME para aplicar ese plazo[^payway_plazos].

## 4. Costos fijos y letra chica

### 4.1 Terminal

| Proveedor | Costo mensual | Con IVA (si sos monotributista) |
| --- | ---: | ---: |
| Payway, conectividad | $6.100 + IVA por mes por terminal activa[^payway_conectividad] | $7.381 |
| Getnet, desde el mes 13 | $51.500 + IVA[^getnet_terminal] | $62.315 (= $747.780 por año) |
| Fiserv vía Banco Provincia | no publicado | — |
| Mercado Pago Point, Ualá Bis | sin abono: comprás el lector | — |

Payway publica dos valores que no coinciden: el aviso de conectividad de arriba y un PDF de precios con terminal POS $3.999 + IVA por mes; multa por contracargo $415 + IVA; falta de cierre de lote $200 + IVA hasta 50 transacciones[^payway_pdf_precios]. No queda claro si se suman, así que confirmalo con Payway antes de firmar. En los cálculos de la sección 7 usamos $6.100 + IVA.

### 4.2 Bonificaciones e inactividad

- **Banco Provincia** bonificó 12 meses de mantenimiento de terminal en una promoción: mantenimiento de terminal bonificado 12 meses para altas entre el 01/08/2026 y el 30/09/2026 (Provincia de Buenos Aires y CABA)[^bapro_promo_terminal]. Las condiciones para conservarla eran: Payway: la terminal es «activa» si vende al menos $1.000 por mes; Fiserv: la bonificación se pierde tras 3 meses consecutivos sin ventas[^bapro_inactividad].
- **Getnet** bonifica 12 meses a las altas hasta el 31/12/2026[^getnet_terminal]. La acreditación inmediata solo funciona con cuenta Santander[^getnet_aranceles].
- **Contracargos en Payway:** el límite de contracargos baja de 2% a 1,5% de las operaciones; quien lo supere paga un cargo adicional[^payway_contracargos].

### 4.3 Banco Nación

- **BNA Conecta** (banca electrónica para empresas) no es gratis: membresía $175.000 + IVA por mes; con bonificación por segmento: micro $17.500 + IVA (90%), pequeña $87.500 + IVA (50%), mediana tramo 1 $122.500 + IVA (30%), mediana tramo 2 $140.000 + IVA (20%), grande sin bonificación[^bna_conecta].
- El cargo de «gestión» del tarifario de BNA es 0,25% + IVA con mínimo de US$ 50, por gestión de aceptación o cobro de cobranzas de comercio exterior[^bna_gestion]. No tiene relación con las terminales.
- **Cómo se ve una comisión de QR en un comprobante real.** En un cobro con QR en BNA +Pagos Nación[^bna_comprobante], de una venta de $17.577,50 se descontaron una comisión de 0,60 % más IVA y una «comisión por cuenta y orden de terceros» de 0,20 % más IVA. Llegaron $17.407,35, el 99,03 % de la venta. Las dos comisiones suman 0,80 % más IVA, el precio máximo que fija el BCRA para los pagos con transferencia[^pct_bcra], y el IVA se descuenta aparte de cada una.

## 5. Impuestos y retenciones

### 5.1 IVA sobre las comisiones

Las comisiones llevan IVA del 21%[^iva_general]. Por cada 1 % de comisión, un monotributista paga 0,21 % extra que no recupera. Un responsable inscripto lo computa como crédito fiscal[^monotributo_iva].

### 5.2 Impuesto sobre los créditos y débitos («impuesto al cheque»)

- Alícuota general: 0,6% sobre los créditos y 0,6% sobre los débitos en cuentas bancarias[^icyd_alicuota].
- **Cómputo contra Ganancias:** 33% del impuesto pagado se computa contra Ganancias; 100% para micro y pequeñas empresas; 60% para industrias manufactureras medianas tramo 1[^icyd_computo]. Los monotributistas no pagan Ganancias, así que no tienen contra qué computarlo.
- **Exenciones:** las cuentas que pueden tener exención o alícuota reducida tienen que inscribirse en el «Registro de beneficios fiscales» de ARCA[^icyd_registro].
- **Microempresas:** las microempresas pueden computar hasta 30% del impuesto sobre créditos y débitos pagado como pago a cuenta de hasta 15% de sus contribuciones patronales, por remuneraciones devengadas hasta diciembre de 2026[^rg5817]. Revisá si se prorroga después de diciembre de 2026.
- **Billeteras:** en las últimas horas del 31/12/2025 ARCA notificó a billeteras registradas como proveedores de servicios de pago que dejarían de estar excluidas del impuesto en 2026, y horas después revirtió la medida: siguen excluidas[^icyd_billeteras_2025]. Además, el Decreto 475/2026 amplía las exenciones del impuesto para cuentas de uso exclusivo de empresas de pagos y cobranzas, movilizadores de fondos para consumidores finales, proveedores de activos virtuales, operadores de tarjetas y transportadoras de caudales; varios de esos casos exigen registro previo[^decreto475].

### 5.3 Ingresos Brutos: SIRCREB, SIRTAC y billeteras

- SIRCREB unifica las retenciones de Ingresos Brutos sobre acreditaciones bancarias según el padrón de cada contribuyente; SIRTAC aplica una retención única de Ingresos Brutos sobre los cobros de comercio electrónico con medios de pago digitales, sin importar dónde estén inscriptos el vendedor o el comprador. Ambos los administra la Comisión Arbitral del Convenio Multilateral[^sircreb_sirtac]. SIRTAC no es una capa extra: reemplaza retenciones provinciales que se superponían. No todas las provincias adhieren: consultá en la Comisión Arbitral o en la agencia de tu provincia si la tuya está.
- **Provincia de Buenos Aires, billeteras:** retención de Ingresos Brutos de 0,01% a 5% según padrón sobre acreditaciones en cuentas de pago[^arba_billeteras]. Tu alícuota depende del padrón de ARBA, no del proveedor.
- La alícuota de SIRCREB también la fija el padrón de cada provincia. No hay un porcentaje único: consultá el tuyo en la agencia de recaudación de tu provincia.

### 5.4 CABA: impuesto de sellos en tarjetas

La Ley 6.644 deja sin efecto el impuesto de sellos sobre los resúmenes de tarjetas de crédito emitidos a los titulares entre el 22/12/2022 y el 09/03/2023 y ordena devolverlo[^caba_sellos]. Era un impuesto sobre los resúmenes del titular de la tarjeta, no sobre la liquidación del comercio.

## 6. Cuotas: el costo que no se ve

En cobrocontarjeta.com.ar, el **costo total al vendedor** en cuotas sin interés suma la comisión de crédito (la de 1 pago), el **costo financiero** del plan y, si sos monotributista, el IVA sobre ambas partes. Un responsable inscripto recupera ese IVA como crédito fiscal.

| Proveedor | Costo total al vendedor en 3 cuotas sin interés |
| --- | --- |
| Payway (vía BNA) | hasta 19,93 % (monotributista) · hasta 16,47 % (responsable inscripto) |
| Mercado Pago | 20,30 % (monotributista) · 16,78 % (responsable inscripto) |
| Ualá (Bis) | 18,03 % (monotributista) · 14,90 % (responsable inscripto) |
| Getnet | hasta 13,04 % (monotributista) · hasta 10,78 % (responsable inscripto) |
| Banco Galicia (Nave) | 13,99 % (monotributista) · 11,56 % (responsable inscripto) |
| Clover | 10,65 % (monotributista) · 8,80 % (responsable inscripto) |

Cuando vendés en cuotas, el procesador también te descuenta un cargo financiero si no trasladás el costo al precio. El coeficiente es el número por el que multiplicás el precio de contado para cobrar lo mismo que en un pago. Si no lo aplicás y cobrás el precio de contado en cuotas, perdés:

> costo de no trasladar = 1 − 1 / coeficiente

| Plan | Coeficiente | Lo que perdés si cobrás precio de contado |
| --- | ---: | ---: |
| Banco Provincia, 3 cuotas (ejemplo del banco) | 1,2059[^bapro_coef_3] | 17,07 % |
| Getnet, 3 cuotas, emisor bancario | 1,1100[^getnet_coef] | 9,91 % |
| Getnet, 6 cuotas, emisor bancario | 1,2018[^getnet_coef] | 16,79 % |
| Getnet, 12 cuotas, emisor bancario | 1,4412[^getnet_coef] | 30,61 % |

Getnet también publica una «tasa de interés directa» de 27,10 % para 12 cuotas[^getnet_coef]. Ese número no es lo que perdés: lo que perdés se deriva del coeficiente, que es lo que Getnet te dice que multipliques.

**Cuotas MiPyME (Payway):** Cuota Simple terminó el 30 de junio de 2025 y desde el 1 de julio de 2025 Payway ofrece, como programa privado, Cuotas MiPyME: 3 cuotas 5,93% + IVA y 6 cuotas 11,24% + IVA[^cuotas_mipyme]. Con IVA, un monotributista paga 7,18 % en 3 cuotas y 13,60 % en 6. Para cubrir el cargo, el precio en cuotas tiene que ser el de contado × 1,0773 (3 cuotas) o × 1,1574 (6 cuotas) si sos monotributista, o × 1,0630 y × 1,1266 si sos responsable inscripto y recuperás el IVA. Se acredita a 10 días hábiles[^payway_plazos].

**Programas oficiales:** en enero de 2024 el programa Ahora 12 pasó a llamarse Cuota Simple[^cuota_simple].

## 7. Cuánto pagás por mes según tu comercio

### 7.1 Supuestos

| Perfil | Ventas con tarjeta por mes | Débito | Crédito en 1 pago |
| --- | ---: | ---: | ---: |
| Kiosco | $500.000 | $300.000 | $200.000 |
| Almacén | $1.500.000 | $900.000 | $600.000 |
| Ferretería | $4.000.000 | $2.000.000 | $2.000.000 |

- **Comisión:** porcentaje × ventas. Para Payway en débito usamos 1,60 % (Mastercard, el más alto) salvo para monotributistas, que pagan 0 %. Para Getnet usamos sus comisiones «hasta» en plazo estándar.
- **IVA:** lo sumamos a comisiones y costos fijos solo para monotributistas.
- **Costo de esperar:** la fórmula de la sección 3, con débito a 1 día hábil y crédito a 8 días hábiles en Payway, Getnet y Banco Provincia.
- **Lo que no entra:** impuesto al cheque, Ingresos Brutos, cuotas, compra del lector de Mercado Pago o Ualá, y contracargos. Dependen de tu situación fiscal y de tu provincia (sección 5). El impuesto al cheque depende de en qué cuenta se acredite la plata (sección 5.2).
- **Banco Provincia vía Fiserv:** el banco no publica el costo de la terminal, así que su total no lo incluye. Abajo calculamos cuánto podrías pagar de terminal antes de que deje de convenir.

### 7.2 Kiosco

**Monotributista**

| Opción | Comisión con IVA | Costo fijo con IVA | Costo de esperar | Total por mes | % de las ventas |
| --- | ---: | ---: | ---: | ---: | ---: |
| Banco Provincia vía Fiserv, sin terminal | $7.260 | no publicado | $1.923 | $9.183 + terminal | 1,84 % |
| Getnet, meses 1 a 12 | $8.470 | $0 | $1.923 | $10.393 | 2,08 % |
| Payway (terminal) | $4.840 | $7.381 | $1.923 | $14.144 | 2,83 % |
| Ualá Bis (lector) | $22.385 | $0 | $0 | $22.385 | 4,48 % |
| Mercado Pago Point, crédito a 10 días | $22.046 | $0 | $1.446 | $23.492 | 4,70 % |
| Mercado Pago Point, todo en el momento | $26.620 | $0 | $0 | $26.620 | 5,32 % |
| Getnet, desde el mes 13 | $8.470 | $62.315 | $1.923 | $72.708 | 14,54 % |

**Responsable inscripto**

| Opción | Comisión | Costo fijo | Costo de esperar | Total por mes | % de las ventas |
| --- | ---: | ---: | ---: | ---: | ---: |
| Banco Provincia vía Fiserv, sin terminal | $6.000 | no publicado | $1.923 | $7.923 + terminal | 1,58 % |
| Getnet, meses 1 a 12 | $7.000 | $0 | $1.923 | $8.923 | 1,78 % |
| Payway (terminal) | $8.800 | $6.100 | $1.923 | $16.823 | 3,36 % |
| Ualá Bis (lector) | $18.500 | $0 | $0 | $18.500 | 3,70 % |
| Mercado Pago Point, crédito a 10 días | $18.220 | $0 | $1.446 | $19.666 | 3,93 % |
| Mercado Pago Point, todo en el momento | $22.000 | $0 | $0 | $22.000 | 4,40 % |
| Getnet, desde el mes 13 | $7.000 | $51.500 | $1.923 | $60.423 | 12,08 % |

### 7.3 Almacén

**Monotributista**

| Opción | Comisión con IVA | Costo fijo con IVA | Costo de esperar | Total por mes | % de las ventas |
| --- | ---: | ---: | ---: | ---: | ---: |
| Banco Provincia vía Fiserv, sin terminal | $21.780 | no publicado | $5.768 | $27.548 + terminal | 1,84 % |
| Payway (terminal) | $14.520 | $7.381 | $5.768 | $27.669 | 1,84 % |
| Getnet, meses 1 a 12 | $25.410 | $0 | $5.768 | $31.178 | 2,08 % |
| Ualá Bis (lector) | $67.155 | $0 | $0 | $67.155 | 4,48 % |
| Mercado Pago Point, crédito a 10 días | $66.139 | $0 | $4.337 | $70.475 | 4,70 % |
| Mercado Pago Point, todo en el momento | $79.860 | $0 | $0 | $79.860 | 5,32 % |
| Getnet, desde el mes 13 | $25.410 | $62.315 | $5.768 | $93.493 | 6,23 % |

**Responsable inscripto**

| Opción | Comisión | Costo fijo | Costo de esperar | Total por mes | % de las ventas |
| --- | ---: | ---: | ---: | ---: | ---: |
| Banco Provincia vía Fiserv, sin terminal | $18.000 | no publicado | $5.768 | $23.768 + terminal | 1,58 % |
| Getnet, meses 1 a 12 | $21.000 | $0 | $5.768 | $26.768 | 1,78 % |
| Payway (terminal) | $26.400 | $6.100 | $5.768 | $38.268 | 2,55 % |
| Ualá Bis (lector) | $55.500 | $0 | $0 | $55.500 | 3,70 % |
| Mercado Pago Point, crédito a 10 días | $54.660 | $0 | $4.337 | $58.997 | 3,93 % |
| Mercado Pago Point, todo en el momento | $66.000 | $0 | $0 | $66.000 | 4,40 % |
| Getnet, desde el mes 13 | $21.000 | $51.500 | $5.768 | $78.268 | 5,22 % |

### 7.4 Ferretería

**Monotributista**

| Opción | Comisión con IVA | Costo fijo con IVA | Costo de esperar | Total por mes | % de las ventas |
| --- | ---: | ---: | ---: | ---: | ---: |
| Payway (terminal) | $48.400 | $7.381 | $18.213 | $73.994 | 1,85 % |
| Banco Provincia vía Fiserv, sin terminal | $62.920 | no publicado | $18.213 | $81.133 + terminal | 2,03 % |
| Getnet, meses 1 a 12 | $72.600 | $0 | $18.213 | $90.813 | 2,27 % |
| Getnet, desde el mes 13 | $72.600 | $62.315 | $18.213 | $153.128 | 3,83 % |
| Ualá Bis (lector) | $188.760 | $0 | $0 | $188.760 | 4,72 % |
| Mercado Pago Point, crédito a 10 días | $182.468 | $0 | $14.455 | $196.923 | 4,92 % |
| Mercado Pago Point, todo en el momento | $228.206 | $0 | $0 | $228.206 | 5,71 % |

**Responsable inscripto**

| Opción | Comisión | Costo fijo | Costo de esperar | Total por mes | % de las ventas |
| --- | ---: | ---: | ---: | ---: | ---: |
| Banco Provincia vía Fiserv, sin terminal | $52.000 | no publicado | $18.213 | $70.213 + terminal | 1,76 % |
| Getnet, meses 1 a 12 | $60.000 | $0 | $18.213 | $78.213 | 1,96 % |
| Payway (terminal) | $72.000 | $6.100 | $18.213 | $96.313 | 2,41 % |
| Getnet, desde el mes 13 | $60.000 | $51.500 | $18.213 | $129.713 | 3,24 % |
| Ualá Bis (lector) | $156.000 | $0 | $0 | $156.000 | 3,90 % |
| Mercado Pago Point, crédito a 10 días | $150.800 | $0 | $14.455 | $165.255 | 4,13 % |
| Mercado Pago Point, todo en el momento | $188.600 | $0 | $0 | $188.600 | 4,71 % |

### 7.5 Cuándo conviene una terminal con abono

Con 60% débito y 40% crédito, Payway (con $6.100 + IVA de conectividad) sale más barato que Ualá a partir de **$236.234 por mes en ventas con tarjeta** si sos monotributista, y a partir de **$392.171** si sos responsable inscripto. Getnet desde el mes 13 ($51.500 + IVA) le gana a Ualá a partir de **$2.598.143** para un monotributista.

> punto de equilibrio = costo fijo / (costo variable por peso vendido con Ualá − costo variable por peso vendido con la terminal)

El costo variable incluye comisión, IVA si corresponde y costo de esperar.

**Banco Provincia vía Fiserv.** Para que te convenga frente a Ualá siendo monotributista, la terminal no puede costar más de $10.911 + IVA por mes en el kiosco, $32.733 + IVA en el almacén y $88.948 + IVA en la ferretería.

## 8. Lo que no pudimos verificar

Estas afirmaciones circulan pero no encontramos una fuente primaria, así que no las usamos:

- Los coeficientes de cuotas de Fiserv y los precios de terminales Posnet y Clover que vende Banco Provincia.
- Las condiciones de Macro y BBVA, la lista de bancos de Modo y los programas de FECOBA.
- Una comisión de 0,6 % para el QR de Ualá.
- Contracargos de 0,1% a 0,5% de las ventas y una alícuota de Ingresos Brutos minorista de 0,5% a 1%.
- Qué entidad recibe la «comisión por cuenta y orden de terceros» de los cobros con QR.
- Que Clave DNI sea la comisión más baja del mercado.
- Qué condiciones de renovación ofrecen los bancos al terminar la bonificación de 12 meses.

**Cifras con más de 90 días sin verificar:**

Ninguna: todas las cifras se verificaron dentro de los 90 días anteriores al 20 de dic de 2026.

## Fuentes

[^dj-bna]: Payway (vía BNA): comisiones de data.json, verificadas por cobrocontarjeta.com.ar el 20 de dic de 2026. Fuente: <https://ayuda.payway.com.ar/cobros/plazos-acreditacion-y-comisiones>.
[^dj-bapro]: Banco Provincia: comisiones de data.json, verificadas por cobrocontarjeta.com.ar el 20 de dic de 2026. Fuente: <https://www.bancoprovincia.com.ar/web/adhesion_comercios>.
[^dj-mercadopago]: Mercado Pago: comisiones de data.json, verificadas por cobrocontarjeta.com.ar el 20 de dic de 2026. Fuente: <https://www.mercadopago.com.ar/ayuda/2779#grupo-ba-ch-er-tu>.
[^dj-uala]: Ualá (Bis): comisiones de data.json, verificadas por cobrocontarjeta.com.ar el 20 de dic de 2026. Fuente: <https://www.ualabis.com.ar/lectores>.
[^dj-getnet]: Getnet: comisiones de data.json, verificadas por cobrocontarjeta.com.ar el 20 de dic de 2026. Fuente: <https://www.getnet.net/ar/aranceles>.
[^dj-naranjax]: Naranja X: comisiones de data.json, verificadas por cobrocontarjeta.com.ar el 20 de dic de 2026. Fuente: <https://www.naranjax.com/codigo-qr-comercios>.
[^dj-galicia]: Banco Galicia (Nave): comisiones de data.json, verificadas por cobrocontarjeta.com.ar el 20 de dic de 2026. Fuente: <https://www.galicia.ar/empresas/tarjetas-y-cuentas/cuenta-comercio/nave>.
[^dj-clover]: Clover: comisiones de data.json, verificadas por cobrocontarjeta.com.ar el 20 de dic de 2026. Fuente: <https://ar.clover.com/clover-app/>.
[^mp_caba]: Mercado Pago, «¿Cuánto cuesta recibir pagos con Point?» (tabla CABA, Corrientes, Jujuy, La Pampa, Misiones, Neuquén, Salta, San Luis, Tierra del Fuego y Tucumán). Vigente: 6 de mar de 2026. Verificado: 10 de dic de 2026. <https://www.mercadopago.com.ar/ayuda/2779>
[^mp_pba_plazos]: Mercado Pago, «¿Cuánto cuesta recibir pagos con Point?» (tabla Buenos Aires, Chubut, Córdoba y Entre Ríos). Vigente: 6 de mar de 2026. Verificado: 10 de dic de 2026. <https://www.mercadopago.com.ar/ayuda/2779>
[^mp_extranjeras]: Mercado Pago, «¿Cuánto cuesta recibir pagos con Point?» (nota sobre tarjetas de crédito extranjeras y Sucrédito). Vigente: 6 de mar de 2026. Verificado: 10 de dic de 2026. <https://www.mercadopago.com.ar/ayuda/2779>
[^payway_aranceles]: Payway, página oficial de plazos y comisiones de una venta. Vigente: sin fecha publicada. Verificado: 10 de dic de 2026. <https://ayuda.payway.com.ar/cobros/plazos-acreditacion-y-comisiones>
[^payway_monotributo_debito]: Payway, nota al pie de la tabla («Para Monotributistas, la comisión percibida para productos de débito es 0 %»). Vigente: sin fecha publicada. Verificado: 10 de dic de 2026. <https://ayuda.payway.com.ar/cobros/plazos-acreditacion-y-comisiones>
[^payway_plazos]: Payway, página oficial de plazos y comisiones de una venta. Vigente: sin fecha publicada. Verificado: 10 de dic de 2026. <https://ayuda.payway.com.ar/cobros/plazos-acreditacion-y-comisiones>
[^bcra_a7305]: BCRA, «Sobre la reducción de plazos para la liquidación de ventas con tarjeta de crédito» (Comunicación A 7305). Vigente: 1 de jul de 2021. Verificado: 10 de dic de 2026. <https://www.bcra.gob.ar/noticias/sobre-la-reduccion-de-plazos-para-la-liquidacion-de-ventas-con-tarjeta-de-credito/>
[^payway_conectividad]: Payway, «Nuevos términos y condiciones y valores del servicio». Vigente: desde agosto (el aviso no publica el año). Verificado: 10 de dic de 2026. <https://ayuda.payway.com.ar/novedades/nuevos-terminos-y-condiciones-y-valores-del-servicio>
[^payway_contracargos]: Payway, «Nuevos términos y condiciones y valores del servicio». Vigente: desde el 1 de agosto (el aviso no publica el año). Verificado: 10 de dic de 2026. <https://ayuda.payway.com.ar/novedades/nuevos-terminos-y-condiciones-y-valores-del-servicio>
[^payway_pdf_precios]: Payway, «Precios vigentes según tu modalidad de venta» (PDF). Vigente: PDF sin fecha; el servidor informa última modificación 4 de ago de 2025. Verificado: 10 de dic de 2026. <https://payway-com-ar.s3.us-east-1.amazonaws.com/PDF-PRECIOS.pdf>
[^bapro_aranceles]: Banco Provincia, «Potenciá los ingresos de tu comercio», sección de comisiones y plazos vigentes. Vigente: sin fecha publicada. Verificado: 10 de dic de 2026. <https://www.bancoprovincia.com.ar/web/adhesion_comercios>
[^bapro_promo_terminal]: Banco Provincia, «Potenciá los ingresos de tu comercio», legales de la bonificación. Vigente: 1 de ago de 2026 a 30 de sept de 2026. Verificado: 10 de dic de 2026. <https://www.bancoprovincia.com.ar/web/adhesion_comercios>
[^bapro_inactividad]: Banco Provincia, «Potenciá los ingresos de tu comercio», legales de la bonificación. Vigente: 1 de ago de 2026 a 30 de sept de 2026 (legales de la promoción). Verificado: 10 de dic de 2026. <https://www.bancoprovincia.com.ar/web/adhesion_comercios>
[^bapro_coef_3]: Banco Provincia, «Potenciá los ingresos de tu comercio», ejemplo de 3 cuotas. Vigente: sin fecha publicada (ejemplo del banco). Verificado: 10 de dic de 2026. <https://www.bancoprovincia.com.ar/web/adhesion_comercios>
[^getnet_aranceles]: Getnet Argentina, página de comisiones y costos de cobro. Vigente: sin fecha publicada. Verificado: 10 de dic de 2026. <https://www.getnet.net/ar/aranceles>
[^getnet_coef]: Getnet Argentina, página de comisiones y costos de cobro, tabla de tasas por financiamiento. Vigente: sin fecha publicada. Verificado: 10 de dic de 2026. <https://www.getnet.net/ar/aranceles>
[^getnet_terminal]: Getnet Argentina, página principal, legales (***). Vigente: altas hasta 31 de dic de 2026. Verificado: 10 de dic de 2026. <https://www.getnet.net/ar/>
[^bna_conecta]: Banco Nación, «Comisiones y cargos, cartera comercial» (PDF). Vigente: sin fecha única publicada para este cargo. Verificado: 10 de dic de 2026. <https://www.bna.com.ar/Downloads/ComisionesYCargosComercial.pdf>
[^bna_gestion]: Banco Nación, «Comisiones y cargos, cartera comercial» (PDF), sección cobranzas de comercio exterior. Vigente: sin fecha única publicada para este cargo. Verificado: 10 de dic de 2026. <https://www.bna.com.ar/Downloads/ComisionesYCargosComercial.pdf>
[^bna_comprobante]: comprobante de un cobro con QR en BNA +Pagos Nación, aportado al proyecto en el PR 26. No es una comisión publicada. Vigente: 23 de feb de 2026 (fecha del comprobante). Verificado: 2 de dic de 2026. <https://github.com/jrusco/monitor-comisiones-bancarias/pull/26>
[^pct_bcra]: BCRA, texto ordenado «Sistema Nacional de Pagos – Transferencias – Normas complementarias», secciones 5.1.2.2 y 6.3.1. Vigente: texto ordenado actualizado al 8 de sept de 2026 (Com. A 8477). Verificado: 10 de dic de 2026. <https://www.bcra.gob.ar/archivos/Pdfs/Texord/t-snp-tr-nc.pdf>
[^usd_debito]: BCRA, Comunicación A 8180. Vigente: 28 de feb de 2025. Verificado: 10 de dic de 2026. <https://www.bcra.gob.ar/archivos/Pdfs/comytexord/A8180.pdf>
[^ley25065]: Ley 25.065 de Tarjetas de Crédito, texto actualizado. Vigente: texto según DNU 70/2023, art. 19 (BO 21 de dic de 2023). Verificado: 10 de dic de 2026. <https://www.argentina.gob.ar/normativa/nacional/norma-55556/actualizacion>
[^dnu70]: DNU 70/2023. Vigente: BO 21 de dic de 2023. Verificado: 10 de dic de 2026. <https://www.argentina.gob.ar/normativa/nacional/norma-395521/texto>
[^ley25065_original]: Ley 25.065, texto actualizado con la nota de sustitución del art. 15 por la Ley 26.010 (BO 11/1/2005) y luego por el DNU 70/2023. Vigente: BO 11 de ene de 2005 a diciembre 2023. Verificado: 10 de dic de 2026. <https://www.argentina.gob.ar/normativa/nacional/norma-55556/actualizacion>
[^ley27253]: Ley 27.253, art. 10. Vigente: junio 2016. Verificado: 10 de dic de 2026. <https://www.argentina.gob.ar/normativa/nacional/norma-262612/texto>
[^iva_general]: Getnet Argentina, página oficial de comisiones y costos de cobro: su ejemplo cobra $1.210 de comisión por $50.000 al 2 % + IVA, es decir IVA del 21 % sobre la comisión. Vigente: alícuota general vigente. Verificado: 10 de dic de 2026. <https://www.getnet.net/ar/aranceles>
[^monotributo_iva]: ARCA, Monotributo. Vigente: régimen vigente. Verificado: 10 de dic de 2026. <https://www.arca.gob.ar/monotributo/>
[^icyd_alicuota]: Ley 25.413, art. 1 (máximo de 6 por mil); la alícuota general de 6 por mil la fija el Decreto 380/2001. Vigente: Ley 25.413, vigente. Verificado: 10 de dic de 2026. <https://www.argentina.gob.ar/normativa/nacional/norma-66533/texto>
[^icyd_registro]: ARCA, «Impuesto sobre los créditos y débitos en cuentas bancarias y otras operatorias». Vigente: régimen vigente. Verificado: 10 de dic de 2026. <https://www.arca.gob.ar/creditosyDebitos/>
[^icyd_computo]: ARCA, «Cómputo en Ganancias». Vigente: régimen vigente. Verificado: 10 de dic de 2026. <https://www.arca.gob.ar/creditosyDebitos/casos-especiales/computo-en-ganancias.asp>
[^icyd_billeteras_2025]: iProUP (prensa), «ARCA da marcha atrás: Mercado Pago y billeteras exentas de un impuesto clave». ARCA no publicó una norma sobre la marcha atrás. Vigente: 31 de dic de 2025. Verificado: 10 de dic de 2026. <https://www.iproup.com/finanzas/63582-arca-excluye-de-impuesto-clave-a-mercado-pago-app-ypf-y-otras-billeteras>
[^decreto475]: Decreto 475/2026. Vigente: 18 de jun de 2026. Verificado: 10 de dic de 2026. <https://www.argentina.gob.ar/normativa/nacional/norma-426788/texto>
[^rg5817]: ARCA, RG 5817/2026 (modifica la RG 5405 según RG 5632/2024). Vigente: 1 de ene de 2026 a 31 de dic de 2026. Verificado: 10 de dic de 2026. <https://www.boletinoficial.gob.ar/detalleAviso/primera/337607/20260121>
[^sircreb_sirtac]: Argentina.gob.ar, «Sistemas administrados por la Comisión Arbitral (COMARB)», con la tabla de adhesión por jurisdicción. Vigente: sistemas vigentes. Verificado: 10 de dic de 2026. <https://www.argentina.gob.ar/node/201085>
[^arba_billeteras]: ARBA, Resolución Normativa 25/2025. Vigente: 1 de oct de 2025 (agentes ya inscriptos en SIRCUPA) y 1 de nov de 2025 (resto). Verificado: 10 de dic de 2026. <https://normas.gba.gob.ar/ar-b/resolucion/2025/25/534395>
[^caba_sellos]: CABA, Ley 6.644. Vigente: 20 de may de 2023. Verificado: 10 de dic de 2026. <https://boletinoficial.buenosaires.gob.ar/normativaba/norma/662868>
[^cuotas_mipyme]: Cámara Argentina de Comercio, «Payway presentó en la CAC el nuevo Plan Cuotas MiPyME». Vigente: 1 de jul de 2025. Verificado: 10 de dic de 2026. <https://www.cac.com.ar/noticias/pay-way-presento-en-la-cac-el-nuevo-plan-cuotas-mipyme>
[^cuota_simple]: Ministerio de Economía, Resolución 7/2024. Vigente: BO 24 de ene de 2024. Verificado: 10 de dic de 2026. <https://www.boletinoficial.gob.ar/detalleAviso/primera/302063/20240124>
[^indec_ipc]: INDEC, Índice de precios al consumidor (variación mensual); la variación interanual de 33,1% la publicó la prensa con el informe del 12/11/2026. Vigente: octubre 2026. Verificado: 10 de dic de 2026. <https://www.indec.gob.ar/indec/web/Nivel4-Tema-3-5-31>
