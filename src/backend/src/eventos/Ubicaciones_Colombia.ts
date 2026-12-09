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
