# ADR-0008: SerpApi (Google Events) como proveedor de eventos externos

Autores:
 - Nicolas David Lovera Cabiativa

Fecha: 2026-12-06

## Estado

Aceptado. Reemplaza parcialmente al [ADR-0004](ADR-0004_APIS.md) en lo relativo al proveedor de eventos externos.

## Contexto

El ADR-0004 definió que `AdaptadorDeEventosExternos` consumiría datos.gov.co (dataset `xm7a-7paj`) y api-colombia.com. Al conectar el adaptador (T-11) se revisaron los datos reales:

- `xm7a-7paj` (eventos de ciencia, tecnología e innovación): son foros y talleres, y la muestra revisada es de 2015-2016.
- `te39-v28f`: es un catálogo de lugares culturales (tipo, municipio, dirección, coordenadas) sin fechas. Con la regla D-17 (descartar registros sin horario) el adaptador descartaría el 100 % de los registros.
- api-colombia.com ofrece atracciones turísticas, no eventos con fecha.
- No se encontró una fuente abierta, nacional y actualizada de conciertos y festivales. Ticketmaster Discovery no lista a Colombia, Eventbrite eliminó su búsqueda pública en 2019 y DataForSEO exige un depósito mínimo de 50 USD.

SerpApi (`engine=google_events`) devuelve unos 21-22 eventos por consulta. En las pruebas con Postman la latencia sin caché fue de 0,85 a 7,6 s (2 de 5 muestras superaron los 2 s) y de unos 30 ms con caché. El plan gratuito permite 250 búsquedas al mes y 50 por hora. Las fechas llegan como texto en inglés, sin año ni hora de fin; el precio y el enlace de boletas aparecen solo en algunos eventos, y el precio no trae moneda.

## Decisión

Vamos a usar SerpApi (Google Events) como única fuente de eventos externos, detrás del mismo `IProveedorEventosExternos`.

- **Consulta:** `Events in {ciudad}, Colombia` con `gl=co` y `hl=en`; sin ninguna zona, `Events in Colombia`. Con solo el departamento se consultan en paralelo sus ciudades principales (la capital y la siguiente más poblada, tabla `CIUDADES_PRINCIPALES` de `Ubicaciones_Colombia.ts`) y se unen los resultados sin repetir; si una ciudad falla se devuelven los de la otra y solo si fallan todas se lanza el error. Nunca se envía el nombre del departamento a Google: en pruebas reales respondió de forma inestable (por ejemplo, `Atlántico, Colombia` sin resultados y variaciones mínimas del texto con resultados), mientras que los nombres de ciudad responden de forma estable. Se descartan los eventos cuya dirección no termine en Colombia, porque aparecen eventos de otros países incluso con `gl=co`.
- **Tiempo:** quien consulta espera como máximo 2 s y recibe `TIMEOUT` si no hay caché. La petición sigue en segundo plano (tope 40 s; se midieron consultas de más de 30 s), llena el caché y se comparte entre consultas simultáneas de la misma ciudad.
- **Caché:** en memoria, por ciudad, 24 h, máximo 100 entradas. Guarda los eventos ya convertidos antes de filtrar por zona y presupuesto, para que distintos presupuestos reutilicen la búsqueda. Los fallos no se cachean. Se pierde al reiniciar el servidor.
- **Horario:** se asume el año actual en hora de Bogotá (el siguiente si la fecha pasó hace más de 30 días). Con hora de inicio el evento dura 2 h; solo con día, 24 h. Las fechas con rango se descartan.
- **Precio:** si `extracted_price` es mayor que 0 y menor que 1000 se asume USD y se convierte a COP con `TASA_USD_COP`, en una tarifa «Precio de referencia (aprox., convertido de USD)». Sin tasa, con precio 0 o de 1000 o más, el evento queda sin precio; con presupuesto activo se excluye (OQ-01).
- **Errores:** el adaptador lanza `ErrorProveedorExterno` con proveedor `SERPAPI` y causa `TIMEOUT`, `RED`, `HTTP`, `ESQUEMA` o `LIMITE_CUOTA`. Una respuesta de SerpApi «sin resultados» (`Fully empty`) no es un fallo y devuelve `[]`.
- **Código 429**: no se reintenta. El adaptador se pausa el tiempo que indique Retry-After, o 60 s si no viene, y deja una advertencia en el log. Durante la pausa no llama a SerpApi y lanza EN_PAUSA; lo que ya está en el caché sigue respondiendo.
- **Configuración:** `SERPAPI_API_KEY` y `TASA_USD_COP` en variables de entorno, leídas en cada consulta. Nunca se registra la URL ni el cuerpo de la respuesta, porque la URL lleva la clave.

## Alternativas consideradas

- **Mantener datos.gov.co:** descartada; sus datasets son antiguos o no tienen fechas.
- **Ticketmaster Discovery, Eventbrite, DataForSEO:** descartadas por cobertura, por haber eliminado la búsqueda pública o por el costo mínimo.
- **Cargar eventos del portal PULEP (MinCultura) a la base de datos:** se propone como tarea de datos aparte, solo los gratuitos. No sustituye a este adaptador.

## Consecuencias

### Positivas:

- Hay eventos reales y vigentes de ocio y cultura, con fecha, en las ciudades consultadas.
- El resto del sistema no cambia: el servicio sigue dependiendo de `IProveedorEventosExternos` y del fallback con eventos locales.

### Negativas / Costos aceptados:

- Dependencia de un proveedor comercial con cuota limitada (250 búsquedas al mes) y latencia cercana al límite de 2 s. Antes de la demostración conviene consultar una vez cada ciudad para calentar el caché.
- El precio es aproximado y puede ser incorrecto si la fuente no estaba en USD; el nombre de la tarifa lo indica.
- El enlace oficial puede venir vacío y, cuando existe, es de boletas de terceros.
- Cada ciudad escrita en el filtro dispara una búsqueda y consume cuota; tras un 429 el adaptador deja de llamar a SerpApi durante la pausa.
- La clave debe protegerse: va solo en variables de entorno y, si se expone, se regenera en el panel de SerpApi.