# PulsoGestión

Aplicación web para registrar ventas con Google Drive o un Excel local.

Identidad visual: clientes, altas y comisiones en orden. El kit completo de marca está en `branding/`.

Para publicar, elegir en GitHub Settings → Pages → Deploy from a branch, rama `main` y carpeta `/ (root)`.

Para el acceso directo con Google, agregar `https://matiascastro00.github.io` en los orígenes autorizados de JavaScript del cliente OAuth. El ID de cliente en `app.js` es público; no agregues secretos de cliente al repositorio.

La sesión y la última planilla guardadas por el navegador son específicas del dominio y habrá que conectar la cuenta nuevamente al usar la nueva dirección.

## Compartir rápido

La herramienta se abre desde la pantalla inicial, el menú de herramientas o **Más** en el celular. Elegí Sancor, Omint, Avalian, Premedic o DoctoRed. GitHub sirve los índices y los adjuntos públicos sin pedir una cuenta de Google. **Ver** abre los PDF y las imágenes en la página. **Actualizar documentos** vuelve a consultar el índice publicado.

GitHub Actions recorre las carpetas públicas cada seis horas y cuando se ejecuta manualmente. Publica primero los adjuntos en la rama `materiales-publicos` y después los índices en `materiales/` de `main`. Los adjuntos idénticos comparten una copia. Una sincronización interrumpida conserva los últimos índices publicados. Para regenerarlos localmente, ejecutá `node scripts/sync-materiales.cjs <checkout-de-materiales-publicos>`.

Elegí el plan y la zona o localidad. Los documentos conservan su nombre de Drive para distinguir variantes dentro de una misma línea de plan. Las coberturas regionales aparecen también al elegir una localidad de esa región. Podés incluir expresamente los documentos cuyo nombre y carpeta no identifican un plan o una zona. Al cambiar los filtros se limpia la selección.

Marcá los archivos y tocá **Compartir archivos** cuando estén listos. En un dispositivo compatible, elegí WhatsApp, el contacto y confirmá el envío. **Descargar selección** guarda un archivo individual o reúne varios en un ZIP. El contenido de los adjuntos se prepara en el navegador.

## Buscador de cobertura

Abrí **Buscador de cobertura** desde el inicio o desde **Más** en el celular. Escribí el nombre de un hospital, una clínica o un profesional. Para comparar varios, separá los nombres con comas. Dentro de cada prepaga, los planes en verde reúnen todos los nombres y los amarillos reúnen algunos. Desplegá un plan para ver el fragmento de la cartilla y abrir la página del PDF. Las cartillas cuyo plan queda sin identificar se muestran por separado.

La sincronización de materiales actualiza también los índices de búsqueda en `materiales/buscador/`. Extrae texto de PDF y hojas de cálculo, y usa OCR en español para imágenes y páginas escaneadas. Las consultas se procesan en el navegador.

## Cotización Omint

