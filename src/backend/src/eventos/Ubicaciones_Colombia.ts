/**
 * Departamentos de Colombia y sus ciudades principales.
 *
 * COPIA de la tabla UBICACIONES del frontend (Ubicaciones_Colombia.ts, la de los selectores de
 * zona): los nombres están escritos igual que en la BD (T-09) y en el filtro que envía el
 * frontend. SerpApi solo informa la ciudad ("Bogotá, Colombia"), así que el adaptador de
 * eventos externos usa esta tabla para asignarle el departamento a cada evento.
 *
 * Si se cambia la lista del frontend, hay que actualizar también esta (son paquetes separados).
 */
export const UBICACIONES: Readonly<Record<string, readonly string[]>> = {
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

/** Minúsculas, sin tildes, sin puntos ni comas y con espacios simples (igual que el frontend). */
function normalizarNombre(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.,]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const departamentoPorCiudad = new Map<string, string>(
  Object.entries(UBICACIONES).flatMap(([departamento, ciudades]) =>
    ciudades.map((ciudad): [string, string] => [
      normalizarNombre(ciudad),
      departamento,
    ]),
  ),
);

/**
 * Departamento de una ciudad, con su nombre oficial ("Bogotá D.C.", "Antioquia"...), o
 * undefined si la ciudad no está en la tabla. No distingue mayúsculas ni tildes.
 */
export function departamentoDeCiudad(ciudad: string): string | undefined {
  return departamentoPorCiudad.get(normalizarNombre(ciudad));
}

/**
 * Ciudades que se consultan en SerpApi cuando el filtro trae solo el departamento: la capital
 * (o la ciudad más grande) y la siguiente más poblada de la tabla. Google Events responde de
 * forma inestable con nombres de departamento ("Atlántico, Colombia" a veces no trae nada) y
 * estable con nombres de ciudad, así que nunca se le pasa el departamento.
 * Todas deben existir en UBICACIONES (lo verifica Ubicaciones_Colombia.spec.ts).
 */
export const CIUDADES_PRINCIPALES: Readonly<Record<string, readonly string[]>> =
  {
    Amazonas: ['Leticia', 'Puerto Nariño'],
    Antioquia: ['Medellín', 'Bello'],
    Arauca: ['Arauca', 'Saravena'],
    Atlántico: ['Barranquilla', 'Soledad'],
    'Bogotá D.C.': ['Bogotá'],
    Bolívar: ['Cartagena', 'Magangué'],
    Boyacá: ['Tunja', 'Duitama'],
    Caldas: ['Manizales', 'La Dorada'],
    Caquetá: ['Florencia', 'San Vicente del Caguán'],
    Casanare: ['Yopal', 'Aguazul'],
    Cauca: ['Popayán', 'Santander de Quilichao'],
    Cesar: ['Valledupar', 'Aguachica'],
    Chocó: ['Quibdó', 'Istmina'],
    Córdoba: ['Montería', 'Lorica'],
    // Su capital (Bogotá) es otro departamento en la tabla: se usan las dos ciudades más grandes.
    Cundinamarca: ['Soacha', 'Zipaquirá'],
    Guainía: ['Inírida'],
    Guaviare: ['San José del Guaviare'],
    Huila: ['Neiva', 'Pitalito'],
    'La Guajira': ['Riohacha', 'Maicao'],
    Magdalena: ['Santa Marta', 'Ciénaga'],
    Meta: ['Villavicencio', 'Acacías'],
    Nariño: ['Pasto', 'Tumaco'],
    'Norte de Santander': ['Cúcuta', 'Ocaña'],
    Putumayo: ['Mocoa', 'Puerto Asís'],
    Quindío: ['Armenia', 'Calarcá'],
    Risaralda: ['Pereira', 'Dosquebradas'],
    'San Andrés y Providencia': ['San Andrés'],
    Santander: ['Bucaramanga', 'Floridablanca'],
    Sucre: ['Sincelejo', 'Corozal'],
    Tolima: ['Ibagué', 'Espinal'],
    'Valle del Cauca': ['Cali', 'Palmira'],
    Vaupés: ['Mitú'],
    Vichada: ['Puerto Carreño'],
  };

const ciudadesPorDepartamento = new Map<string, readonly string[]>(
  Object.entries(CIUDADES_PRINCIPALES).map(([departamento, ciudades]) => [
    normalizarNombre(departamento),
    ciudades,
  ]),
);

/**
 * Ciudades principales de un departamento, o undefined si no está en la tabla.
 * No distingue mayúsculas, tildes ni puntuación ("bogota dc" → ['Bogotá']).
 */
export function ciudadesPrincipalesDe(
  departamento: string,
): readonly string[] | undefined {
  return ciudadesPorDepartamento.get(normalizarNombre(departamento));
}