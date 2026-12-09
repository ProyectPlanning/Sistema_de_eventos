import { UBICACIONES, departamentoDeCiudad } from './Ubicaciones_Colombia';

describe('Ubicaciones_Colombia (copia de la tabla del frontend)', () => {
  it('devuelve el nombre oficial del departamento de una ciudad', () => {
    expect(departamentoDeCiudad('Bogotá')).toBe('Bogotá D.C.');
    expect(departamentoDeCiudad('Medellín')).toBe('Antioquia');
    expect(departamentoDeCiudad('Santa Rosa de Cabal')).toBe('Risaralda');
    expect(departamentoDeCiudad('Itagüí')).toBe('Antioquia');
  });

  it('no distingue mayúsculas, tildes, puntuación ni espacios de más', () => {
    expect(departamentoDeCiudad('  MEDELLIN ')).toBe('Antioquia');
    expect(departamentoDeCiudad('itagui')).toBe('Antioquia');
    expect(departamentoDeCiudad('Villa   de  Leyva')).toBe('Boyacá');
  });

  it('devuelve undefined si la ciudad no está en la tabla', () => {
    expect(departamentoDeCiudad('Pueblo Inventado')).toBeUndefined();
    expect(departamentoDeCiudad('')).toBeUndefined();
  });

  it('ninguna ciudad aparece en dos departamentos (sería ambiguo)', () => {
    const ciudades = Object.values(UBICACIONES).flat();
    expect(new Set(ciudades).size).toBe(ciudades.length);
  });

  it('cada ciudad de la tabla resuelve a su departamento', () => {
    for (const [departamento, ciudades] of Object.entries(UBICACIONES)) {
      for (const ciudad of ciudades) {
        expect(departamentoDeCiudad(ciudad)).toBe(departamento);
      }
    }
  });
});
