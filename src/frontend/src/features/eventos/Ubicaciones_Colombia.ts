/** Países del selector; por ahora solo Colombia (decisión del líder). */
export const PAISES = ['Colombia'];

/** Departamentos y sus ciudades principales, escritos igual que en la BD (T-09) y en el stub. */
export const UBICACIONES: Record<string, string[]> = {
  Amazonas: ['Leticia', 'Puerto Nariño'],
  Antioquia: [
    'Apartadó',
    'Bello',
    'Envigado',
    'Itagüí',
    'Medellín',
    'Rionegro',
    'Sabaneta',
    'Turbo',
  ],
  Arauca: ['Arauca', 'Arauquita', 'Saravena', 'Tame'],
  Atlántico: [
    'Baranoa',
    'Barranquilla',
    'Malambo',
    'Puerto Colombia',
    'Sabanalarga',
    'Soledad',
  ],
  'Bogotá D.C.': ['Bogotá'],
  Bolívar: [
    'Cartagena',
    'El Carmen de Bolívar',
    'Magangué',
    'Mompós',
    'Turbaco',
  ],
  Boyacá: [
    'Chiquinquirá',
    'Duitama',
    'Paipa',
    'Sogamoso',
    'Tunja',
    'Villa de Leyva',
  ],
  Caldas: ['Chinchiná', 'La Dorada', 'Manizales', 'Villamaría'],
  Caquetá: ['Florencia', 'San Vicente del Caguán'],
  Casanare: ['Aguazul', 'Paz de Ariporo', 'Villanueva', 'Yopal'],
  Cauca: ['Popayán', 'Puerto Tejada', 'Santander de Quilichao'],
  Cesar: ['Aguachica', 'Bosconia', 'Valledupar'],
  Chocó: ['Istmina', 'Quibdó', 'Tadó'],
  Córdoba: ['Cereté', 'Lorica', 'Montelíbano', 'Montería', 'Sahagún'],
  Cundinamarca: [
    'Cajicá',
    'Chía',
    'Facatativá',
    'Fusagasugá',
    'Girardot',
    'Madrid',
    'Mosquera',
    'Soacha',
    'Zipaquirá',
  ],
  Guainía: ['Inírida'],
  Guaviare: ['San José del Guaviare'],
  Huila: ['Garzón', 'La Plata', 'Neiva', 'Pitalito'],
  'La Guajira': ['Fonseca', 'Maicao', 'Riohacha', 'Uribia'],
  Magdalena: ['Ciénaga', 'Fundación', 'Santa Marta'],
  Meta: ['Acacías', 'Granada', 'Puerto López', 'Villavicencio'],
  Nariño: ['Ipiales', 'Pasto', 'Tumaco', 'Túquerres'],
  'Norte de Santander': ['Cúcuta', 'Ocaña', 'Pamplona', 'Villa del Rosario'],
  Putumayo: ['Mocoa', 'Orito', 'Puerto Asís'],
  Quindío: ['Armenia', 'Calarcá', 'La Tebaida', 'Montenegro', 'Salento'],
  Risaralda: ['Dosquebradas', 'Pereira', 'Santa Rosa de Cabal'],
  'San Andrés y Providencia': ['Providencia', 'San Andrés'],
  Santander: [
    'Barrancabermeja',
    'Bucaramanga',
    'Floridablanca',
    'Girón',
    'Piedecuesta',
    'San Gil',
    'Socorro',
  ],
  Sucre: ['Corozal', 'Sampués', 'Sincelejo'],
  Tolima: ['Chaparral', 'Espinal', 'Honda', 'Ibagué', 'Melgar'],
  'Valle del Cauca': [
    'Buenaventura',
    'Buga',
    'Cali',
    'Cartago',
    'Jamundí',
    'Palmira',
    'Tuluá',
    'Yumbo',
  ],
  Vaupés: ['Mitú'],
  Vichada: ['Puerto Carreño'],
};


export const DEPARTAMENTOS = Object.keys(UBICACIONES);
	// Los departamentos son las llaves de la tabla, la tabla está en orden alfabético.
const todasLasCiudades = [...new Set(Object.values(UBICACIONES).flat())].sort(
  (a, b) => a.localeCompare(b, 'es'),
);
  // Para mostrar todas las ciudades cuando no hay Departamento.

/** Pasa a minúsculas y quita tildes, puntos, comas y espacios de sobra para comparar sin importar cómo se escribió. */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.,]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Filtra las sugerencias por lo escrito sin importar mayúsculas, tildes ni puntos
    las que empiezan por el texto van primero que las que lo contenen. **/
export function filtrarSugerencias(opciones: string[], texto: string): string[] {
  const buscado = normalizar(texto);
  if (buscado === '') return opciones;
  const empiezan = opciones.filter((nombre) =>
    normalizar(nombre).startsWith(buscado),
  );
  const contienen = opciones.filter((nombre) => {
    const normalizado = normalizar(nombre);
    return !normalizado.startsWith(buscado) && normalizado.includes(buscado);
  });
  return [...empiezan, ...contienen];
}

/** Sugiere ciudades del departamento escogido o todas las ciudades si el texto no coincide o no hay nada. */
export function ciudadesSugeridas(departamento: string): string[] {
  const buscado = normalizar(departamento);
  const elegido = DEPARTAMENTOS.find((nombre) => normalizar(nombre) === buscado);
  return elegido ? UBICACIONES[elegido] : todasLasCiudades;
}

/** Si el texto equivale a una opción de la lista, devuelve su nombre oficial ( de la BD); si no, el texto como esté. */
export function nombreOficial(opciones: string[], texto: string): string {
  const buscado = normalizar(texto);
  return opciones.find((nombre) => normalizar(nombre) === buscado) ?? texto;
}
