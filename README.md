# Control Total — Taller Carrillo

App web propia para operar **Taller Carrillo** desde una **tablet central** en el taller: órdenes de trabajo, clientes y vehículos, modelos, cotizaciones, cotización de refacciones por proveedor, inventario, lista de precios, ingresos/egresos, cobros y rastreo de pagos, pagos pendientes, conciliación de depósitos, entradas y salidas de vehículos y de personal, estaciones de trabajo, cámaras de acceso y de estación, y el reporte de cierre del día.

- **Tecnología:** Node.js + Express + SQLite (`node:sqlite`, incluido en Node 22+). Única dependencia: `express`.
- **Multiusuario con login** (roles `admin` y `usuario`). El primer arranque pide crear el administrador; el admin crea los demás usuarios.
- **Dinero:** todos los totales se calculan en el servidor, en MXN con 2 decimales. Nada de NaN.
- **Interfaz:** español, tema gris oscuro con acento naranja (diseño aprobado), botones y tarjetas grandes pensados para tablet, responsive a celular.

## Instalación y arranque

```bash
cd taller-control
npm install          # instala express (única dependencia)
npm start            # o: node server.js
```

- **Puerto:** `3300` por defecto; se cambia con la variable `PORT` (`PORT=8080 node server.js`).
- **Datos:** la base `taller.db` y las fotos se guardan en `DATA_DIR` (por defecto, la carpeta `data/` junto al proyecto). Para pruebas se puede usar un directorio desechable: `DATA_DIR=/tmp/prueba PORT=3399 node server.js`.
- **Requisito opcional:** `tesseract` instalado en el servidor habilita el OCR de placas (lectura asistida). Sin él, la app funciona igual y la placa se escribe/confirma a mano.
- Abrir en la tablet: `http://<servidor>:3300/`.

## Configuración (desde la app, sin programar)

- **Nombre del negocio:** «Taller Carrillo» por defecto. Editable por el admin en *Usuarios y mecánicos → Negocio*. Sale en el encabezado, la pantalla de acceso, el **desglose de trabajo** y el **reporte de cierre**.
- **Horario de acceso:** ventana diurna **07:00–16:00** por defecto, editable por el admin en *Cierre del día → Horario de acceso*.
  - Dentro de la ventana, los movimientos se registran normal.
  - **Fuera de la ventana solo se entra/sale por EMERGENCIA ocasional:** el movimiento exige **motivo obligatorio** y registra quién lo autorizó/registró; queda marcado 🚨 **EMERGENCIA** en la bitácora y en su **propia sección del reporte de cierre**. No bloquea: marca.
  - El reporte de cierre se ofrece/genera a las **16:00**, al terminar la ventana.

## Módulos

1. **Usuarios y login** — admin crea usuarios; cambio de contraseña propio.
2. **Tablero** — carros en el taller ahora, entraron/salieron hoy, estancia promedio, órdenes por estado, ingresos/egresos del mes, total por cobrar (con vencidos/por vencer), refacciones bajo mínimo y **ocupación por estación** (con la foto de la cámara de la estación cuando existe).
3. **Clientes y vehículos** — clientes (nombre, teléfono, correo); vehículos por cliente (marca, modelo, año, placas, VIN, color, kilometraje) con **historial**: órdenes con renglones hechos/no hechos, bitácora de entradas/salidas con explicaciones de retiro y fotos de satisfacción; estado de cuenta por cliente.
4. **Modelos de vehículos** — catálogo marca/modelo que sugiere valores al registrar vehículos.
5. **Órdenes de trabajo** — folio automático `OT-####`, cliente+vehículo, mecánico asignado, estación asignada, falla reportada, diagnóstico, fotos de recepción, renglones (mano de obra y refacciones, libres, desde inventario o **desde la lista de precios**) con cantidad, precio y **categoría/tipo de trabajo**; flujo: recepción → diagnóstico → cotización → autorización → reparación → listo → entregado (+ cancelada). Al entregar con saldo genera **cuenta por cobrar**. La recepción de la orden abre la entrada en bitácora y la entrega la cierra, sin duplicar capturas.
   - **Hecho / no hecho:** cada renglón se marca **HECHO** o **NO HECHO** (quién lo marcó y nota, p. ej. «el cliente no autorizó»). La orden **no puede pasar a listo/entregado** con renglones sin marcar. Vista de avance hechos/total.
   - **Desglose de trabajo:** vista/impresión para el cliente (también desde la cotización): mano de obra por trabajo y refacciones por pieza (cantidad, precio unitario, importe), subtotal de mano de obra, subtotal de refacciones y total general, a nombre de Taller Carrillo. En la orden refleja lo **HECHO** (marca lo no hecho y muestra el «total por trabajo hecho»).
