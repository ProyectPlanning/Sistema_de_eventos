-- =============================================================
-- Esquema de la base de datos — REQ-01 (T-09)
-- Fuente: Docs/Design/Diseño_De_Datos_E _Interacción_02.md, secciones 2.2 y 2.4
--
-- PostgreSQL lo ejecuta automáticamente al crear el contenedor db
-- (solo cuando el volumen está vacío). Va dentro de una transacción:
-- si alguna sentencia falla, no queda ninguna tabla a medio crear.
-- =============================================================

BEGIN;

-- Persona registrada: consulta eventos (ASISTENTE) o los administra (ORGANIZADOR).
CREATE TABLE usuario (
  id_usuario      INTEGER      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre_completo VARCHAR(150) NOT NULL,
  email           VARCHAR(254) NOT NULL,
  password_hash   VARCHAR(255) NOT NULL, -- nunca la contraseña en texto plano
  rol             VARCHAR(20)  NOT NULL,
  activo          BOOLEAN      NOT NULL DEFAULT TRUE,
  fecha_registro  TIMESTAMPTZ  NOT NULL DEFAULT now(),

  CONSTRAINT uq_usuario_email UNIQUE (email),
  CONSTRAINT ck_usuario_rol CHECK (rol IN ('ASISTENTE', 'ORGANIZADOR'))
);

-- Evento local publicado por un organizador; el sistema es su dueño autoritativo.
-- Los eventos externos (datos.gov.co, api-colombia) NO se guardan aquí.
CREATE TABLE evento (
  id_evento           INTEGER      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id_organizador      INTEGER      NOT NULL,
  titulo              VARCHAR(200) NOT NULL,
  descripcion         TEXT         NOT NULL,
  pais                VARCHAR(100) NOT NULL,
  departamento        VARCHAR(100) NOT NULL,
  ciudad              VARCHAR(100) NOT NULL,
  direccion           VARCHAR(255),          -- opcional
  capacidad_maxima    INTEGER,               -- NULL = sin aforo limitado
  cupos_disponibles   INTEGER,               -- NULL = sin aforo limitado
  estado              VARCHAR(20)  NOT NULL,
  fecha_creacion      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  fecha_actualizacion TIMESTAMPTZ  NOT NULL DEFAULT now(),

  CONSTRAINT fk_evento_organizador
    FOREIGN KEY (id_organizador) REFERENCES usuario (id_usuario),
  CONSTRAINT ck_evento_capacidad_positiva
    CHECK (capacidad_maxima > 0),
  CONSTRAINT ck_evento_aforo_completo
    CHECK ((capacidad_maxima IS NULL) = (cupos_disponibles IS NULL)),
  CONSTRAINT ck_evento_cupos_en_rango
    CHECK (cupos_disponibles BETWEEN 0 AND capacidad_maxima),
  CONSTRAINT ck_evento_estado
    CHECK (estado IN ('VIGENTE', 'NO_VIGENTE'))
);

-- Tipo de entrada de un evento (General, VIP, Entrada libre) con su precio.
CREATE TABLE tarifa (
  id_tarifa  INTEGER        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id_evento  INTEGER        NOT NULL,
  nombre     VARCHAR(100)   NOT NULL,
  precio_cop NUMERIC(12, 2) NOT NULL, -- pesos COP, NO centavos; 0 = entrada libre
  vigente    BOOLEAN        NOT NULL DEFAULT TRUE,

  CONSTRAINT fk_tarifa_evento
    FOREIGN KEY (id_evento) REFERENCES evento (id_evento) ON DELETE CASCADE,
  CONSTRAINT uq_tarifa_nombre_por_evento
    UNIQUE (id_evento, nombre),
  CONSTRAINT ck_tarifa_precio_no_negativo
    CHECK (precio_cop >= 0)
);

-- Programación del evento (1:1): un rango continuo o una recurrencia semanal.
-- Las horas se interpretan en America/Bogota (C3).
CREATE TABLE horario_evento (
  id_horario   INTEGER     GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id_evento    INTEGER     NOT NULL,
  tipo         VARCHAR(10) NOT NULL,
  -- Solo RANGO
  fecha_inicio TIMESTAMPTZ,
  fecha_fin    TIMESTAMPTZ,
  -- Solo RECURRENTE
  dias_semana  TEXT[],
  hora_inicio  TIME,
  hora_fin     TIME,         -- si es menor que hora_inicio, termina al día siguiente
  fecha_limite DATE,

  CONSTRAINT fk_horario_evento
    FOREIGN KEY (id_evento) REFERENCES evento (id_evento) ON DELETE CASCADE,
  CONSTRAINT uq_horario_un_horario_por_evento
    UNIQUE (id_evento),
  CONSTRAINT ck_horario_tipo
    CHECK (tipo IN ('RANGO', 'RECURRENTE')),
  CONSTRAINT ck_horario_columnas_segun_tipo CHECK (
    (tipo = 'RANGO'
      AND fecha_inicio IS NOT NULL AND fecha_fin IS NOT NULL
      AND dias_semana IS NULL AND hora_inicio IS NULL
      AND hora_fin IS NULL AND fecha_limite IS NULL)
    OR
    (tipo = 'RECURRENTE'
      AND dias_semana IS NOT NULL AND hora_inicio IS NOT NULL
      AND hora_fin IS NOT NULL AND fecha_limite IS NOT NULL
      AND fecha_inicio IS NULL AND fecha_fin IS NULL)
  ),
  CONSTRAINT ck_horario_rango_fin_posterior
    CHECK (fecha_fin > fecha_inicio),
  CONSTRAINT ck_horario_dias_validos CHECK (
    cardinality(dias_semana) >= 1
    AND dias_semana <@ ARRAY['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES',
                             'VIERNES', 'SABADO', 'DOMINGO']::TEXT[]
  ),
  CONSTRAINT ck_horario_horas_distintas
    CHECK (hora_fin <> hora_inicio)
);

COMMIT;
