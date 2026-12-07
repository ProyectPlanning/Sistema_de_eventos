-- =============================================================
-- Semilla de datos de prueba — REQ-01 (T-09; horarios especiales en T-18)
-- E1–E5: Docs/Design/Diseño_De_Datos_E _Interacción_02.md (ejemplos de la sección 3)
--
-- Las fechas son RELATIVAS a "hoy" en America/Bogota (el contenedor corre en UTC).
-- Se puede ejecutar cuantas veces se quiera: borra los datos, reinicia los ids
-- y vuelve a cargar todo, así E1–E5 siempre son de hoy y tienen id_evento 1–5
-- ("LOCAL-1" … "LOCAL-5").
-- =============================================================

BEGIN;

-- Vacía las cuatro tablas y reinicia los contadores de id.
TRUNCATE usuario, evento, tarifa, horario_evento RESTART IDENTITY;

-- Instante de "hoy + dias" a la hora indicada, en hora de Bogotá.
-- pg_temp: la función es temporal y desaparece al cerrar la sesión.
CREATE OR REPLACE FUNCTION pg_temp.en_bogota(dias INTEGER, hora TIME)
RETURNS TIMESTAMPTZ
LANGUAGE sql
AS $$
  SELECT (((now() AT TIME ZONE 'America/Bogota')::date + dias) + hora)
         AT TIME ZONE 'America/Bogota'
$$;

-- Fecha de "hoy + dias" en Bogotá (para fecha_limite de los recurrentes).
CREATE OR REPLACE FUNCTION pg_temp.fecha_bogota(dias INTEGER)
RETURNS DATE
LANGUAGE sql
AS $$
  SELECT (now() AT TIME ZONE 'America/Bogota')::date + dias
$$;

-- Día de la semana de "hoy + dias" en Bogotá, con los nombres de DiaSemana (C3).
CREATE OR REPLACE FUNCTION pg_temp.dia_bogota(dias INTEGER)
RETURNS TEXT
LANGUAGE sql
AS $$
  SELECT (ARRAY['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO',
                'DOMINGO'])[extract(isodow FROM pg_temp.fecha_bogota(dias))::int]
$$;

-- Organizador dueño de todos los eventos de prueba (id_usuario = 1).
-- El hash es falso a propósito: con este usuario no se puede iniciar sesión.
INSERT INTO usuario (nombre_completo, email, password_hash, rol)
VALUES ('Organizador de prueba', 'organizador@eventos.test',
        'semilla-sin-contrasena', 'ORGANIZADOR');

-- ---------------------------------------------------------------
-- E1–E5 (id_evento 1–5), todos HOY
-- ---------------------------------------------------------------
INSERT INTO evento (id_organizador, titulo, descripcion, pais, departamento,
                    ciudad, direccion, capacidad_maxima, cupos_disponibles, estado)
VALUES
  (1, 'Concierto Parque', 'Concierto al aire libre con bandas locales.',
   'Colombia', 'Bogotá D.C.', 'Bogotá', 'Parque Simón Bolívar', 100, 30, 'VIGENTE'),   -- E1
  (1, 'Taller Arte', 'Taller de pintura para principiantes.',
   'Colombia', 'Bogotá D.C.', 'Bogotá', 'Calle 72 # 10-34', 20, 0, 'VIGENTE'),         -- E2 agotado
  (1, 'Feria Libro', 'Feria de editoriales independientes.',
   'Colombia', 'Bogotá D.C.', 'Bogotá', 'Biblioteca Virgilio Barco', NULL, NULL, 'VIGENTE'), -- E3 gratuito
  (1, 'Obra Teatro', 'Obra de teatro de comedia.',
   'Colombia', 'Bogotá D.C.', 'Bogotá', 'Teatro La Candelaria', 50, 10, 'VIGENTE'),    -- E4
  (1, 'Expo Medellín', 'Exposición de emprendimientos.',
   'Colombia', 'Antioquia', 'Medellín', 'Plaza Mayor', NULL, NULL, 'VIGENTE');         -- E5

INSERT INTO tarifa (id_evento, nombre, precio_cop, vigente)
VALUES
  (1, 'General',       20000, TRUE),
  (1, 'VIP',           50000, TRUE),
  (2, 'General',       35000, TRUE),
  (3, 'Entrada libre',     0, TRUE),
  (4, 'General',       15000, TRUE),
  (5, 'General',       40000, TRUE);

