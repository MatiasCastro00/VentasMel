# PulsoGestión

Aplicación web para registrar ventas con Google Drive o un Excel local.

Identidad visual: clientes, altas y comisiones en orden. El kit completo de marca está en `branding/`.

Para publicar, elegir en GitHub Settings → Pages → Deploy from a branch, rama `main` y carpeta `/ (root)`.

Para el acceso directo con Google, agregar `https://matiascastro00.github.io` en los orígenes autorizados de JavaScript del cliente OAuth. El ID de cliente en `app.js` es público; no agregues secretos de cliente al repositorio.

La sesión y la última planilla guardadas por el navegador son específicas del dominio y habrá que conectar la cuenta nuevamente al usar la nueva dirección.

## Cotización Omint

La sección **Cotización** funciona sin iniciar sesión en Google. GitHub Actions revisa la [carpeta pública de Omint](https://drive.google.com/drive/folders/1Nnc4TGRqTQEujVj1Np35vVWpOfd3XZHC) con una frecuencia programada de cinco minutos. Toma el Excel más reciente según su última modificación y publica su vigencia, provincias, planes y precios en el sitio. La carpeta y el Excel deben seguir disponibles por enlace. La publicación puede demorarse según la disponibilidad de Actions y Pages. El navegador consulta el catálogo al entrar, al regresar, cada minuto mientras está visible y antes de generar un PDF o cargar una venta. Si cambió, muestra el nuevo total para revisarlo. Si la sincronización encuentra la carpeta vacía o no puede verificar el Excel, publica el aviso y suspende las cotizaciones hasta que se recupere.

Filtra los planes por provincia y tipo, suma los integrantes como cápitas, aplica el tramo de precio correspondiente y usa el precio de hijo 1 para el primer menor de 25 años. Los siguientes usan el precio de hijo 2 o más. Desde los 25 años se elige adulto o familiar. Los planes que empiezan en 11 cápitas avisan si faltan integrantes; los tramos que indican “Consultar con Producto” no muestran un importe.

La cotización carga inicialmente el 20 % de afiliación PyME durante un año; se puede quitar y restaurar. Cada descuento adicional lleva un motivo y puede ser un porcentaje del valor base o un monto fijo en pesos. El monto fijo se resta una sola vez de la cuota del grupo, antes de los impuestos. Podés agregar IVA (10,5 %), Ingresos Brutos (4 %) o ambos. Cada impuesto se calcula sobre el subtotal con descuentos y se redondea al peso. La suma de descuentos puede cubrir hasta el total de la cuota. **Generar PDF** descarga la cotización con el logo, integrantes, descuentos y total, usando el nombre del asociado y el plan como nombre del archivo. **Cargar como venta** pasa la prepaga, provincia y plan, cantidad de cápitas, valor del plan con los impuestos seleccionados y descuentos en pesos al formulario de ventas. Si todavía no existe la pestaña Omint, se crea antes de abrir el formulario.

En **Modificar prepagas**, el botón **Agregar página de Omint** crea su pestaña de ventas en la planilla abierta.
