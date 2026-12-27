# 501 — catálogo web

Catálogo mobile-first de moda urbana, con experiencias separadas para compra al detal y al por mayor.

## Ejecutar

```bash
npm install
npm run dev
```

Para generar la versión de producción:

```bash
npm run build
npm run preview
```

Para probar el administrador y el almacenamiento:

```bash
npm test
```

## Personalización

- Número de WhatsApp: `src/config.ts`
- Productos, tallas, colores y marcas: `src/data.ts`
- Identidad visual y responsive: `src/styles.css`
- Textos y estructura de la página: `src/App.tsx`
- Imágenes optimizadas: `src/assets/`

El número de WhatsApp configurado es `573218001878`. Los productos y marcas incluidos funcionan como inventario de muestra y también deben confirmarse con la información real del almacén.

## Funciones incluidas

- páginas independientes: `/`, `/catalogo`, `/mayoristas` y `/contacto`;
- selector de consulta al detal o mayorista;
- catálogo con búsqueda y filtros por categoría, marca, género, talla y color;
- favoritos y vista rápida;
- pedido con cantidades y enlaces a cada producto;
- consultas por WhatsApp con nombre, referencia y enlace directo al producto;
- navegación inferior y paneles táctiles en móvil;
- diseño adaptable probado desde 320 px hasta escritorio.

## Carga masiva de productos

Para guardar los productos en PostgreSQL de Supabase y las fotos en Cloudflare R2, sigue la [guía de conexión](docs/SUPABASE.md). El panel `/admin` funciona con Netlify Blobs hasta configurar los servicios.

1. Abre `/admin` en el sitio y selecciona varias fotos JPG, PNG o WebP (hasta 15 MB cada una).
2. Las fotos con el mismo nombre (`chaqueta azul 1`, `chaqueta azul 2`) quedan en la misma prenda; las demás se separan. Puedes unir productos, mover fotos y elegir la portada.
3. Completa nombre y referencia única (el botón **Sugerir** propone la siguiente) y los demás datos. Pulsa **Publicar** para mostrar los productos listos; los incompletos se quedan en el lote. Las tallas vacías aparecen "por confirmar" en la tienda.
4. Si quieres un respaldo, pulsa **Guardar copia**. Ese archivo también se puede importar en este proyecto con `npm run import:catalog -- ruta/al/archivo-descargado.json` y volver a desplegar el sitio.

El catálogo migrado muestra las referencias depuradas y sus fotos con fondo blanco. El panel permite subir nuevas fotos con otros fondos: reduce automáticamente las imágenes a un máximo de 1200 píxeles y las convierte a WebP. Si publicas una referencia que ya existe, el panel pide confirmar antes de reemplazar ese producto.

En **Productos** dentro de `/admin` puedes buscar y editar cualquier referencia visible en la tienda, tanto las cargadas desde el panel como las incluidas en `public/catalog-products.json`. Puedes cambiar sus datos, agregar o reordenar fotos y retirarlas. Los cambios hechos en el panel prevalecen sobre el catálogo incluido en el proyecto; una referencia retirada no reaparece al recargar. Sin configurar los servicios, productos y fotos subidas se guardan en Netlify Blobs. Con Supabase y R2 activados, el catálogo se guarda en PostgreSQL y las fotos nuevas en R2. Al guardar o eliminar, las fotos subidas al panel que ya no usa ningún producto se borran de su almacenamiento.

El panel `/admin` está en `src/admin/`. Tiene un resumen con los datos por completar, los productos, la carga masiva y las promociones. La portada muestra un banner y hasta tres destacados; las demás campañas activas quedan en espera. Al cambiar la referencia de una prenda, sus promociones la siguen; al eliminarla, quedan pausadas. En **Promociones** puedes crear banners para la portada o destacar productos visibles, activar y pausar cada campaña, y editar su texto. La foto se toma del producto seleccionado, por lo que no se almacena una copia adicional. Las cifras del resumen no representan visitas ni ventas por WhatsApp.

### Ventas

En **Ventas** se registra lo que se vende en la tienda o por WhatsApp:

