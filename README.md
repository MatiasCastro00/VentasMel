# PulsoGestión

Aplicación web para registrar ventas con Google Drive o un Excel local.

Identidad visual: clientes, altas y comisiones en orden. El kit completo de marca está en `branding/`.

Para publicar, elegir en GitHub Settings → Pages → Deploy from a branch, rama `main` y carpeta `/ (root)`.

Para el acceso directo con Google, agregar `https://matiascastro00.github.io` en los orígenes autorizados de JavaScript del cliente OAuth. El ID de cliente en `app.js` es público; no agregues secretos de cliente al repositorio.

La sesión y la última planilla guardadas por el navegador son específicas del dominio y habrá que conectar la cuenta nuevamente al usar la nueva dirección.

## Cotización Omint

La sección **Cotización** consulta la [carpeta de precios de Omint Empresas](https://drive.google.com/drive/folders/1Nnc4TGRqTQEujVj1Np35vVWpOfd3XZHC) al abrirse, al regresar a la pestaña, cada minuto mientras esté visible y antes de generar un PDF o pasar una cotización a ventas. Usa el Excel (.xls o .xlsx) modificado más recientemente. Lee la vigencia, las provincias, los planes y sus importes del propio libro. El archivo debe permitir la descarga por enlace. Si la sesión no puede listar la carpeta, el botón de Google solicita permiso para leer metadatos de Drive. Esto también permite consultar precios al trabajar con una planilla de ventas local. Si cambia la lista antes de confirmar una operación, se muestra el nuevo total para revisarlo. Si falla la consulta, se deshabilitan las cotizaciones hasta que se pueda verificar la lista. Filtra los planes por provincia y tipo, suma los integrantes como cápitas, aplica el tramo de precio correspondiente y usa el precio de hijo 1 para el primer menor de 25 años. Los siguientes usan el precio de hijo 2 o más. Desde los 25 años se elige adulto o familiar. Los planes que empiezan en 11 cápitas avisan si faltan integrantes; los tramos que indican “Consultar con Producto” no muestran un importe.

La cotización carga inicialmente el 20 % de afiliación PyME durante un año; se puede quitar y restaurar. Se pueden agregar descuentos adicionales con motivo y porcentaje; todos se calculan sobre el valor base y su suma no puede superar el 100 %. **Generar PDF** descarga la cotización con el logo, integrantes, descuentos y total, usando el nombre del asociado y el plan como nombre del archivo. **Cargar como venta** pasa la prepaga, provincia y plan, cantidad de cápitas, valor base y descuentos en pesos al formulario de ventas. Si todavía no existe la pestaña Omint, se crea antes de abrir el formulario.

En **Modificar prepagas**, el botón **Agregar página de Omint** crea su pestaña de ventas en la planilla abierta.
