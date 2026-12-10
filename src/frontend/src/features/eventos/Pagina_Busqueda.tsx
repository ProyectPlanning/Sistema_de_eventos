import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { buscarEventos } from '../../api/Eventos_Api';
import type {
  ErrorCampo,
  FiltrosBusqueda,
  ResultadoConsultaDTO,
} from '../../api/Eventos_Api';
import {
  fechaHoraAIso,
  finNoPosteriorAlInicio,
  formatearPresupuestoEscrito,
  presupuestoSinSeparadores,
} from './Formato_Evento';
import CampoFechaHora from './Campo_Fecha_Hora';
import CampoSugerencias from './Campo_Sugerencias';
import {
  aclaracionFuenteCaida,
  avisoExternosCaidos,
  avisoFinNoPosterior,
  avisoLocalesCaidos,
  erroresSinCasilla,
  etiquetaDeCampo,
  mensajeListaVaciaConFuenteCaida,
  mensajeServicioNoDisponible,
  mensajesDeHorario,
  mensajesPorCampo,
  sugerenciaDeAjuste,
} from './Mensajes_Busqueda';
import TarjetaEvento from './Tarjeta_Evento';
import {
  DEPARTAMENTOS,
  PAISES,
  ciudadesSugeridas,
  nombreOficial,
} from './Ubicaciones_Colombia';
import './Pagina_Busqueda.css';

/** Fases de la búsqueda*/
type Estado =
  | { tipo: 'INICIAL' }
  | { tipo: 'CARGANDO' }
  | {
      tipo: 'RESULTADO';
      resultado: ResultadoConsultaDTO;
      filtros: FiltrosBusqueda;
    }
    // Se guardan los filtros de esa búsqueda para armar la sugerencia de "sin coincidencias", aunque después se cambie el formulario.
  | { tipo: 'FILTRO_INVALIDO'; errores: ErrorCampo[] }
  | { tipo: 'NO_DISPONIBLE' };