6. **Cotizaciones** — renglones con precios de la lista, estados borrador/enviada/aprobada/rechazada/convertida; aprobada → **convertir en orden** (descuenta inventario, abre entrada).
7. **Cotización de refacciones** — por refacción, opciones de proveedor (precio, disponibilidad, tiempo de entrega), elegir una; la elegida se agrega como renglón a cotización u orden y/o se **compra al inventario**.
8. **Inventario** — nombre, SKU/código, costo, precio, existencia, mínimo con alerta visual, proveedor; movimientos de entrada/salida; la salida puede ligarse a una orden y descuenta existencia al agregarse el renglón. **Carga inicial por CSV** (ver formato abajo).
9. **Lista de precios** — catálogo de servicios/mano de obra (con costo/precio y **categoría**) y refacciones con precio; alta manual y **importación CSV**; cotizaciones y órdenes toman precios de aquí.
10. **Ingresos y egresos** — movimientos (tipo, concepto, categoría, monto, método efectivo/tarjeta/transferencia, ligado opcional a orden/cliente), corte del día y del mes.
11. **Cobros y rastreo de pagos** — cuentas por cobrar (de órdenes entregadas): total, anticipos, abonos con fecha/método, saldo, fecha compromiso; estado de cuenta por cliente.
12. **Pagos pendientes** — vista prominente encima de Cobros: todo lo por cobrarse con semáforo (🟢 al corriente / 🟡 por vencer / 🔴 vencido), días de atraso y total pendiente (también en el tablero).
13. **Conciliación de depósitos** — depósitos/transferencias recibidas (fecha, banco, monto, referencia); casar depósito ↔ abono/cobro («conciliado»), listas de depósitos sin casar y cobros sin depósito, y **diferencias visibles** cuando los montos no coinciden.
14. **Entradas y salidas** — bitácora de vehículos: al entrar, fecha/hora automática, orden ligada, km de entrada, nivel de gasolina, fotos, quién recibe; al salir, km de salida, quién entrega y conformidad. Tiempos de estancia calculados. Incluye el **registro de entrada/salida del personal** (mecánicos, por día).
    - **Retiro con explicación — SIEMPRE:** toda salida/retiro exige **explicación obligatoria** (motivo del retiro) y **quién lo autorizó**, sin excepciones: también si el vehículo solo entró a **revisión/diagnóstico** y se va sin reparación, y también en la entrega normal. Sin explicación la salida **no se cierra**. La explicación queda en la bitácora, en el historial del vehículo y en el reporte de cierre del día.
    - **Liberación con imagen de satisfacción:** para cerrar la salida se captura la **foto del cliente recibiendo su carro** (con la tablet o la cámara de acceso) + indicador satisfecho/normal/inconforme con nota opcional. Queda en la ficha de salida y en el historial del vehículo. Un **admin puede omitirla con motivo registrado** (p. ej. el cliente no quiso foto).
15. **Estaciones de trabajo** — catálogo editable de bahías/rampas (nombre o número). Cada orden dentro del taller tiene **estación y mecánico** asignados; cambiar la estación registra el movimiento (historial en la orden). El tablero muestra qué carro y qué orden están en cada estación y cuáles están libres; al entregar o cancelar la orden la estación se libera. El cierre dice **en qué estación pernocta** cada vehículo.
16. **Mecánicos y especialidades** — catálogo de mecánicos (pueden o no tener login) con **especialidad** de una lista editable (semilla de Taller Carrillo: **Suspensión** y **Mecánica general**). Los precios y renglones llevan categoría/tipo de trabajo; al asignar mecánico a una orden, la app pone **primero (⭐) a los de la especialidad del tipo de trabajo predominante** de la orden (la categoría con mayor importe). El reporte por mecánico se puede **filtrar por especialidad**.
17. **Cámaras** — ver «Arquitectura de cámaras» abajo.
18. **Cierre del día** — reporte diario (desde Entradas y salidas y desde el tablero): vehículos que **entraron**, que **salieron**, que **pernoctan** (con días de estancia, estado de su orden y estación), **emergencias fuera de horario** en su propia sección, **retiros con su explicación**, personal que sigue dentro, y dinero del día. Se ve en pantalla, se **imprime/comparte** y queda **guardado por fecha** para consultarlo después. Incluye la foto de la cámara de acceso de cada movimiento cuando existe.
19. **Reportes** — resumen del mes (ingresos, egresos, diferencia), por mecánico (órdenes entregadas y mano de obra generada, con filtro por especialidad), por cliente; **exportación CSV** de ingresos/egresos del mes.

