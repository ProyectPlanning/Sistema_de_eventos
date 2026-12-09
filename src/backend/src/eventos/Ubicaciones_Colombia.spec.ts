import {
  CIUDADES_PRINCIPALES,
  UBICACIONES,
  ciudadesPrincipalesDe,
  departamentoDeCiudad,
} from './Ubicaciones_Colombia';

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

  describe('ciudades principales por departamento', () => {
    it('cada departamento de la tabla tiene 1 o 2 ciudades principales', () => {
      expect(Object.keys(CIUDADES_PRINCIPALES).sort()).toEqual(
        Object.keys(UBICACIONES).sort(),
      );
      for (const ciudades of Object.values(CIUDADES_PRINCIPALES)) {
        expect(ciudades.length).toBeGreaterThanOrEqual(1);
        expect(ciudades.length).toBeLessThanOrEqual(2);
      }
    });

    it('cada ciudad principal está en la tabla y pertenece a su departamento', () => {
      for (const [departamento, ciudades] of Object.entries(
        CIUDADES_PRINCIPALES,
      )) {
        for (const ciudad of ciudades) {
          expect(departamentoDeCiudad(ciudad)).toBe(departamento);
        }
      }
    });

    it('busca el departamento sin distinguir mayúsculas, tildes ni puntuación', () => {
      expect(ciudadesPrincipalesDe('Antioquia')).toEqual(['Medellín', 'Bello']);
      expect(ciudadesPrincipalesDe('bogota dc')).toEqual(['Bogotá']);
      expect(ciudadesPrincipalesDe('ATLANTICO')).toEqual([
        'Barranquilla',
        'Soledad',
      ]);
      expect(ciudadesPrincipalesDe('Departamento Inventado')).toBeUndefined();
    });
  });
});