La sección **Cotización** funciona sin iniciar sesión en Google. GitHub Actions revisa la [carpeta pública de Omint](https://drive.google.com/drive/folders/1Nnc4TGRqTQEujVj1Np35vVWpOfd3XZHC) con una frecuencia programada de cinco minutos. Toma el Excel más reciente según su última modificación y publica su vigencia, provincias, planes y precios en el sitio. La carpeta y el Excel deben seguir disponibles por enlace. La publicación puede demorarse según la disponibilidad de Actions y Pages. El navegador consulta el catálogo al entrar, al regresar, cada minuto mientras está visible y antes de generar un PDF o cargar una venta. Si cambió, muestra el nuevo total para revisarlo. Si la sincronización encuentra la carpeta vacía o no puede verificar el Excel, publica el aviso y suspende las cotizaciones de la lista automática hasta que se recupere.

El selector **Mes de precios** usa por defecto la lista actual y permite elegir expresamente cualquier mes conservado en `omint-history/`. Cada sincronización exitosa guarda la lista por su vigencia (año y mes), y una revisión nueva del mismo mes actualiza únicamente ese mes. Las listas guardadas siguen disponibles si Drive falla; no se usan automáticamente para sustituir precios actuales. El PDF identifica la vigencia de la lista utilizada.

Filtra los planes por provincia y tipo, suma los integrantes como cápitas, aplica el tramo de precio correspondiente y usa el precio de hijo 1 para el primer menor de 25 años. Los siguientes usan el precio de hijo 2 o más. Desde los 25 años se elige adulto o familiar. Los planes que empiezan en 11 cápitas avisan si faltan integrantes; los tramos que indican “Consultar con Producto” no muestran un importe.

La cotización muestra el 20 % de afiliación PyME durante un año como sugerencia gris. Se aplica únicamente al pulsar +, y se puede quitar y volver a agregar. Cada descuento adicional lleva un motivo y puede ser un porcentaje del valor base o un monto fijo en pesos. El monto fijo se resta una sola vez de la cuota del grupo, antes de los impuestos. Podés agregar IVA (10,5 %), Ingresos Brutos (4 %) o ambos. Cada impuesto se calcula sobre el subtotal con descuentos y se redondea al peso. La suma de descuentos puede cubrir hasta el total de la cuota. **Generar PDF** descarga la cotización con el logo, integrantes, descuentos y total, usando el nombre del asociado y el plan como nombre del archivo. **Cargar como venta** pasa la prepaga, provincia y plan, cantidad de cápitas, valor del plan con los impuestos seleccionados y descuentos en pesos al formulario de ventas. Si todavía no existe la pestaña Omint, se crea antes de abrir el formulario.

En **Aportes**, elegí **Sueldo bruto** para descontar el 7,65 % del sueldo o **Aporte de obra social** para dividir el importe ingresado por 0,03 y aplicar el 7,65 % al resultado. La deducción se redondea a centavos y se aplica una sola vez después de los impuestos, hasta cubrir la cuota. El PDF muestra el aporte aplicado y el total a pagar. El sueldo queda fuera del PDF. Los aportes no modifican las bonificaciones ni la base de comisión al cargar la venta.

En **Modificar prepagas**, el botón **Agregar página de Omint** crea su pestaña de ventas en la planilla abierta.

Al elegir un tipo de aporte, el IVA se desmarca y queda deshabilitado. Al volver a **Sin aportes**, se puede seleccionar nuevamente.

Al importar una cotización PDF sin texto, el navegador intenta reconocer el texto de las páginas escaneadas. La primera lectura descarga los componentes de reconocimiento desde el sitio y puede tardar; el documento se procesa en el dispositivo. Revisá siempre los datos reconocidos antes de guardar, especialmente importes y nombre.

## Cotización Premedic y DoctoRed

En la misma herramienta, seleccioná la prepaga y la modalidad **Directo** o **Desregulado**. Premedic distingue AMBA e Interior; el listado DoctoRed no distingue zonas. La tarifa familiar se elige por la edad del integrante mayor, no sumando precios individuales. Premedic utiliza las filas de matrimonio y adicionales; un solo adulto con hijos se calcula como individual más adicionales, y el bebé menor de un año usa su adicional específico. DoctoRed utiliza los grupos individuales o matrimonios con hasta dos hijos y el adicional publicado para hijos siguientes. No se cotizan grupos que la nómina no contempla.

Los valores directos ya incluyen IVA. Los desregulados usan los valores sin IVA y permiten descontar aportes; no se aplica el descuento PyME de Omint. Los descuentos promocionales de DoctoRed ya están incluidos y la lista Premedic desregulada no permite bonificaciones adicionales. Los tramos de edad sin precio publicado requieren cotización especial.

Se conservan las listas verificadas de diciembre de 2026 y enero de 2027 en `family-rates/`. En DoctoRed están habilitados los planes 1000, 2000 y 3000: sus precios de ambas modalidades se cotejaron con la relación de IVA. El 500 Plus está disponible en Directo en diciembre (18–55) y enero (18–60), y Monotributo en enero (18–79). No aparece en la lista de Desregulados; para Monotributo no se utiliza la fórmula salarial de aportes. En Premedic están los planes C-100 (AMBA), 200, 300, 400 y 500; Plan Simple queda fuera hasta confirmar su modalidad. Para el tramo de DoctoRed que presenta el límite de 25 años en ambas columnas, se usa el primer tramo a los 25.

El workflow `family-rates.yml` intenta actualizar diariamente los catálogos desde las carpetas mensuales públicas de Drive (Premedic y DoctoRed). Requiere acceso público a los PDF y `pdftotext` de Poppler. Sólo publica precios si pasan las comprobaciones de vigencia, modalidad y estructura; ante fallas conserva las últimas listas verificadas y agrega una advertencia. Ejecutar manualmente desde Actions o en un entorno con acceso a Drive mediante `node scripts/sync-family.cjs`. Validar el primer ciclo de la automatización en GitHub Actions: la extracción textual original de Drive se comprobó, pero la descarga pública y extracción de PDF por Poppler no se probaron localmente.

Pruebas: `node test-family-pricing.cjs`, `node test-omint-selectors.cjs` y `node test-quote.mjs`.

## Sugerencias comerciales

Las sugerencias se mantienen en `quote-promotions.js`, con enlaces a los documentos de Drive. No se aplican sin selección del asesor. DoctoRed ya incluye sus descuentos por edad en las tarifas; se informa el beneficio del primer y segundo semestre sin restarlo de nuevo. La última grilla promocional de Premedic encontrada (agosto–octubre 2026) venció el 31/10/2026; las promos quedan como referencia no aplicable. La nómina desregulada de enero indica suspensión de bonificaciones. Las afinidades de Premedic requieren verificar el CUIT, el sueldo y las cápitas; no son una quita porcentual automática. Las grillas Sancor (noviembre) y Avalian (julio) se muestran como referencia en el formulario de venta, sin alterar los descuentos que se importan del PDF. Revisar vigencias con los enlaces antes de ofrecer una bonificación nueva.