INSERT INTO horario_evento (id_evento, tipo, fecha_inicio, fecha_fin)
VALUES
  (1, 'RANGO', pg_temp.en_bogota(0, '19:00'), pg_temp.en_bogota(0, '21:00')),
  (2, 'RANGO', pg_temp.en_bogota(0, '18:30'), pg_temp.en_bogota(0, '20:00')),
  (3, 'RANGO', pg_temp.en_bogota(0, '18:00'), pg_temp.en_bogota(0, '22:00')),
  (4, 'RANGO', pg_temp.en_bogota(0, '14:00'), pg_temp.en_bogota(0, '16:00')),
  (5, 'RANGO', pg_temp.en_bogota(0, '09:00'), pg_temp.en_bogota(0, '11:00'));

-- ---------------------------------------------------------------
-- 15 eventos en Cali (id_evento 6–20) — AC.1.4
-- Todos en días FUTUROS (mañana en adelante), con cupo y estado VIGENTE,
-- para que la búsqueda "solo Cali" devuelva exactamente 15 a cualquier hora.
-- Incluye 2 gratuitos (AC.1.3) y uno con exactamente 1 cupo (límite de BR-01).
-- ---------------------------------------------------------------
INSERT INTO evento (id_organizador, titulo, descripcion, pais, departamento,
                    ciudad, direccion, capacidad_maxima, cupos_disponibles, estado)
VALUES
  (1, 'Festival de Salsa', 'Orquestas de salsa en vivo.',
   'Colombia', 'Valle del Cauca', 'Cali', 'Coliseo El Pueblo', 500, 320, 'VIGENTE'),          -- 6
  (1, 'Concierto Sinfónico', 'Orquesta Filarmónica de Cali.',
   'Colombia', 'Valle del Cauca', 'Cali', 'Teatro Municipal', 300, 120, 'VIGENTE'),           -- 7
  (1, 'Feria Gastronómica', 'Cocina tradicional del Pacífico.',
   'Colombia', 'Valle del Cauca', 'Cali', 'Bulevar del Río', NULL, NULL, 'VIGENTE'),          -- 8 gratuito
  (1, 'Muestra de Cine', 'Cortometrajes colombianos.',
   'Colombia', 'Valle del Cauca', 'Cali', 'Cinemateca La Tertulia', 80, 40, 'VIGENTE'),       -- 9
  (1, 'Taller de Fotografía', 'Fotografía urbana con celular.',
   'Colombia', 'Valle del Cauca', 'Cali', 'Centro Cultural de Cali', 15, 5, 'VIGENTE'),       -- 10
  (1, 'Caminata Ecológica', 'Recorrido guiado por los Farallones.',
   'Colombia', 'Valle del Cauca', 'Cali', NULL, 30, 12, 'VIGENTE'),                           -- 11 gratuito
  (1, 'Stand-up Comedy', 'Noche de comedia en vivo.',
   'Colombia', 'Valle del Cauca', 'Cali', 'Teatro Jorge Isaacs', 150, 60, 'VIGENTE'),         -- 12
  (1, 'Exposición de Arte', 'Artistas jóvenes del Valle.',
   'Colombia', 'Valle del Cauca', 'Cali', 'Museo La Tertulia', NULL, NULL, 'VIGENTE'),        -- 13
  (1, 'Clase de Salsa', 'Clase abierta para principiantes.',
   'Colombia', 'Valle del Cauca', 'Cali', 'Barrio San Antonio', 25, 10, 'VIGENTE'),           -- 14
  (1, 'Feria del Libro Cali', 'Editoriales y lanzamientos.',
   'Colombia', 'Valle del Cauca', 'Cali', 'Bulevar del Río', NULL, NULL, 'VIGENTE'),          -- 15
  (1, 'Concierto de Rock', 'Bandas de rock independiente.',
   'Colombia', 'Valle del Cauca', 'Cali', 'Parque del Amor', 400, 200, 'VIGENTE'),            -- 16
  (1, 'Teatro Infantil', 'Obra para toda la familia.',
   'Colombia', 'Valle del Cauca', 'Cali', 'Teatro La Concha', 120, 90, 'VIGENTE'),            -- 17
  (1, 'Mercado Artesanal', 'Artesanías del suroccidente.',
   'Colombia', 'Valle del Cauca', 'Cali', 'Plaza de Caicedo', NULL, NULL, 'VIGENTE'),         -- 18
  (1, 'Torneo de Ajedrez', 'Torneo abierto por eliminación.',
   'Colombia', 'Valle del Cauca', 'Cali', 'Biblioteca Departamental', 64, 1, 'VIGENTE'),      -- 19 último cupo
  (1, 'Noche de Jazz', 'Jazz en vivo con invitados.',
   'Colombia', 'Valle del Cauca', 'Cali', 'Teatro Municipal', 100, 25, 'VIGENTE');            -- 20