## Importación masiva por CSV

Pantallas de importación con **vista previa** (primeras filas) y **conteo final**: nuevos, actualizados y errores por línea. **Nunca se duplican códigos:** si el código/SKU ya existe, el registro se **actualiza**.

- Separador: coma `,` o punto y coma `;`. La primera fila es el encabezado (minúsculas, con o sin acentos). Montos aceptan `$` y comas de miles. Se puede subir el archivo o pegar el texto.

### Lista de precios — columnas

```
tipo,descripcion,codigo,costo,precio,categoria
```

- `tipo`: `mano_obra` (o `servicio`) o `refaccion`.
- `codigo`: llave única (recomendado; sin código siempre se inserta como nuevo).
- `categoria`: tipo de trabajo / especialidad (opcional), p. ej. `Suspensión`.
- `costo`: opcional (0 si no aplica).

Ejemplo:

```csv
tipo,descripcion,codigo,costo,precio,categoria
mano_obra,Cambio de amortiguadores,SUSP-001,0,1800,Suspensión
mano_obra,Afinación mayor,MEC-001,0,1200,Mecánica general
refaccion,Amortiguador delantero,AMORT-01,700,1100,Suspensión
```

### Inventario (carga inicial) — columnas

```
nombre,codigo,costo,precio,existencia,minimo,proveedor
```

- `codigo` es el **SKU**: si ya existe, actualiza nombre/costo/precio/mínimo/proveedor y la `existencia` del CSV **reemplaza** a la actual (es la carga inicial); el ajuste queda registrado como movimiento de inventario «Ajuste por importación CSV» (en altas nuevas, «Carga inicial por importación CSV»).

Ejemplo:

```csv
nombre,codigo,costo,precio,existencia,minimo,proveedor
Filtro de aceite,FA-001,80,150,20,5,Refaccionaria El Centro
Balata delantera,BAL-001,300,550,10,2,Refaccionaria El Centro
```

> Si la lista de precios o el inventario de Taller Carrillo llegan en otro formato (Excel, foto, PDF), se convierten a estos CSV y se cargan igual.

## Arquitectura de cámaras (importante)

La app corre en el **servidor (nube)** pero el DVR y las cámaras están en la **red local del taller**: el servidor **no puede alcanzar el DVR**. Por eso:

- La foto de la cámara se obtiene **desde la tablet** (mismo WiFi que el DVR) o, como respaldo siempre disponible, con la **cámara de la propia tablet**; la imagen se **sube al servidor**, ahí se hace el OCR de placa y se guarda la evidencia.
- La URL de snapshot de cada cámara se guarda como **referencia/configuración**; la rejilla de cámaras carga las fotos **desde el navegador de la tablet** cuando está en la red local, se actualiza cada 5 segundos, toque para ampliar; si una URL falla, la tarjeta muestra «sin señal» sin romper la rejilla.
- **Cámaras:** hay cámaras de **acceso** (puerta: alimentan las evidencias de entrada/salida y la lectura de placa) y cámaras **por estación** (cada cámara puede ligarse a una estación; la tarjeta de la estación en el tablero y la ficha de la orden muestran su foto actual; si la estación no tiene cámara, simplemente no se muestra imagen). El servidor también ofrece un endpoint de foto por si algún día la app se despliega dentro de la red local.
- Las cámaras del taller son **STEREN** (pendiente: modelo del DVR o foto de su etiqueta para confirmar URLs de snapshot; la mayoría de DVR/NVR con snapshot HTTP funciona con la rejilla).
- **Lectura de placa ASISTIDA:** la app propone la placa con OCR (Tesseract, normalizada a mayúsculas sin espacios ni guiones) y **la persona la confirma o corrige en la tablet; nunca se guarda sin confirmación**. Con la placa confirmada: si el vehículo existe, la entrada/salida se liga a su ficha e historial; si no existe, se crea un registro rápido (placa + foto) bajo el cliente «Por asignar (registro rápido)», pendiente de completar datos. La precisión depende de la cámara, la luz y la distancia.
- **Fase 2 (no incluido):** video en vivo HLS/WebRTC y **LPR 100% automático desatendido** requieren conocer marca/modelo del DVR o una **cámara LPR dedicada**. No se promete video RTSP directo en el navegador (no es viable sin conversión).

