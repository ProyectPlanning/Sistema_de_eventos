	/** Datos de la casilla; `sugerencias` es la lista completa y aquí se filtra según lo que escribe el usuario. */
import { useId, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { filtrarSugerencias } from './Ubicaciones_Colombia';

interface Props {
  etiqueta: string;
  valor: string;
  alCambiar: (valor: string) => void;
  placeholder: string;
  sugerencias: string[];
  error?: string;
  // Mensaje del 400 para este campo, si no hay, la casilla se ve normal.
}

/** Casilla con lista de sugerencias que ignora mayúsculas y tildes. */
export default function CampoSugerencias({
  etiqueta,
  valor,
  alCambiar,
  placeholder,
  sugerencias,
  error,
}: Props) {
  const id = useId();
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(-1);

  const coincidencias = filtrarSugerencias(sugerencias, valor);
  const visible = abierto && coincidencias.length > 0;
  const indiceActivo = activo < coincidencias.length ? activo : -1;

  
  function elegir(nombre: string) {
    alCambiar(nombre);
    setAbierto(false);
    setActivo(-1);
  }
  // Al elegir una opción se escribe el nombre exacto y se cierra la lista.
  

  /** Flechas para moverse en la lista, Enter para elegir y Esc para cerrar. */
  function alPulsarTecla(evento: KeyboardEvent<HTMLInputElement>) {
    if (evento.key === 'ArrowDown') {
      evento.preventDefault();
      setAbierto(true);
      setActivo(Math.min(indiceActivo + 1, coincidencias.length - 1));
    } else if (evento.key === 'ArrowUp') {
      evento.preventDefault();
      setActivo(Math.max(indiceActivo - 1, 0));
    } else if (evento.key === 'Enter' && visible && indiceActivo >= 0) {
      evento.preventDefault();
      elegir(coincidencias[indiceActivo]);
      // Enter con una opción resaltada la elige; sin opción resaltada el formulario se envía como siempre.
    } else if (evento.key === 'Escape') {
      setAbierto(false);
      setActivo(-1);
    }
  }

  return (
    <div className="campo">
      <label htmlFor={`${id}-campo`}>{etiqueta}</label>
      {error && (
        <span id={`${id}-error`} className="error-campo">
          {error}
        </span>
      )}
      <div className="sugerencias">
        <input
          id={`${id}-campo`}
          value={valor}
          onChange={(e) => {
            alCambiar(e.target.value);
            setAbierto(true);
            setActivo(-1);
          }}
          onFocus={() => setAbierto(true)}
          onClick={() => setAbierto(true)}
          onBlur={() => setAbierto(false)}
          	// Al salir del campo se cierra la lista.
          onKeyDown={alPulsarTecla}
          placeholder={placeholder}
          autoComplete="off"
          role="combobox"
          aria-expanded={visible}
          aria-controls={`${id}-lista`}
          aria-autocomplete="list"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          aria-activedescendant={
            visible && indiceActivo >= 0 ? `${id}-${indiceActivo}` : undefined
          }
        />
        {visible && (
          <ul id={`${id}-lista`} role="listbox" className="sugerencias-lista">
            {coincidencias.map((nombre, indice) => (
              <li
                key={nombre}
                id={`${id}-${indice}`}
                role="option"
                aria-selected={indice === indiceActivo}
                ref={(elemento) => {
                  if (indice === indiceActivo) {
                    elemento?.scrollIntoView?.({ block: 'nearest' });
                  }
                }}
                
                onMouseDown={(evento) => {
                  evento.preventDefault();
                  elegir(nombre);
                  	// Se usa mouseDown (no con click) para que el campo no pierda el foco y cierre la lista antes.
                }}
              >
                {nombre}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