/** Pantalla de búsqueda (T-03): filtros y tarjetas con los eventos. */
export default function PaginaBusqueda() {
  const [pais, setPais] = useState('');
  // Arranca en "Todos los países" (vacío, no viaja en la query), así la primera búsqueda sin tocar nada es la consulta abierta del escenario 5 de REQ-01, Colombia se sigue pudiendo elegir.
  const [departamento, setDepartamento] = useState('');
  const [ciudad, setCiudad] = useState('');
  const [presupuesto, setPresupuesto] = useState('');
  const [horarioInicio, setHorarioInicio] = useState('');
  const [horarioFin, setHorarioFin] = useState('');
  // Aquí se guarda lo que entrega la casilla (AAAA-MM-DDTHH:mm), el ISO con -05:00 se arma al enviar.
  const [estado, setEstado] = useState<Estado>({ tipo: 'INICIAL' });
  const idPresupuesto = useId();

  const errores = estado.tipo === 'FILTRO_INVALIDO' ? estado.errores : [];
  const mensajes = mensajesPorCampo(errores);
  const erroresGenerales = erroresSinCasilla(errores);
  const erroresHorario = mensajesDeHorario(mensajes, horarioInicio, horarioFin);
  const finAntesDelInicio = finNoPosteriorAlInicio(horarioInicio, horarioFin);
  // El aviso es solo visual y no bloquea el envío, así la excepción a (fin ≤ inicio) también se puede ver con la respuesta real del backend.

  /** Cuando el usuario vuelve a escribir un campo con error, quita el error y devuelve el texto que tenía la casilla. */
  function quitarError(...campos: string[]) {
    // Recibe varios campos porque rangoHorario afecta a las dos casillas de horario, se quitan juntos porque dos setEstado seguidos se pisarían.
    if (estado.tipo !== 'FILTRO_INVALIDO') return;
    const restantes = estado.errores.filter(
      (error) => !campos.includes(error.campo),
    );
    setEstado(
      restantes.length > 0
        ? { tipo: 'FILTRO_INVALIDO', errores: restantes }
        : { tipo: 'INICIAL' },
    );
  }

  /** Vacía las dos casillas de horario de una vez y les quita el error del 400 que tuvieran, para que no quede un "rango incompleto" de la búsqueda anterior. */
  function quitarHorario() {
    setHorarioInicio('');
    setHorarioFin('');
    quitarError('horarioInicio', 'horarioFin', 'rangoHorario');
  }

  /** Lanza la búsqueda y traduce la respuesta de la API al estado de la pantalla. */
  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setEstado({ tipo: 'CARGANDO' });

    const filtros: FiltrosBusqueda = {
      pais,
      departamento: nombreOficial(DEPARTAMENTOS, departamento),
      // Se envía el nombre oficial (como en la BD) si lo escrito equivale a uno de la lista; si no, el texto libre.
      ciudad: nombreOficial(ciudadesSugeridas(departamento), ciudad),
      presupuestoMaximo: presupuestoSinSeparadores(presupuesto),
      // Sin separadores de 3 dígitos (D-11).
      horarioInicio: fechaHoraAIso(horarioInicio),
      horarioFin: fechaHoraAIso(horarioFin),
      // Los dos son opcionales, vacíos no viajan en la query (D-10).
    };

    const respuesta = await buscarEventos(filtros);

    if (respuesta.tipo === 'OK') {
      setEstado({ tipo: 'RESULTADO', resultado: respuesta.resultado, filtros });
    } else if (respuesta.tipo === 'FILTRO_INVALIDO') {
      setEstado({ tipo: 'FILTRO_INVALIDO', errores: respuesta.errores });
    } else {
      setEstado({ tipo: 'NO_DISPONIBLE' });
    }
  }

  return (
    <main className="busqueda">
      <h1>Buscador de eventos</h1>

      <form onSubmit={enviar} className="busqueda-formulario">
        <label>
          País
          {/* La opción vacía es la que deja buscar sin país, se elige con "Todos los países", sin ningún filtro la consulta es abierta (BR-03). */}
          <select value={pais} onChange={(e) => setPais(e.target.value)}>
            <option value="">Todos los países</option>
            {PAISES.map((nombre) => (
              <option key={nombre} value={nombre}>
                {nombre}
              </option>
            ))}
          </select>
        </label>
        {/* Departamento y Ciudad usan sugerencias propias que ignoran tildes, el texto sigue siendo libre (para usar StubCaido y demás). */}
        <CampoSugerencias
          etiqueta="Departamento"
          valor={departamento}
          alCambiar={(texto) => {
            setDepartamento(texto);
            quitarError('departamento');
          }}
          placeholder="Bogotá D.C."
          sugerencias={DEPARTAMENTOS}
          error={mensajes.departamento}
        />
        <CampoSugerencias
          etiqueta="Ciudad"
          valor={ciudad}
          alCambiar={(texto) => {
            setCiudad(texto);
            quitarError('ciudad');
          }}
          placeholder="Bogotá"
          sugerencias={ciudadesSugeridas(departamento)}
          // Se recalcula en cada tecla: cambia según el departamento escrito.
          error={mensajes.ciudad}
        />
        {/* El mensaje de error va entre la etiqueta y la casilla para que las casillas sigan alineadas entre sí aunque una tenga error. */}
        <div className="campo">
          <label htmlFor={`${idPresupuesto}-campo`}>
            Presupuesto máximo (COP)
          </label>
          {mensajes.presupuestoMaximo && (
            <span id={`${idPresupuesto}-error`} className="error-campo">
              {mensajes.presupuestoMaximo}
            </span>
          )}
          <input
            id={`${idPresupuesto}-campo`}
            value={presupuesto}
            onChange={(e) => {
              setPresupuesto(formatearPresupuestoEscrito(e.target.value));
              quitarError('presupuestoMaximo');
            }}
            inputMode="numeric"
            placeholder="50.000"
            aria-invalid={mensajes.presupuestoMaximo ? true : undefined}
            aria-describedby={
              mensajes.presupuestoMaximo ? `${idPresupuesto}-error` : undefined
            }
          />
        </div>
        {/* Las dos casillas van juntas en un fieldset con su título, así se lee como un solo filtro y ocupan toda la fila (antes "Fin del horario" caía sola en la segunda fila, al lado del botón). */}
        <fieldset className="horario">
          <legend>Horario (hora de Bogotá)</legend>
          {/* Horario (T-20): dos casillas de fecha y hora de Bogotá; si solo se llena una, el backend responde "rango incompleto" y el error sale en la casilla que falta. */}
          <CampoFechaHora
            etiqueta="Desde"
            valor={horarioInicio}
            alCambiar={(texto) => {
              setHorarioInicio(texto);
              quitarError('horarioInicio', 'rangoHorario');
            }}
            error={erroresHorario.inicio}
          />
          <CampoFechaHora
            etiqueta="Hasta"
            valor={horarioFin}
            alCambiar={(texto) => {
              setHorarioFin(texto);
              quitarError('horarioFin', 'rangoHorario');
            }}
            error={finAntesDelInicio ? avisoFinNoPosterior : erroresHorario.fin}
          />
          {/* El aviso local gana sobre el mensaje del 400 porque dice lo mismo pero con la pista del día siguiente. */}
          {/* Quitar horario borra las dos casillas juntas, no todos los navegadores traen un botón para limpiar la fecha, y se desactiva mientras no haya nada escrito. */}
          <button
            type="button"
            className="boton-secundario"
            onClick={quitarHorario}
            disabled={horarioInicio === '' && horarioFin === ''}
          >
            Quitar horario
          </button>
        </fieldset>
        <button type="submit" disabled={estado.tipo === 'CARGANDO'}>
          {estado.tipo === 'CARGANDO' ? 'Buscando...' : 'Buscar'}
        </button>
      </form>

      {/* Mensajes y resultados de la tabla de estados de D-15, con T-21 ya están todos: cargando, sin coincidencias, 400, 503 y las dos fuentes caídas. */}
      <section aria-live="polite" aria-busy={estado.tipo === 'CARGANDO'}>
        {estado.tipo === 'CARGANDO' && (
          <p className="mensaje-cargando">
            <span className="indicador-carga" aria-hidden="true" />
            Buscando eventos...
          </p>
        )}

        {/* Excepción d (503): solo el mensaje de servicio no disponible, no sale "sin coincidencias" porque la falta de resultados es del sistema y no de los filtros. */}
        {estado.tipo === 'NO_DISPONIBLE' && (
          <p role="alert" className="mensaje-error">
            {mensajeServicioNoDisponible}
          </p>
        )}

        {/* Excepción a (400): cada error sale en su campo, aquí solo el resumen y los errores que no tienen casilla. */}
        {estado.tipo === 'FILTRO_INVALIDO' && (
          <div role="alert" className="mensaje-error">
            <p>Corrige los filtros indicados para poder buscar.</p>
            {erroresGenerales.length > 0 && (
              <ul>
                {erroresGenerales.map((error) => (
                  <li key={`${error.campo}-${error.motivo}`}>
                    {etiquetaDeCampo(error.campo)}: {error.motivo}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Excepción b: si fallaron los externos igual muestra los locales, con el aviso de que puede faltar información. */}
        {estado.tipo === 'RESULTADO' &&
          !estado.resultado.externosDisponibles && (
            <p className="aviso-fuente">{avisoExternosCaidos}</p>
          )}

        {/* Excepción c: si falló la base de datos local igual muestra los externos, con el aviso de que faltan los eventos del catálogo propio. */}
        {estado.tipo === 'RESULTADO' &&
          !estado.resultado.localesDisponibles && (
            <p className="aviso-fuente">{avisoLocalesCaidos}</p>
          )}

        {/* "Sin coincidencias" solo si ambas fuentes respondieron. */}
        {estado.tipo === 'RESULTADO' &&
          estado.resultado.eventos.length === 0 &&
          estado.resultado.localesDisponibles &&
          estado.resultado.externosDisponibles && (
            <div className="sin-coincidencias">
              <p>No se encontraron eventos que cumplan todos los criterios</p>
              <p>{sugerenciaDeAjuste(estado.filtros)}</p>
            </div>
          )}


        {/* Lista vacía con una fuente caída, no se dice "sin coincidencias" a secas porque lo que busca puede estar en la fuente que no respondió, se mantiene la sugerencia y se aclara que faltaron eventos (flujo alternativo de REQ-01). */}
        {estado.tipo === 'RESULTADO' &&
          estado.resultado.eventos.length === 0 &&
          (!estado.resultado.localesDisponibles ||
            !estado.resultado.externosDisponibles) && (
            <div className="sin-coincidencias">
              <p>{mensajeListaVaciaConFuenteCaida}</p>
              <p>{sugerenciaDeAjuste(estado.filtros)}</p>
              <p>{aclaracionFuenteCaida}</p>
            </div>
          )}

        {estado.tipo === 'RESULTADO' && (
          <div className="lista-eventos">
            {estado.resultado.eventos.map((evento) => (
              <TarjetaEvento key={evento.id} evento={evento} />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
