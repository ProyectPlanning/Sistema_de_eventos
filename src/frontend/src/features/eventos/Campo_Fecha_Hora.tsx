import { useId } from 'react';

interface Props {
  etiqueta: string;
  valor: string;
  alCambiar: (valor: string) => void;
  error?: string;
}

/** Casilla de fecha y hora con el mismo molde de CampoSugerencias con etiqueta, mensaje de error entre la etiqueta y la casilla, y aria-invalid. */
export default function CampoFechaHora({
  etiqueta,
  valor,
  alCambiar,
  error,
}: Props) {
  const id = useId();

  return (
    <div className="campo">
      <label htmlFor={`${id}-campo`}>{etiqueta}</label>
      {error && (
        <span id={`${id}-error`} className="error-campo">
          {error}
        </span>
      )}
      <input
        id={`${id}-campo`}
        type="datetime-local"
        // Sin atributo min a propósito, el navegador bloquearía el envío con su propio globo y nunca llegaría el 400 de la excepción a.
        value={valor}
        onChange={(e) => alCambiar(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
      />
    </div>
  );
}