INSERT INTO tarifa (id_evento, nombre, precio_cop, vigente)
VALUES
  (6,  'General',       45000, TRUE),
  (6,  'VIP',           90000, TRUE),
  (7,  'General',       30000, TRUE),
  (8,  'Entrada libre',     0, TRUE),
  (9,  'General',       12000, TRUE),
  (10, 'General',       60000, TRUE),
  (11, 'Entrada libre',     0, TRUE),
  (12, 'General',       35000, TRUE),
  (13, 'General',        8000, TRUE),
  (14, 'General',       25000, TRUE),
  (15, 'General',        5000, TRUE),
  (16, 'General',       70000, TRUE),
  (16, 'Preventa',      50000, FALSE), -- ya cerró: no cuenta para la tarifa mínima
  (17, 'General',       18000, TRUE),
  (18, 'General',        3000, TRUE),
  (19, 'General',       20000, TRUE),
  (20, 'General',       40000, TRUE);

INSERT INTO horario_evento (id_evento, tipo, fecha_inicio, fecha_fin)
VALUES
  (6,  'RANGO', pg_temp.en_bogota(1,  '19:00'), pg_temp.en_bogota(1,  '23:00')),
  (7,  'RANGO', pg_temp.en_bogota(2,  '18:00'), pg_temp.en_bogota(2,  '20:00')),
  (8,  'RANGO', pg_temp.en_bogota(3,  '10:00'), pg_temp.en_bogota(3,  '18:00')),
  (9,  'RANGO', pg_temp.en_bogota(4,  '17:00'), pg_temp.en_bogota(4,  '19:30')),
  (10, 'RANGO', pg_temp.en_bogota(5,  '09:00'), pg_temp.en_bogota(5,  '12:00')),
  (11, 'RANGO', pg_temp.en_bogota(6,  '06:00'), pg_temp.en_bogota(6,  '11:00')),
  (12, 'RANGO', pg_temp.en_bogota(7,  '20:00'), pg_temp.en_bogota(7,  '22:00')),
  (13, 'RANGO', pg_temp.en_bogota(8,  '10:00'), pg_temp.en_bogota(8,  '17:00')),
  (14, 'RANGO', pg_temp.en_bogota(9,  '19:00'), pg_temp.en_bogota(9,  '21:00')),
  (15, 'RANGO', pg_temp.en_bogota(10, '09:00'), pg_temp.en_bogota(10, '19:00')),
  (16, 'RANGO', pg_temp.en_bogota(11, '18:00'), pg_temp.en_bogota(11, '23:30')),
  (17, 'RANGO', pg_temp.en_bogota(12, '15:00'), pg_temp.en_bogota(12, '16:30')),
  (18, 'RANGO', pg_temp.en_bogota(13, '08:00'), pg_temp.en_bogota(13, '16:00')),
  (19, 'RANGO', pg_temp.en_bogota(14, '09:00'), pg_temp.en_bogota(14, '18:00')),
  (20, 'RANGO', pg_temp.en_bogota(15, '20:00'), pg_temp.en_bogota(15, '23:00'));

-- ---------------------------------------------------------------
-- Casos que NO deben mostrarse (id_evento 21–22), en Barranquilla
-- para no alterar los ejemplos de Bogotá, Medellín y Cali.
-- ---------------------------------------------------------------
INSERT INTO evento (id_organizador, titulo, descripcion, pais, departamento,
                    ciudad, direccion, capacidad_maxima, cupos_disponibles, estado)
VALUES
  (1, 'Muestra de Danza', 'Terminó ayer: el servicio lo excluye por vigencia.',
   'Colombia', 'Atlántico', 'Barranquilla', 'Teatro Amira de la Rosa', 100, 40, 'VIGENTE'), -- 21 vencido
  (1, 'Concierto Cancelado', 'Cancelado: el repositorio lo excluye por estado.',
   'Colombia', 'Atlántico', 'Barranquilla', 'Estadio Romelio Martínez', 200, 150, 'NO_VIGENTE'); -- 22 cancelado