## Estructura

```
taller-control/
├── server.js          # API completa + esquema SQLite (un solo archivo)
├── package.json       # única dependencia: express
├── public/
│   ├── index.html     # pantallas de acceso y app
│   ├── app.js         # interfaz (tablet)
│   └── style.css      # tema gris oscuro + naranja
├── tests/
│   └── e2e.mjs        # prueba de punta a punta contra la API
└── data/              # (en tiempo de ejecución) taller.db y fotos/
```

## Cómo se probó

Prueba automática de punta a punta (`tests/e2e.mjs`) contra la API, con `DATA_DIR` desechable y puerto libre, con totales calculados a mano. Última corrida: **74 verificaciones, 0 fallas**. Cubre, entre otros:

- Arranque sin usuarios → setup del admin → login; nombre del negocio «Taller Carrillo» por defecto; horario editable.
- Importación CSV de precios (3 insertados, 1 error por precio faltante; al reimportar el mismo código: 1 actualizado, 0 duplicados; precio actualizado $1,800 → $1,900) y de inventario (2 insertados; reimportar SKU actualiza existencia 20 → 25 y precio $150 → $160).
- Cotización de refacción con 2 proveedores, se elige el de $700 y al comprarla entra a inventario (existencia 1, costo $700).
- Cotización con renglón desde la lista de precios ($1,900, categoría Suspensión) + 2 filtros de inventario (2 × $160): **total $2,220**. Al convertir a orden: inventario 25 → 23; tipo predominante «Suspensión» y mecánico sugerido primero el de Suspensión.
- Estaciones: asignar Bahía 1; la misma estación rechaza una segunda orden (400); tablero la muestra ocupada con el folio; al entregar la orden se libera.
- Hecho/no hecho: pasar a «listo» con un renglón sin marcar = **400**; marcando el extra como NO HECHO («el cliente no autorizó») pasa. **Total de la orden: $1,900 + $320 + $400 = $2,620.**
- Desglose: subtotal mano de obra **$2,300**, subtotal refacciones **$320**, total **$2,620**, total por trabajo hecho **$2,220** (excluye el renglón no hecho).
- Liberación: entregar sin foto de satisfacción = 400; con foto pero sin explicación de retiro = 400; con ambos = OK. Cuenta por cobrar: total $2,620, pagado $500 (anticipo), **saldo $2,120**, semáforo 🔴 vencido (compromiso de ayer).
- Abono de $600 → saldo **$1,520**; depósito de $600 casado con ese abono → diferencia **$0**; pagos pendientes: total $1,520 con 1 vencido.
- Egreso del día $200. Tablero/reporte del mes: ingresos **$1,100** (500 + 600), egresos **$200**, diferencia **$900**, total por cobrar **$1,520**. Export CSV responde 200. Reporte de mecánicos filtrado por especialidad devuelve solo a los de esa especialidad.
- Retiro de un vehículo que **solo entró a revisión**: salida sin explicación = 400; con explicación y omisión de foto por admin con motivo = OK; la explicación aparece en el historial del vehículo.
- Personal: entrada y salida de un mecánico.
- Cámaras: cámara de acceso y cámara ligada a Bahía 2; el tablero y la orden muestran la cámara de su estación.
- Emergencia: con el horario ya en **07:00–16:00** y la prueba corriendo de madrugada, entrada fuera de horario sin motivo = 400; con motivo = entrada marcada **EMERGENCIA**. Cierre del día generado y guardado: entraron ≥3, salieron ≥2, la orden de Bahía 2 **pernocta en Bahía 2**, retiros todos con explicación, sección de emergencias con la entrada, dinero del día $1,100 / $200, y el cierre queda en el historial por fecha.

Para repetirla:

```bash
DATA_DIR=/tmp/taller-test PORT=3399 node server.js &   # en otra terminal
node tests/e2e.mjs                                      # usa el puerto 3399
```
