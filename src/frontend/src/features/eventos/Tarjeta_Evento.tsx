import type { EventoDTO } from '../../api/Eventos_Api';
import {
  formatearHorario,
  formatearPrecio,
  urlOficialSegura,
} from './Formato_Evento';

interface Props {
  evento: EventoDTO;
}

/** Tarjeta de evento con título, descripción, lugar, fecha, precio y enlace oficial (si hay enlace). */
export default function TarjetaEvento({ evento }: Props) {
  const urlOficial = urlOficialSegura(evento.urlOficial);
  const ubicacion = [evento.direccion, evento.ciudad, evento.departamento]
    .filter(Boolean)
    .join(', ');

  return (
    <article className="tarjeta-evento">
      {/* Etiqueta de eventos externos: información no verificada. */}
      {evento.origen === 'EXTERNO' && (
        <span className="etiqueta-externa">
          Información externa - no verificada
        </span>
      )}
      <h2>{evento.titulo}</h2>
      <p>{evento.descripcion}</p>
      <dl>
        <dt>Dónde</dt>
        <dd>{ubicacion}</dd>
        <dt>Cuándo</dt>
        <dd>{formatearHorario(evento.horario)}</dd>
        <dt>Precio</dt>
        <dd>{formatearPrecio(evento.tarifaMinimaCop)}</dd>
      </dl>
      {urlOficial && (
        <a href={urlOficial} target="_blank" rel="noopener noreferrer">
          Enlace oficial
        </a>
      )}
    </article>
  );
}
