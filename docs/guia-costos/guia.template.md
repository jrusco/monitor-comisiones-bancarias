<!-- Archivo generado por scripts/build-guide.js a partir de data.json, docs/guia-costos/fuentes.json y docs/guia-costos/guia.template.md. No lo edites a mano: cambiá la fuente y volvé a correr `node scripts/build-guide.js`. -->

# Cuánto te cuesta de verdad cobrar con tarjeta y QR

Guía para dueños de comercios chicos (kiosco, almacén, ferretería) sobre el costo real de cobrar: aranceles, plazos de acreditación, costos fijos de terminal, impuestos y retenciones, y cuotas.

**Datos al {{fecha_referencia}}.** Cada cifra tiene una nota al pie con su fuente, la fecha desde la que rige y la fecha en que la verificamos. Las tarifas de las entidades que compara el monitor (Mercado Pago, Ualá, Getnet, Naranja X, Banco Galicia, Clover, Payway y Banco Provincia) salen de `data.json`, el mismo archivo que actualiza el monitor cada semana. Si una cifra lleva ⚠️, pasaron más de {{dias_vencimiento}} días desde su última verificación.

Esta guía no es asesoramiento impositivo. Para tu caso concreto, consultá con tu contador.

## Índice

1. [Lo esencial](#1-lo-esencial)
2. [Qué cobra cada uno](#2-qué-cobra-cada-uno)
3. [Cuánto te cuesta esperar la plata](#3-cuánto-te-cuesta-esperar-la-plata)
4. [Costos fijos y letra chica](#4-costos-fijos-y-letra-chica)
5. [Impuestos y retenciones](#5-impuestos-y-retenciones)
6. [Cuotas: el costo que no se ve](#6-cuotas-el-costo-que-no-se-ve)
7. [Cuánto pagás por mes según tu comercio](#7-cuánto-pagás-por-mes-según-tu-comercio)
8. [Lo que no pudimos verificar](#8-lo-que-no-pudimos-verificar)
9. [Cómo se mantiene esta guía](#9-cómo-se-mantiene-esta-guía)

## 1. Lo esencial

- **No hay un tope legal de arancel.** El DNU 70/2023 reemplazó el artículo 15 de la Ley de Tarjetas de Crédito por un deber de informar la tasa de financiación{{ref:dnu70}}{{ref:ley25065}}. Hoy cada procesador y cada agregador publica su propio arancel, y las cifras de 0,8% en débito y 1,8% en crédito que circulan como «topes» no salen de la ley vigente. Como referencia histórica, {{src:ley25065_original}}.
- **Si sos monotributista, el arancel de débito con terminal Payway es 0%** (pagás igual la conectividad de la terminal, ver sección 4). La Ley 27.253 prohíbe comisiones en las operaciones con débito que alcanza y manda al Poder Ejecutivo eliminar ese costo para los monotributistas{{ref:ley27253}}. Payway lo publica como arancel 0% en débito para monotributistas{{ref:payway_monotributo_debito}}. Mercado Pago y Ualá no publican esa excepción en sus tablas.
- **Cobrar al instante tiene precio.** En la Provincia de Buenos Aires, Mercado Pago Point cobra {{fee:mercadopago|Point - Crédito|En el momento}} en crédito al instante y {{fee:mercadopago|Point - Crédito|10 días}} si esperás 10 días: {{calc:mp_diferencia_10d}} puntos de diferencia, bastante más que lo que te cuesta la inflación en esos días ({{calc:espera_100k_10d_pct}}, ver sección 3).
- **El IVA de la comisión es costo si sos monotributista.** Un responsable inscripto lo recupera como crédito fiscal; un monotributista no{{ref:monotributo_iva}}.
- **La terminal bancaria «gratis» dura 12 meses.** Getnet cobra {{src:getnet_terminal}}. Revisá qué pasa en el mes 13 antes de firmar.

## 2. Qué cobra cada uno

### 2.1 Tarifas que sigue el monitor

Estas filas salen tal cual de `data.json`. Los aranceles de Mercado Pago son los de la Provincia de Buenos Aires: Mercado Pago cobra distinto según la provincia de tu domicilio.

{{table:aranceles_monitor}}

### 2.2 Otras tarifas publicadas

- **Mercado Pago en otras provincias.** En CABA, Corrientes, Jujuy, La Pampa, Misiones, Neuquén, Salta, San Luis, Tierra del Fuego y Tucumán: {{src:mp_caba}}. En Buenos Aires también podés elegir {{src:mp_pba_plazos}}. Las tarjetas de crédito extranjeras suman {{src:mp_extranjeras}}. No hay plazos de 18 ni 35 días.
- **Payway, tabla completa:** {{src:payway_aranceles}}. Son aranceles máximos: tu contrato puede tener uno menor.
- **Banco Provincia.** Banco Provincia vende terminales de Payway y de Fiserv con aranceles distintos de los que publica Payway por su cuenta: {{src:bapro_aranceles}}. Clave DNI cuesta {{fee:bapro|Clave DNI (Token)|Inmediato}} con acreditación inmediata: la página del banco no le suma IVA.
- **Getnet (Santander):** {{src:getnet_aranceles}}. Getnet publica tasas «hasta», así que tu arancel puede ser menor.
- **Pagos con transferencia (QR interoperable).** El BCRA fija un precio de {{src:pct_bcra}}.
- **Débito en dólares:** {{src:usd_debito}}.

## 3. Cuánto te cuesta esperar la plata

Si la plata de una venta llega dentro de unos días, con inflación esa plata vale menos cuando llega. Lo calculamos así:

> costo de esperar = monto × (1 − 1 / (1 + inflación mensual)^(días corridos / 30))

Usamos la inflación de octubre de 2026: {{src:indec_ipc}}. Para pasar días hábiles a corridos multiplicamos por 7/5 (8 días hábiles ≈ 11,2 días corridos; no cuenta feriados).

- Una venta de $100.000 en crédito acreditada a 8 días hábiles pierde {{calc:espera_100k_8h}} ({{calc:espera_100k_8h_pct}}).
- La misma venta a 10 días corridos pierde {{calc:espera_100k_10d}} ({{calc:espera_100k_10d_pct}}).

**Plazos que fija el BCRA.** Las tarjetas de crédito en 1 pago se acreditan en un máximo de {{src:bcra_a7305}}. Payway los aplica así: {{src:payway_plazos}}. Un kiosco o un almacén micro o pequeño cobra el crédito a 8 días hábiles, no a 18. Payway pide estar inscripto como PyME para aplicar ese plazo{{ref:payway_plazos}}.

## 4. Costos fijos y letra chica

### 4.1 Terminal

| Proveedor | Costo mensual | Con IVA (si sos monotributista) |
| --- | ---: | ---: |
| Payway, conectividad | {{src:payway_conectividad}} | {{calc:payway_fijo_con_iva}} |
| Getnet, desde el mes 13 | {{calc:getnet_fijo}}{{ref:getnet_terminal}} | {{calc:getnet_fijo_con_iva}} (= {{calc:getnet_fijo_anual_con_iva}} por año) |
| Fiserv vía Banco Provincia | no publicado | — |
| Mercado Pago Point, Ualá Bis | sin abono: comprás el lector | — |

Payway publica dos valores que no coinciden: el aviso de conectividad de arriba y un PDF de precios con {{src:payway_pdf_precios}}. No queda claro si se suman, así que confirmalo con Payway antes de firmar. En los cálculos de la sección 7 usamos {{calc:payway_fijo}}.

### 4.2 Bonificaciones e inactividad

- **Banco Provincia** bonificó 12 meses de mantenimiento de terminal en una promoción: {{src:bapro_promo_terminal}}. Las condiciones para conservarla eran: {{src:bapro_inactividad}}.
- **Getnet** bonifica 12 meses a las altas hasta el 31/12/2026{{ref:getnet_terminal}}. La acreditación inmediata solo funciona con cuenta Santander{{ref:getnet_aranceles}}.
- **Contracargos en Payway:** {{src:payway_contracargos}}.

### 4.3 Banco Nación

- **BNA Conecta** (banca electrónica para empresas) no es gratis: {{src:bna_conecta}}.
- El cargo de «gestión» del tarifario de BNA es {{src:bna_gestion}}. No tiene relación con las terminales.
- **Cómo se ve un arancel de QR en un comprobante real.** En un cobro con QR en BNA +Pagos Nación{{ref:bna_comprobante}}, de una venta de {{calc:bna_venta}} se descontaron una comisión de {{calc:bna_comision_pct}} más IVA y una «comisión por cuenta y orden de terceros» de {{calc:bna_terceros_pct}} más IVA. Llegaron {{calc:bna_neto}}, el {{calc:bna_neto_pct}} de la venta. Las dos comisiones suman 0,80% más IVA, el precio máximo que fija el BCRA para los pagos con transferencia{{ref:pct_bcra}}, y el IVA se descuenta aparte de cada una.

## 5. Impuestos y retenciones

### 5.1 IVA sobre las comisiones

Las comisiones llevan IVA del {{src:iva_general}}. Por cada 1% de arancel, un monotributista paga {{calc:iva_sobre_1pct}} extra que no recupera. Un responsable inscripto lo computa como crédito fiscal{{ref:monotributo_iva}}.

### 5.2 Impuesto sobre los créditos y débitos («impuesto al cheque»)

- Alícuota general: {{src:icyd_alicuota}}.
- **Cómputo contra Ganancias:** {{src:icyd_computo}}. Los monotributistas no pagan Ganancias, así que no tienen contra qué computarlo.
- **Exenciones:** {{src:icyd_registro}}.
- **Microempresas:** {{src:rg5817}}. Revisá si se prorroga después de diciembre de 2026.
- **Billeteras:** {{src:icyd_billeteras_2025}}. Además, el Decreto 475/2026 {{src:decreto475}}.

### 5.3 Ingresos Brutos: SIRCREB, SIRTAC y billeteras

- {{src:sircreb_sirtac}}. SIRTAC no es una capa extra: reemplaza retenciones provinciales que se superponían. No todas las provincias adhieren: consultá en la Comisión Arbitral o en la agencia de tu provincia si la tuya está.
- **Provincia de Buenos Aires, billeteras:** {{src:arba_billeteras}}. Tu alícuota depende del padrón de ARBA, no del proveedor.
- La alícuota de SIRCREB también la fija el padrón de cada provincia. No hay un porcentaje único: consultá el tuyo en la agencia de recaudación de tu provincia.

### 5.4 CABA: impuesto de sellos en tarjetas

La Ley 6.644 {{src:caba_sellos}}. Era un impuesto sobre los resúmenes del titular de la tarjeta, no sobre la liquidación del comercio.

## 6. Cuotas: el costo que no se ve

Cuando vendés en cuotas, el procesador te descuenta un cargo financiero. El coeficiente es el número por el que multiplicás el precio de contado para cobrar lo mismo que en un pago. Si no lo aplicás y cobrás el precio de contado en cuotas, perdés:

> costo de no trasladar = 1 − 1 / coeficiente

| Plan | Coeficiente | Lo que perdés si cobrás precio de contado |
| --- | ---: | ---: |
| Banco Provincia, 3 cuotas (ejemplo del banco) | {{src:bapro_coef_3}} | {{calc:cuota_bapro_3}} |
| Getnet, 3 cuotas, emisor bancario | {{calc:getnet_coef_3}}{{ref:getnet_coef}} | {{calc:cuota_getnet_3}} |
| Getnet, 6 cuotas, emisor bancario | {{calc:getnet_coef_6}}{{ref:getnet_coef}} | {{calc:cuota_getnet_6}} |
| Getnet, 12 cuotas, emisor bancario | {{calc:getnet_coef_12}}{{ref:getnet_coef}} | {{calc:cuota_getnet_12}} |

Getnet también publica una «tasa directa» de {{calc:getnet_tasa_12}} para 12 cuotas{{ref:getnet_coef}}. Ese número no es lo que perdés: lo que perdés se deriva del coeficiente, que es lo que Getnet te dice que multipliques.

**Cuotas MiPyME (Payway):** {{src:cuotas_mipyme}}. Con IVA, un monotributista paga {{calc:cuota_mipyme_3_con_iva}} en 3 cuotas y {{calc:cuota_mipyme_6_con_iva}} en 6. Para cubrir el cargo, el precio en cuotas tiene que ser el de contado × {{calc:cuota_mipyme_3_coef_iva}} (3 cuotas) o × {{calc:cuota_mipyme_6_coef_iva}} (6 cuotas) si sos monotributista, o × {{calc:cuota_mipyme_3_coef}} y × {{calc:cuota_mipyme_6_coef}} si sos responsable inscripto y recuperás el IVA. Se acredita a 10 días hábiles{{ref:payway_plazos}}.

**Programas oficiales:** {{src:cuota_simple}}.

## 7. Cuánto pagás por mes según tu comercio

### 7.1 Supuestos

{{table:perfiles}}

- **Arancel:** tasa × ventas. Para Payway en débito usamos {{calc:payway_debito_max}} (Mastercard, el más alto) salvo para monotributistas, que pagan 0%. Para Getnet usamos sus tasas «hasta» en plazo estándar.
- **IVA:** lo sumamos a aranceles y costos fijos solo para monotributistas.
- **Costo de esperar:** la fórmula de la sección 3, con débito a 1 día hábil y crédito a 8 días hábiles en Payway, Getnet y Banco Provincia.
- **Lo que no entra:** impuesto al cheque, Ingresos Brutos, cuotas, compra del lector de Mercado Pago o Ualá, y contracargos. Dependen de tu situación fiscal y de tu provincia (sección 5). El impuesto al cheque depende de en qué cuenta se acredite la plata (sección 5.2).
- **Banco Provincia vía Fiserv:** el banco no publica el costo de la terminal, así que su total no lo incluye. Abajo calculamos cuánto podrías pagar de terminal antes de que deje de convenir.

### 7.2 Kiosco

**Monotributista**

{{table:kiosco_mono}}

**Responsable inscripto**

{{table:kiosco_ri}}

### 7.3 Almacén

**Monotributista**

{{table:almacen_mono}}

**Responsable inscripto**

{{table:almacen_ri}}

### 7.4 Ferretería

**Monotributista**

{{table:ferreteria_mono}}

**Responsable inscripto**

{{table:ferreteria_ri}}

### 7.5 Cuándo conviene una terminal con abono

Con 60% débito y 40% crédito, Payway (con {{calc:payway_fijo}} de conectividad) sale más barato que Ualá a partir de **{{calc:equilibrio_payway_uala_mono}} por mes en ventas con tarjeta** si sos monotributista, y a partir de **{{calc:equilibrio_payway_uala_ri}}** si sos responsable inscripto. Getnet desde el mes 13 ({{calc:getnet_fijo}}) le gana a Ualá a partir de **{{calc:equilibrio_getnet13_uala_mono}}** para un monotributista.

> punto de equilibrio = costo fijo / (costo variable por peso vendido con Ualá − costo variable por peso vendido con la terminal)

El costo variable incluye arancel, IVA si corresponde y costo de esperar.

**Banco Provincia vía Fiserv.** Para que te convenga frente a Ualá siendo monotributista, la terminal no puede costar más de {{calc:terminal_bapro_kiosco}} + IVA por mes en el kiosco, {{calc:terminal_bapro_almacen}} + IVA en el almacén y {{calc:terminal_bapro_ferreteria}} + IVA en la ferretería.

## 8. Lo que no pudimos verificar

Estas afirmaciones circulan pero no encontramos una fuente primaria, así que no las usamos:

- Los coeficientes de cuotas de Fiserv y los precios de terminales Posnet y Clover que vende Banco Provincia.
- Las condiciones de Macro y BBVA, la lista de bancos de Modo y los programas de FECOBA.
- Un arancel de 0,6% para el QR de Ualá.
- Contracargos de 0,1% a 0,5% de las ventas y una alícuota de Ingresos Brutos minorista de 0,5% a 1%.
- Qué entidad recibe la «comisión por cuenta y orden de terceros» de los cobros con QR.
- Que Clave DNI sea el arancel más bajo del mercado.
- Qué condiciones de renovación ofrecen los bancos al terminar la bonificación de 12 meses.

## 9. Cómo se mantiene esta guía

- Los aranceles de Mercado Pago, Ualá, Getnet, Naranja X, Banco Galicia, Clover, Payway y Banco Provincia se actualizan cuando el monitor actualiza `data.json`. Las demás cifras viven en `docs/guia-costos/fuentes.json`, cada una con su fuente, vigencia y fecha de verificación.
- Regenerá la guía con `node scripts/build-guide.js`. La CI falla si la guía quedó desactualizada respecto de sus fuentes.
- `node scripts/build-guide.js --links` revisa que ningún enlace devuelva error.
- Revisá cada trimestre lo que más cambia: precios de terminales, coeficientes de cuotas, tasas de Mercado Pago, Payway y Getnet, fechas de promociones, la vigencia del mecanismo de la RG 5817/2026 (vence en diciembre de 2026), la situación de las billeteras ante el impuesto al cheque y las alícuotas de ARBA y SIRTAC.

**Cifras con más de {{dias_vencimiento}} días sin verificar:**

{{vencidas}}

## Fuentes

{{notas}}
