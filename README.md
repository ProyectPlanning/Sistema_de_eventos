# Plataforma de Descubrimiento y Gestión de Eventos

> **Proyecto de Curso:** Ingeniería de Software I (2016701) · 2026-II  
> **Facultad de Ingeniería · Departamento de Sistemas e Industrial**  
> **Universidad Nacional de Colombia — Sede Bogotá**  
> **Docente:** Alejandro Pulido Cruz  
> **Equipo:** *Power Rangers*  
> **Integrantes:**  
> - Cristian Andres Diaz Ortega  
> - Juan Sebastian Rodriguez Carvajal  
> - Martin Lora Caro  
> - Justin David Vargas Vasquez  
> - Nicolas David Lovera Cabiativa  

---

## Entrega 2: versión sustentada

### Versión
- **Tag:** [`v1.0-delivery-2`](https://github.com/ProyectPlanning/Sistema_de_eventos/tree/v1.0-delivery-2)

### Flujo sustentado
- **Requisito:** [REQ-01 — Filtrado de eventos](Docs/Requirements/REQ-01.md).
- **Criterios de aceptación:** [Criterios_De_Aceptacion.md](Docs/Criterios%20de%20aceptacion/Criterios_De_Aceptacion.md).
  - **Flujo principal:** AC.1.1. Bogotá, presupuesto de $50.000 y horario de hoy de 18:00 a 22:00: el sistema muestra los eventos que cumplen las tres condiciones y tienen cupo.
  - **Rechazo:** Excepción A. Un presupuesto negativo se rechaza con `400 FILTRO_INVALIDO` y el mensaje "no puede ser negativo"; la página conserva los datos escritos.
- **Reglas de negocio:** [Reglas_De_Negocio.md](Docs/Business%20Rules/Reglas_De_Negocio.md) (BR-01 cupo disponible, BR-02 presupuesto, BR-03 sin filtros en orden aleatorio).
- **Documentación de la interfaz (OpenAPI):** [Docs/api/openapi.yaml](Docs/api/openapi.yaml).

### Responsables por capa

| Capa | Responsable | Archivos principales |
|---|---|---|
| Interfaz de usuario | Martin Lora Caro | [`src/frontend/src/features/eventos/`](src/frontend/src/features/eventos/), [`src/frontend/src/api/`](src/frontend/src/api/) |
| Lógica de negocio | Juan Sebastian Rodriguez Carvajal | [`Eventos_Service.ts`](src/backend/src/eventos/Eventos_Service.ts), [`Horario_Evento.ts`](src/backend/src/eventos/Horario_Evento.ts), [`Horario_Rango.ts`](src/backend/src/eventos/Horario_Rango.ts), [`Horario_Recurrente.ts`](src/backend/src/eventos/Horario_Recurrente.ts) |
| Acceso a datos | Cristian Andres Diaz Ortega | [`Repositorio_Eventos_Postgres.ts`](src/backend/src/eventos/Repositorio_Eventos_Postgres.ts), [`src/db/`](src/db/) |
| Integración externa (SerpApi) | Nicolas David Lovera Cabiativa | [`Adaptador_Eventos_Externos.ts`](src/backend/src/eventos/Adaptador_Eventos_Externos.ts) |
| Controlador, integración, despliegue en VM | Justin David Vargas Vasquez | [`Eventos_Controller.ts`](src/backend/src/eventos/Eventos_Controller.ts), [`Eventos_Module.ts`](src/backend/src/eventos/Eventos_Module.ts), [`docker-compose.yml`](src/docker-compose.yml) |

### Cómo ejecutar el sistema

**Requisitos:** Docker Desktop (con Docker Compose). Para correr las pruebas fuera de Docker: Node.js 24 y npm.

1. Clonar el repositorio y entrar a `src/` (si se ejecuta desde la raíz no funciona):
   ```bash
   git clone https://github.com/ProyectPlanning/Sistema_de_eventos.git
   cd Sistema_de_eventos/src
   ```
2. Crear el archivo de variables a partir del ejemplo:
   ```bash
   cp .env.example .env       # copia el .env.example como .env
   ```
   | Variable | Para qué sirve |
   |---|---|
   | `COMPOSE_PROFILES=local-db` | Levanta PostgreSQL en un contenedor local (`db`). |
   | `FRONTEND_PORT` | Puerto de la página (por defecto `8080`). |
   | `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSL` | Conexión a PostgreSQL. Con la BD local se dejan como vienen; conviene cambiar `DB_PASSWORD`. |
   | `USAR_STUBS` | `false` = implementaciones reales (PostgreSQL + SerpApi). `true` = datos fijos de prueba, sin BD ni internet. |
   | `SERPAPI_API_KEY` | Opcional. Sin clave, los eventos externos aparecen como no disponibles (Excepción B) y solo se muestran los locales. |
   | `TASA_USD_COP` | Pesos por dólar para convertir los precios de los eventos externos. |
3. Construir y arrancar:
   ```bash
   docker compose up -d --build
   ```
4. Abrir [http://localhost:8080](http://localhost:8080). La API queda en `http://localhost:8080/api/eventos`.

### Datos de prueba

- La semilla [`src/db/02_Semilla.sql`](src/db/02_Semilla.sql) se carga sola la primera vez que se crea la base de datos, junto con el esquema [`src/db/01_Esquema.sql`](src/db/01_Esquema.sql).
- Las fechas de la semilla son **relativas al día en que se carga** (hora de Bogotá): los eventos E1–E5 de los criterios de aceptación siempre son de "hoy".
- Para recargarla con las fechas de hoy (borra y vuelve a cargar los datos de la BD local), desde `src/`:
  ```bash
  docker compose exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /docker-entrypoint-initdb.d/02_Semilla.sql'
  ```

### Cómo reproducir la demostración

Con el sistema arriba y la semilla de hoy, en [http://localhost:8080](http://localhost:8080) y con las herramientas de desarrollador abiertas en la pestaña **Red** (*Network*):

| Caso | Qué hacer | Qué se ve |
|---|---|---|
| **AC.1.1** (flujo principal) | Ciudad "Bogotá", presupuesto `50000`, inicio hoy 18:00, fin hoy 22:00 → **Buscar** | `200`; las tarjetas de *Feria Libro* ($0) y *Concierto Parque* ($20.000), más los eventos externos que cumplan los filtros, si los hay. Hacerlo antes de las 21:00, que es cuando termina *Concierto Parque*. |
| **Excepción A** (rechazo) | Presupuesto `-1` → **Buscar** | `400 FILTRO_INVALIDO`; el mensaje "No puede ser negativo" junto al campo y los demás datos se conservan. |
| **AC.1.2** (sin coincidencias) | Ciudad "Medellín", presupuesto `10000`, inicio hoy 08:00, fin hoy 12:00 → **Buscar** | `200` con lista vacía; el mensaje "No se encontraron eventos que cumplan todos los criterios" y una sugerencia para ajustar la búsqueda. Si los externos no respondieron (sin `SERPAPI_API_KEY`, o la primera búsqueda pasó de 2 s), el mensaje es "No se encontraron eventos en las fuentes que respondieron", junto al aviso de la Excepción B; con la clave, al volver a buscar sale el mensaje de sin coincidencias. |
| **AC.1.5** (sin filtros) | Dejar todos los campos vacíos (País ya viene en **"Todos los países"**) → **Buscar** dos veces | `GET /api/eventos` sin parámetros; los eventos salen en orden aleatorio. |

### Cómo reproducir las pruebas

Desde `src/backend`:

```bash
npm ci
npm test              # unitarias: sin servidor ni BD
npm run test:e2e      # contrato HTTP y criterios de aceptación con dobles de prueba
```

Pruebas de integración contra una **base de datos de prueba** (mismo motor, PostgreSQL 16, separada de los datos de desarrollo; sus datos viven en memoria y se borran al apagarla):

```bash
# desde src/
docker compose --profile pruebas up -d --wait db-prueba

# desde src/backend
npm run test:bd           # persistencia: guardar, recuperar y restricciones (BR-01, BR-02)
npm run test:integracion  # e2e completos, incluidos los que usan la BD de prueba

# desde src/, al terminar
docker compose --profile pruebas rm -sf db-prueba
```

| Comando | Resultado esperado |
|---|---|
| `npm test` | 10 suites y 208 pruebas pasan. Se omiten 24 (las de BD, que corren con `test:bd`). |
| `npm run test:e2e` | 4 suites y 33 pruebas pasan. Se omiten 6 (las de BD, que corren con `test:integracion`). |
| `npm run test:bd` | 2 suites y 24 pruebas pasan. |
| `npm run test:integracion` | 5 suites y 39 pruebas pasan. |

Para correr un solo archivo de pruebas, o solo las pruebas cuyo nombre contenga un texto (desde `src/backend`):

```bash
npm test -- Eventos_Service.spec.ts                   # un archivo de pruebas unitarias
npm test -- Eventos_Service.spec.ts -t "AC.1.1"       # solo las pruebas de ese archivo con "AC.1.1" en el nombre
npm run test:e2e -- Criterios_Aceptacion.e2e-spec.ts  # un archivo de pruebas e2e
```

Todas las pruebas siguen el patrón AAA (*Arrange*, *Act*, *Assert*).

### Trazabilidad: criterio → código → pruebas

| Criterio o regla | Código | Pruebas |
|---|---|---|
| **AC.1.1** zona + presupuesto + horario | [`Eventos_Service.ts`](src/backend/src/eventos/Eventos_Service.ts) (`validarEvento`), [`Horario_Rango.ts`](src/backend/src/eventos/Horario_Rango.ts) y [`Horario_Recurrente.ts`](src/backend/src/eventos/Horario_Recurrente.ts) (`coincideConRango`) | [`Eventos_Service.spec.ts`](src/backend/src/eventos/Eventos_Service.spec.ts) ("AC.1.1…"), [`Criterios_Aceptacion.e2e-spec.ts`](src/backend/test/Criterios_Aceptacion.e2e-spec.ts), [`Repositorio_Eventos_Postgres.bd.spec.ts`](src/backend/src/eventos/Repositorio_Eventos_Postgres.bd.spec.ts) ("AC.1.1 con la semilla") |
| **AC.1.2** sin coincidencias | [`Eventos_Service.ts`](src/backend/src/eventos/Eventos_Service.ts), [`Pagina_Busqueda.tsx`](src/frontend/src/features/eventos/Pagina_Busqueda.tsx), [`Mensajes_Busqueda.ts`](src/frontend/src/features/eventos/Mensajes_Busqueda.ts) | [`Eventos_Service.spec.ts`](src/backend/src/eventos/Eventos_Service.spec.ts) ("AC.1.2…"), [`Criterios_Aceptacion.e2e-spec.ts`](src/backend/test/Criterios_Aceptacion.e2e-spec.ts), [`Integracion_Corte1.e2e-spec.ts`](src/backend/test/Integracion_Corte1.e2e-spec.ts) |
| **AC.1.3** presupuesto $0 | [`Eventos_Service.ts`](src/backend/src/eventos/Eventos_Service.ts) (BR-02) | [`Eventos_Service.spec.ts`](src/backend/src/eventos/Eventos_Service.spec.ts) ("Presupuesto 0 muestra solo eventos gratuitos"), [`Criterios_Aceptacion.e2e-spec.ts`](src/backend/test/Criterios_Aceptacion.e2e-spec.ts), [`Integracion_Corte1.e2e-spec.ts`](src/backend/test/Integracion_Corte1.e2e-spec.ts) |
| **AC.1.4** solo ciudad (Cali, 15 eventos) | [`Repositorio_Eventos_Postgres.ts`](src/backend/src/eventos/Repositorio_Eventos_Postgres.ts) (filtro de zona en SQL) | [`Integracion_Corte1.e2e-spec.ts`](src/backend/test/Integracion_Corte1.e2e-spec.ts) ("AC.1.4…"), [`Criterios_Aceptacion.e2e-spec.ts`](src/backend/test/Criterios_Aceptacion.e2e-spec.ts) |
| **AC.1.5** sin filtros, orden aleatorio | [`Eventos_Service.ts`](src/backend/src/eventos/Eventos_Service.ts) (`mezclarAleatorio`) | [`Eventos_Service.spec.ts`](src/backend/src/eventos/Eventos_Service.spec.ts) ("Sin filtros ({})… (BR-03)"), [`Criterios_Aceptacion.e2e-spec.ts`](src/backend/test/Criterios_Aceptacion.e2e-spec.ts) |
| **BR-01** al menos 1 cupo | [`Eventos_Entity.ts`](src/backend/src/eventos/Eventos_Entity.ts) (`tieneCupoDisponible`), restricción `ck_evento_cupos_en_rango` en [`01_Esquema.sql`](src/db/01_Esquema.sql) | [`Eventos_Entity.spec.ts`](src/backend/src/eventos/Eventos_Entity.spec.ts), [`Persistencia_Eventos.bd.spec.ts`](src/backend/src/eventos/Persistencia_Eventos.bd.spec.ts) ("BR-01: la BD rechaza…") |
| **BR-02** tarifa ≤ presupuesto | [`Eventos_Service.ts`](src/backend/src/eventos/Eventos_Service.ts) (`validarEvento`), restricción `ck_tarifa_precio_no_negativo` en [`01_Esquema.sql`](src/db/01_Esquema.sql) | [`Eventos_Service.spec.ts`](src/backend/src/eventos/Eventos_Service.spec.ts), [`Persistencia_Eventos.bd.spec.ts`](src/backend/src/eventos/Persistencia_Eventos.bd.spec.ts) ("BR-02: la BD rechaza…") |
| Persistencia: guardar y recuperar | [`Repositorio_Eventos_Postgres.ts`](src/backend/src/eventos/Repositorio_Eventos_Postgres.ts) | [`Persistencia_Eventos.bd.spec.ts`](src/backend/src/eventos/Persistencia_Eventos.bd.spec.ts) ("un evento guardado se recupera…") |
| **Excepción A** filtro inválido → 400 | [`Eventos_Dto.ts`](src/backend/src/eventos/Eventos_Dto.ts), [`Eventos_Service.ts`](src/backend/src/eventos/Eventos_Service.ts) (`validarCoherenciaFiltro`), [`Eventos_Excepciones_Filter.ts`](src/backend/src/eventos/Eventos_Excepciones_Filter.ts) | [`Eventos_Controller.spec.ts`](src/backend/src/eventos/Eventos_Controller.spec.ts), [`Eventos.e2e-spec.ts`](src/backend/test/Eventos.e2e-spec.ts), [`Criterios_Aceptacion.e2e-spec.ts`](src/backend/test/Criterios_Aceptacion.e2e-spec.ts) |
| **Excepción B** externos caídos | [`Eventos_Service.ts`](src/backend/src/eventos/Eventos_Service.ts), [`Adaptador_Eventos_Externos.ts`](src/backend/src/eventos/Adaptador_Eventos_Externos.ts); aviso en [`Mensajes_Busqueda.ts`](src/frontend/src/features/eventos/Mensajes_Busqueda.ts) | [`Eventos_Service.spec.ts`](src/backend/src/eventos/Eventos_Service.spec.ts) ("Excepción B…"), [`Adaptador_Eventos_Externos.spec.ts`](src/backend/src/eventos/Adaptador_Eventos_Externos.spec.ts), [`Eventos.e2e-spec.ts`](src/backend/test/Eventos.e2e-spec.ts) ("StubVacioSinExternos…") |
| **Excepción C** BD caída | [`Eventos_Service.ts`](src/backend/src/eventos/Eventos_Service.ts), [`Repositorio_Eventos_Postgres.ts`](src/backend/src/eventos/Repositorio_Eventos_Postgres.ts); aviso en [`Mensajes_Busqueda.ts`](src/frontend/src/features/eventos/Mensajes_Busqueda.ts) | [`Eventos_Service.spec.ts`](src/backend/src/eventos/Eventos_Service.spec.ts) ("Excepción C…"), [`Excepcion_C.e2e-spec.ts`](src/backend/test/Excepcion_C.e2e-spec.ts) |
| **Excepción D** ambas fuentes caídas → 503 | [`Eventos_Service.ts`](src/backend/src/eventos/Eventos_Service.ts), [`Eventos_Excepciones_Filter.ts`](src/backend/src/eventos/Eventos_Excepciones_Filter.ts); mensaje en [`Mensajes_Busqueda.ts`](src/frontend/src/features/eventos/Mensajes_Busqueda.ts) | [`Eventos_Service.spec.ts`](src/backend/src/eventos/Eventos_Service.spec.ts) ("Excepción D…"), [`Eventos_Controller.spec.ts`](src/backend/src/eventos/Eventos_Controller.spec.ts), [`Excepcion_C.e2e-spec.ts`](src/backend/test/Excepcion_C.e2e-spec.ts), [`Criterios_Aceptacion.e2e-spec.ts`](src/backend/test/Criterios_Aceptacion.e2e-spec.ts) |

### Cambios desde la Entrega 1

| Qué cambió | Antes | Ahora | Dónde está registrado |
|---|---|---|---|
| Proveedor de eventos externos | datos.gov.co y api-colombia.com ([ADR-0004](Docs/ADRs/ADR-0004_APIS.md)) | SerpApi (Google Events) | [ADR-0008](Docs/ADRs/ADR-0008_Proveedor_De_Eventos_Externos_SerpApi.md): los datos abiertos revisados no tenían eventos con fecha actualizados. |
| Criterio AC.1.1 | El horario del evento debía estar "comprendido en el rango indicado" | El horario del evento debe "solaparse con el rango indicado" | Commit [`fa90c61`](https://github.com/ProyectPlanning/Sistema_de_eventos/commit/fa90c61) en `Criterios_De_Aceptacion.md` y [REQ-01](Docs/Requirements/REQ-01.md), "Decisiones sobre preguntas abiertas", punto 1. |
| Respuesta a un error 429 del proveedor | Se trataba como cualquier otra falla | No se reintenta; el adaptador deja de consultar al proveedor durante el tiempo de `Retry-After`, o 60 s si no viene | [REQ-01](Docs/Requirements/REQ-01.md), "Decisiones sobre preguntas abiertas", punto 2. |

### Trabajo parcial o simulado

- **REQ-02 (gestión de eventos) y REQ-13 (registro de usuarios)** corresponden al Incremento 1B y no están implementados. Mientras tanto, el catálogo local se carga con la semilla de datos de prueba.
- **Eventos externos:** el plan gratuito de SerpApi permite 250 búsquedas al mes. La primera búsqueda de una ciudad puede tardar más de 2 s; en ese caso la página avisa que los externos no están disponibles (Excepción B) y la siguiente búsqueda sale del caché. Sin `SERPAPI_API_KEY` solo se muestran eventos locales.
- **Frontend:** no tiene pruebas automatizadas; su comportamiento se verifica en la demostración integrada.

---

## 1. Descripción del Producto y Problema que Resuelve

### 1.1 El Problema
Los asistentes a eventos enfrentan una gran pérdida de tiempo e incertidumbre al buscar planes de entretenimiento y actividades culturales o formativas: con frecuencia encuentran opciones atractivas pero incompatibles con su presupuesto disponible, en horarios cruzados con sus jornadas laborales/académicas o en ubicaciones geográficas inaccesibles. Por su parte, los organizadores locales requieren una vía ágil y confiable para publicar, gestionar y visibilizar sus actividades ante un público con intención real de asistencia.

### 1.2 ¿Qué decide nuestro software que hoy se decide a mano?
El sistema no es un simple CRUD de almacenamiento de registros. El software decide de manera automatizada:
1. **Compatibilidad multidimensional de actividades:** Evalúa en tiempo real si un evento cumple simultáneamente con el techo presupuestal del usuario (regla `BR-02`), su rango horario de disponibilidad (algoritmo de solapamiento temporal) y su zona geográfica.
2. **Disponibilidad efectiva de aforo:** Descarta automáticamente eventos agotados o con cupo cero (regla `BR-01`), evitando que el usuario seleccione planes inviables.
3. **Aislamiento y tolerancia a fallos externos:** Decide dinámicamente activar mecanismos de contingencia (*fallback*) cuando el proveedor externo de eventos ([SerpApi](Docs/ADRs/ADR-0008_Proveedor_De_Eventos_Externos_SerpApi.md)) presenta caídas, demoras de más de 2 segundos o errores por exceso de solicitudes (429), garantizando la continuidad del servicio con el catálogo local.

---

## 2. Alcance de la Primera Etapa (Incremento 1 / MVP)

Conforme a la metodología **MoSCoW** y la gestión de capacidad limitada, la **Primera Etapa** del proyecto se divide en dos entregas sobre la misma arquitectura:
- **Incremento 1A — REQ-01** (entrega evaluada), construido como un incremento vertical completo (*vertical slice*): Front-End → API Gateway → Lógica de Negocio → Persistencia.
- **Incremento 1B — REQ-02 y REQ-13**, que reutiliza la entidad Evento, `IRepositorioDeEventos` y el modelo de datos del 1A. Mientras llega el 1B, el catálogo local se carga con datos semilla.

### 2.1 Requerimientos Priorizados de la Primera Etapa

| ID | Nombre | Descripción Breve | Rol / Actor | Caso de Uso | Incremento |
|:---:|:---|:---|:---:|:---|:---|
| **REQ-01** | **Búsqueda y filtrado de eventos** | Consultar y filtrar eventos ingresando presupuesto máximo, rango de disponibilidad horaria y zona geográfica. | Asistente | Consultar y Filtrar Eventos | 1A |
| **REQ-02** | **Gestión de eventos** | Crear, modificar y cancelar/eliminar eventos locales validando aforos, fechas y precios. | Organizador | Administrar Eventos | 1B |
| **REQ-13** | **Registro y creación de cuenta** | Crear cuenta de usuario, autenticación segura y emisión de tokens de sesión. | Usuario nuevo | Registrar / Autenticar Usuario | 1B |

### 2.2 Requerimientos de Fase Posterior (Preservados en el Backlog)
Los requerimientos fuera del alcance inicial **no fueron eliminados**, sino clasificados para las fases subsiguientes:
- **Should Have (Fase Posterior — Incrementos E3/E4):** `REQ-03` (Recomendaciones personalizadas), `REQ-06` (Fijado de eventos), `REQ-07` (Agendamiento de eventos en calendario), `REQ-08` (Marcado de asistencia), `REQ-09` (Conteo público de asistentes), `REQ-14` (Eventos destacados para invitados), `REQ-15` (Gestión de preferencias).
- **Could Have (Fase Posterior / Deseables — Incremento E4):** `REQ-04` (Notificación de recomendaciones), `REQ-05` (Calificación de eventos y organizadores), `REQ-10` (Recomendación entre usuarios), `REQ-11` (Gestión de amigos).
- **Won't Have (Pospuesto):** `REQ-12` (Notificación por alteración de eventos marcados).

---

## 3. Pendientes y Ambigüedades Resueltas

Durante el proceso de auditoría técnica se identificaron los siguientes puntos, ya resueltos para el Incremento 1A:

1. **Gestión de eventos que cruzan la medianoche (`REQ-01`):**  
   *Resuelto:* un rango nocturno del usuario (por ejemplo, 20:00 a 02:00) termina al día siguiente, y un evento coincide si su horario **se solapa** con el rango, es decir, si comparten al menos un momento. Registrado en [REQ-01](Docs/Requirements/REQ-01.md), "Decisiones sobre preguntas abiertas", y probado en las pruebas unitarias de `HorarioRango` y `HorarioRecurrente` ([`Horario_Evento.spec.ts`](src/backend/src/eventos/Horario_Evento.spec.ts)).
2. **Política ante el límite de cuota del proveedor externo (`REQ-01`):**  
   *Resuelto:* un error 429 (*Too Many Requests*) no se reintenta dentro de la misma consulta y se trata como falla del proveedor (Excepción B, se muestran los eventos locales). Además, el adaptador deja de consultar al proveedor durante el tiempo que indique `Retry-After`, o 60 s si no viene. Registrado en [REQ-01](Docs/Requirements/REQ-01.md), "Decisiones sobre preguntas abiertas".
3. **Persistencia del reporte de eventos falsos (`REQ-01` / Mitigación de Riesgo):**  
   *Resuelto:* el reporte de eventos sospechosos queda fuera del alcance del Incremento 1A. El riesgo de eventos falsos se mitiga con la etiqueta de información externa no verificada, enlaces a los sitios oficiales y el uso exclusivo de un proveedor reconocido. El reporte comunitario queda en el backlog.

---

## 4. Declaración de Uso de Asistentes de IA (AI-Assisted Disclosure)

| Herramienta | Partes del proyecto | Propósito |
|---|---|---|
| Asistentes basados en LLM (DeepMind Antigravity / Gemini) | Entrega 1: auditoría de consistencia entre requerimientos, arquitectura y diseño detallado; estructuración de los ADR 4, 5 y 6; modularización de diagramas Mermaid; redacción de reflexiones técnicas. | Revisor técnico y auditor metodológico, para alinear los documentos con las plantillas del curso (`Requirement_Template.md`, `Design_Deliverable_1_Template.md`) y las buenas prácticas enseñadas en clase. |
| Claude Code (Anthropic) | Entrega 2: revisión de pull requests contra los contratos de interfaz; integración del backend (`EventosModule` con las implementaciones reales) y sus pruebas de integración; pruebas e2e de los criterios de aceptación; planeación de tareas y de pruebas; preparación del despliegue; actualización de este README. | Revisar el cumplimiento de los contratos, proponer pruebas con el patrón AAA y verificar que el sistema y las pruebas se puedan reproducir desde este README. |

**Apropiación del equipo:** todo el código, las pruebas, los diagramas, los supuestos, las decisiones de diseño y el análisis de *trade-offs* fueron revisados, ejecutados, comprendidos y validados por los integrantes del equipo *Power Rangers*. Cada integrante puede explicar el código de su capa y asume la autoría y responsabilidad intelectual para su sustentación y defensa individual.

---
