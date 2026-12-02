import { highSchool } from './high-school/high-school';
import { primarySchool } from './primary-school/primary-school';

export function hasClassroomForum(level: string | null): boolean {
  return level === 'PRIMARIA' || level === 'SECUNDARIA';
}

const kindergarten = {
  name: 'Nivel Inicial / Jardín',
  initialAge: 3,
  defaultClassroomsLabel: 'Cargar Maternal, 1ª, 2ª y 3ª sección'
};

export function schoolLevel(level: string | null | undefined) {
  switch (level) {
    case 'PRIMARIA': return primarySchool;
    case 'SECUNDARIA': return highSchool;
    case 'JARDIN': return kindergarten;
    default: return {
      ...kindergarten,
      name: 'Nivel educativo',
      defaultClassroomsLabel: 'Cargar aulas predeterminadas del nivel'
    };
  }
}
