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

La cotización carga inicialmente el 20 % de afiliación PyME durante un año; se puede quitar y restaurar. Cada descuento adicional lleva un motivo y puede ser un porcentaje del valor base o un monto fijo en pesos. El monto fijo se resta una sola vez de la cuota del grupo, antes de los impuestos. Podés agregar IVA (10,5 %), Ingresos Brutos (4 %) o ambos. Cada impuesto se calcula sobre el subtotal con descuentos y se redondea al peso. La suma de descuentos puede cubrir hasta el total de la cuota. **Generar PDF** descarga la cotización con el logo, integrantes, descuentos y total, usando el nombre del asociado y el plan como nombre del archivo. **Cargar como venta** pasa la prepaga, provincia y plan, cantidad de cápitas, valor del plan con los impuestos seleccionados y descuentos en pesos al formulario de ventas. Si todavía no existe la pestaña Omint, se crea antes de abrir el formulario.

En **Aportes**, elegí **Sueldo bruto** para descontar el 7,65 % del sueldo o **Aporte de obra social** para dividir el importe ingresado por 0,03 y aplicar el 7,65 % al resultado. La deducción se redondea a centavos y se aplica una sola vez después de los impuestos, hasta cubrir la cuota. El PDF muestra el aporte aplicado y el total a pagar. El sueldo queda fuera del PDF. Los aportes no modifican las bonificaciones ni la base de comisión al cargar la venta.

En **Modificar prepagas**, el botón **Agregar página de Omint** crea su pestaña de ventas en la planilla abierta.

Al elegir un tipo de aporte, el IVA se desmarca y queda deshabilitado. Al volver a **Sin aportes**, se puede seleccionar nuevamente.

Al importar una cotización PDF sin texto, el navegador intenta reconocer el texto de las páginas escaneadas. La primera lectura descarga los componentes de reconocimiento desde el sitio y puede tardar; el documento se procesa en el dispositivo. Revisá siempre los datos reconocidos antes de guardar, especialmente importes y nombre.