- Se elige quién vende y se tocan las categorías (camisetas, jeans, chaquetas…), una prenda del catálogo u **Otra**. **Total** cobra una cuenta completa sin detallar prendas.
- El precio se escribe al vender; el panel propone el sugerido de la categoría o el último cobrado. Esos precios son privados y nunca aparecen en la tienda.
- **Ajustes** agrega descuento y envío. El cliente puede ser genérico o personalizado, y el cobro admite efectivo (con cambio), transferencia o tarjeta.
- **Vendedores** y **Productos → Categorías de caja** administran a quienes venden y los nombres, precios y fotos de la caja.
- **Historial** muestra lo vendido, el dinero recibido y lo que deben, por día, semana o mes, y descarga un archivo para Excel. Desde cada venta se cobra el saldo, se imprime el recibo (80 mm), se envía por WhatsApp o se anula.
- **Clientes** reúne las compras de cada persona a la que se le guardaron datos: contacto, total, saldo y cada venta con su fecha. **Descargar Excel** genera un `.xlsx` con tres hojas (Clientes, Ventas y Prendas); también se puede descargar el de una sola persona. En celular está dentro de **Más**.
- Anular no borra la venta: registra la devolución del dinero con la fecha del día. Para un cambio de prenda, anula la venta y registra la nueva.

Las ventas se guardan en Netlify Blobs (almacén `catalog-501-sales`, un documento por mes) y solo se consultan con la clave del panel. Las registradas en `localhost` quedan en ese computador, separadas de las del sitio publicado. El módulo no controla inventario y el recibo no reemplaza la factura electrónica.

### Configuración de Netlify

El sitio publicado es `almacen501.netlify.app`. En el proyecto `almacen501` de Netlify, crea la variable de entorno `CATALOG_ADMIN_PASSWORD` con una clave larga y privada (mínimo 16 caracteres recomendado), disponible para **Functions**, y haz un nuevo despliegue. No guardes la clave en el repositorio ni como variable `VITE_`: `/admin` la envía por HTTPS a la función y la mantiene solo en memoria durante la sesión. Las nuevas publicaciones aparecen sin hacer otro despliegue. Las funciones están en `netlify/functions/`. Para activar Supabase y R2, añade también las variables de la [guía de conexión](docs/SUPABASE.md).

Para probar el administrador sin clave en tu computador, ejecuta `npm run dev` y abre `http://localhost:5173/admin`. Ese comando inicia la tienda y las funciones de Netlify (Vite usa el puerto interno 5184); Netlify Blobs usa un almacén local de prueba. Si ya tienes abierto el servidor anterior, detenlo con Ctrl+C antes de volver a ejecutar el comando. En la URL pública, `/admin` siempre pide la clave guardada en `CATALOG_ADMIN_PASSWORD`; si esa variable no existe, queda bloqueado.

## Revisión de una carpeta de fotos

Para preparar una carpeta local sin modificar las fotos originales:

```powershell
python -m pip install Pillow
python scripts/prepare-products.py 'D:\W\501\PRODUCTOS'
```

El proceso crea `_revision_501/` dentro de la carpeta con un inventario, hojas de contacto, fichas preliminares y `revisar.html`. Abre esta última página en el navegador para corregir textos, marcas y agrupaciones; luego descarga `fichas-revisadas-501.json`. Ese JSON es un borrador de revisión, no un archivo de importación del administrador. Las referencias `REV-` son provisionales. Confirma tallas, marcas, referencias y fotos antes de publicar.

### Visión de productos por lote

El comando `scripts/product-vision.py` analiza fotos locales, conserva los originales y genera `_vision_501/comparar.html` para revisar originales, mejoras y recortes. Usa U²-Net para segmentación, MobileNet para representación visual, un promedio ponderado de similitud para sugerir grupos y OCR opcional para marcas. Las sugerencias nunca se publican automáticamente.

```powershell
python -m venv 'D:\W\501\.venv-product-vision' --system-site-packages
& 'D:\W\501\.venv-product-vision\Scripts\python.exe' -m pip install -r scripts/requirements-product-vision.txt
& 'D:\W\501\.venv-product-vision\Scripts\python.exe' scripts/product-vision.py 'D:\W\501\PRODUCTOS' --limit 12 --ocr
```

Quita `--limit 12` para procesar toda la carpeta. El primer uso descarga modelos y puede tardar varios minutos. Las imágenes procesadas quedan en `_vision_501/mejoradas`, `sin_fondo` y `fondo_blanco`; `vision-report.json` conserva las evidencias y puntuaciones. Se utiliza explícitamente U²-Net: el modelo predeterminado de rembg tiene restricciones de licencia comercial.

Para comparar logos y coincidencias web con Google Cloud Vision, instala `google-cloud-vision`, configura `GOOGLE_APPLICATION_CREDENTIALS` y añade `--google-vision`. Esta opción envía las fotos a Google y puede generar cargos. La detección de logos o coincidencias web solo propone una marca; no prueba autenticidad ni referencia comercial.
