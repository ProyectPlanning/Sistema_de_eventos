import { useState } from 'react';
import type { FormEvent } from 'react';
import { buscarEventos } from '../../api/Eventos_Api';
import type { ErrorCampo, ResultadoConsultaDTO } from '../../api/Eventos_Api';
import {
  formatearPresupuestoEscrito,
  presupuestoSinSeparadores,
} from './Formato_Evento';
import TarjetaEvento from './Tarjeta_Evento';
import './Pagina_Busqueda.css';

/** Fases de la búsqueda*/
type Estado =
  | { tipo: 'INICIAL' }
  | { tipo: 'CARGANDO' }
  | { tipo: 'RESULTADO'; resultado: ResultadoConsultaDTO }
  | { tipo: 'FILTRO_INVALIDO'; errores: ErrorCampo[] }
  | { tipo: 'NO_DISPONIBLE' };

/** Pantalla de búsqueda (T-03): filtros y tarjetas con los eventos. */
export default function PaginaBusqueda() {
  const [pais, setPais] = useState('');
  const [departamento, setDepartamento] = useState('');
  const [ciudad, setCiudad] = useState('');
  const [presupuesto, setPresupuesto] = useState('');
  const [estado, setEstado] = useState<Estado>({ tipo: 'INICIAL' });

  /** Lanza la búsqueda y traduce la respuesta de la API al estado de la pantalla. */
  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setEstado({ tipo: 'CARGANDO' });

    const respuesta = await buscarEventos({
      pais,
      departamento,
      ciudad,
      presupuestoMaximo: presupuestoSinSeparadores(presupuesto),
      // Sin separadores de 3 dígitos (D-11).
    });

    if (respuesta.tipo === 'OK') {
      setEstado({ tipo: 'RESULTADO', resultado: respuesta.resultado });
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
          <input
            value={pais}
            onChange={(e) => setPais(e.target.value)}
            placeholder="Colombia"
          />
        </label>
        <label>
          Departamento
          <input
            value={departamento}
            onChange={(e) => setDepartamento(e.target.value)}
            placeholder="Bogotá D.C."
          />
        </label>
        <label>
          Ciudad
          <input
            value={ciudad}
            onChange={(e) => setCiudad(e.target.value)}
            placeholder="Bogotá"
          />
        </label>
        <label>
          Presupuesto máximo (COP)
          <input
            value={presupuesto}
            onChange={(e) =>
              setPresupuesto(formatearPresupuestoEscrito(e.target.value))
            }
            inputMode="numeric"
            placeholder="50.000"
          />
        </label>
        <button type="submit" disabled={estado.tipo === 'CARGANDO'}>
          {estado.tipo === 'CARGANDO' ? 'Buscando...' : 'Buscar'}
        </button>
      </form>

      <section aria-live="polite">
        {/* Mensajes y resultados de la tabla de estados del D-15; T-04 y T-21 completan los avisos. */}
        {estado.tipo === 'NO_DISPONIBLE' && (
          <p role="alert" className="mensaje-error">
            La búsqueda no está disponible, intenta más tarde
          </p>
        )}

        {estado.tipo === 'FILTRO_INVALIDO' && (
          <ul role="alert" className="mensaje-error">
            {estado.errores.map((error) => (
              <li key={`${error.campo}-${error.motivo}`}>
                {error.campo}: {error.motivo}
              </li>
            ))}
          </ul>
        )}

        {/* "Sin coincidencias" solo si ambas fuentes respondieron. */}
        {estado.tipo === 'RESULTADO' &&
          estado.resultado.eventos.length === 0 &&
          estado.resultado.localesDisponibles &&
          estado.resultado.externosDisponibles && (
            <p>No se encontraron eventos que cumplan todos los criterios</p>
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