INSERT INTO tarifa (id_evento, nombre, precio_cop, vigente)
VALUES
  (21, 'General', 20000, TRUE),
  (22, 'General', 30000, TRUE);

INSERT INTO horario_evento (id_evento, tipo, fecha_inicio, fecha_fin)
VALUES
  (21, 'RANGO', pg_temp.en_bogota(-1, '18:00'), pg_temp.en_bogota(-1, '20:00')),
  (22, 'RANGO', pg_temp.en_bogota(1,  '19:00'), pg_temp.en_bogota(1,  '22:00'));

-- ---------------------------------------------------------------
-- Horarios especiales (id_evento 23–28), en Bogotá (T-18):
-- nocturno, borde, varios días y recurrentes. Cuestan 45000 y tienen
-- cupo, pero NINGUNO se solapa con "hoy 18:00–22:00": en AC.1.1
-- (Bogotá, 50000, hoy 18:00–22:00) solo el filtro de horario los
-- excluye y el resultado sigue siendo E1 y E3. Al costar más de 40000
-- no cambian los ejemplos de C5 con presupuesto 30000 y 40000.
-- ---------------------------------------------------------------
INSERT INTO evento (id_organizador, titulo, descripcion, pais, departamento,
                    ciudad, direccion, capacidad_maxima, cupos_disponibles, estado)
VALUES
  (1, 'Fiesta Electrónica', 'Música electrónica hasta la madrugada.',
   'Colombia', 'Bogotá D.C.', 'Bogotá', 'Zona T', 300, 150, 'VIGENTE'),                 -- 23 nocturno
  (1, 'Charla de Ciencia', 'Divulgación científica para todo público.',
   'Colombia', 'Bogotá D.C.', 'Bogotá', 'Maloka', 80, 30, 'VIGENTE'),                   -- 24 termina a las 18:00
  (1, 'Festival de Cine', 'Dos días de proyecciones al aire libre.',
   'Colombia', 'Bogotá D.C.', 'Bogotá', 'Parque de los Novios', 500, 260, 'VIGENTE'),   -- 25 varios días
  (1, 'Club de Lectura', 'Encuentro semanal de lectores.',
   'Colombia', 'Bogotá D.C.', 'Bogotá', 'Biblioteca Luis Ángel Arango', 25, 10, 'VIGENTE'), -- 26 recurrente, tarde
  (1, 'Clase de Yoga', 'Clase semanal para principiantes.',
   'Colombia', 'Bogotá D.C.', 'Bogotá', 'Parque El Virrey', 30, 12, 'VIGENTE'),         -- 27 recurrente, otro día
  (1, 'Jazz de Medianoche', 'Sesión semanal de jazz improvisado.',
   'Colombia', 'Bogotá D.C.', 'Bogotá', 'Chapinero', 60, 20, 'VIGENTE');                -- 28 recurrente nocturno

INSERT INTO tarifa (id_evento, nombre, precio_cop, vigente)
VALUES
  (23, 'General', 45000, TRUE),
  (24, 'General', 45000, TRUE),
  (25, 'General', 45000, TRUE),
  (26, 'General', 45000, TRUE),
  (27, 'General', 45000, TRUE),
  (28, 'General', 45000, TRUE);

INSERT INTO horario_evento (id_evento, tipo, fecha_inicio, fecha_fin)
VALUES
  (23, 'RANGO', pg_temp.en_bogota(0, '22:00'), pg_temp.en_bogota(1, '04:00')), -- empieza justo a las 22:00
  (24, 'RANGO', pg_temp.en_bogota(0, '16:00'), pg_temp.en_bogota(0, '18:00')), -- termina justo a las 18:00
  (25, 'RANGO', pg_temp.en_bogota(1, '10:00'), pg_temp.en_bogota(2, '18:00')); -- de mañana a pasado mañana

INSERT INTO horario_evento (id_evento, tipo, dias_semana, hora_inicio, hora_fin, fecha_limite)
VALUES
  (26, 'RECURRENTE', ARRAY[pg_temp.dia_bogota(0)], '14:00', '16:00', pg_temp.fecha_bogota(30)), -- hoy, en la tarde
  (27, 'RECURRENTE', ARRAY[pg_temp.dia_bogota(1)], '19:00', '21:00', pg_temp.fecha_bogota(30)), -- solo el día de mañana
  (28, 'RECURRENTE', ARRAY[pg_temp.dia_bogota(0)], '23:00', '02:00', pg_temp.fecha_bogota(30)); -- cruza la medianoche

COMMIT;
