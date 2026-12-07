import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { buscarEventos } from '../../api/Eventos_Api';
import type {
  ErrorCampo,
  FiltrosBusqueda,
  ResultadoConsultaDTO,
} from '../../api/Eventos_Api';
import {
  formatearPresupuestoEscrito,
  presupuestoSinSeparadores,
} from './Formato_Evento';
import CampoSugerencias from './Campo_Sugerencias';
import {
  erroresSinCasilla,
  etiquetaDeCampo,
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
  const [pais, setPais] = useState(PAISES[0]);
  // Colombia viene elegido desde el inicio porque es la única opción por ahora.
  const [departamento, setDepartamento] = useState('');
  const [ciudad, setCiudad] = useState('');
  const [presupuesto, setPresupuesto] = useState('');
  const [estado, setEstado] = useState<Estado>({ tipo: 'INICIAL' });
  const idPresupuesto = useId();

  const errores = estado.tipo === 'FILTRO_INVALIDO' ? estado.errores : [];
  const mensajes = mensajesPorCampo(errores);
  const erroresGenerales = erroresSinCasilla(errores);

  /** Cuando el usuario vuelve a escribir un campo con error, quita el error y devuelve el texto que tenía la casilla. */
  function quitarError(campo: string) {
    if (estado.tipo !== 'FILTRO_INVALIDO') return;
    const restantes = estado.errores.filter((error) => error.campo !== campo);
    setEstado(
      restantes.length > 0
        ? { tipo: 'FILTRO_INVALIDO', errores: restantes }
        : { tipo: 'INICIAL' },
    );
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
          <select value={pais} onChange={(e) => setPais(e.target.value)}>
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
        {/* El mensaje de error va entre la etiqueta y la casilla para que las casillas sigan alineadas con el botón aunque una tenga error. */}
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
        <button type="submit" disabled={estado.tipo === 'CARGANDO'}>
          {estado.tipo === 'CARGANDO' ? 'Buscando...' : 'Buscar'}
        </button>
      </form>

      <section aria-live="polite" aria-busy={estado.tipo === 'CARGANDO'}>
        {/* Mensajes y resultados de la tabla de estados de D-15, T-21 completa lo que falta (locales caídos y lista vacía con una fuente caída). */}
        {estado.tipo === 'CARGANDO' && (
          <p className="mensaje-cargando">
            <span className="indicador-carga" aria-hidden="true" />
            Buscando eventos...
          </p>
        )}

        {estado.tipo === 'NO_DISPONIBLE' && (
          <p role="alert" className="mensaje-error">
            La búsqueda no está disponible, intenta más tarde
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
            <p className="aviso-fuente">
              Los eventos externos no pudieron cargarse por el momento, 
              los resultados pueden estar incompletos.
            </p>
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
