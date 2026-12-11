import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Calendar } from './calendar';

describe('Calendar', () => {
  it('muestra la versión vigente en cada fecha del horario semanal', () => {
    TestBed.configureTestingModule({ imports: [Calendar], providers: [provideHttpClient(), provideRouter([])] });
    const calendar = TestBed.createComponent(Calendar).componentInstance;
    const currentMonday = calendar.roomWeek[0].date;
    calendar.weekOffset = -1;
    const previousMonday = calendar.roomWeek[0].date;
    const base = { classroomId: 'room', subject: 'Matemática', teacherName: 'Docente', dayOfWeek: 1 };
    calendar.schedules.set([
      { ...base, id: 'previous', startTime: '08:00', endTime: '09:00', validFrom: previousMonday, validUntil: currentMonday },
      { ...base, id: 'current', startTime: '09:00', endTime: '10:00', validFrom: currentMonday, validUntil: '9999-12-31' }
    ]);
    expect(calendar.roomWeek[0].entries.map(item => item.id)).toEqual(['previous']);
    calendar.weekOffset = 0;
    expect(calendar.roomWeek[0].entries.map(item => item.id)).toEqual(['current']);
    calendar.weekOffset = -2;
    expect(calendar.roomWeek[0].entries).toEqual([]);
  });
  it('abre la semana para docentes, tutores y alumnos y restringe la edición', () => {
    const previous = sessionStorage.getItem('current_user_role');
    try {
      TestBed.configureTestingModule({ imports: [Calendar], providers: [provideHttpClient(), provideRouter([])] });
      for (const role of ['TEACHER','TUTOR','STUDENT']) {
        sessionStorage.setItem('current_user_role',role);
        const page=TestBed.createComponent(Calendar).componentInstance;
        expect(page.section).toBe('rooms');
        expect(page.roomView).toBe('week');
        expect(page.canEdit).toBe(false);
      }
    } finally {
      if(previous===null) sessionStorage.removeItem('current_user_role');
      else sessionStorage.setItem('current_user_role',previous);
    }
  });
  it('filtra al docente por materia y descarta la selección anterior',()=>{
    TestBed.configureTestingModule({imports:[Calendar],providers:[provideHttpClient(),provideRouter([])]});
    const page=TestBed.createComponent(Calendar).componentInstance;
    page.lessonOptions.set([
      {subjectId:'a',subject:'Arte',teacherId:'1',teacherName:'Ana'},
      {subjectId:'b',subject:'Lengua',teacherId:'2',teacherName:'Beto'},
      {subjectId:'b',subject:'Lengua',teacherId:'3',teacherName:'Ceci'}
    ]);
    page.subjectChoice.setValue('a');page.changeSubject();
    expect(page.teacherChoice.value).toBe('1');
    page.subjectChoice.setValue('b');page.changeSubject();
    expect(page.teacherChoice.value).toBe('');
    expect(page.lessonChoice.invalid).toBe(true);
    expect(page.availableTeachers.map(t=>t.teacherId)).toEqual(['2','3']);
    page.teacherChoice.setValue('3');page.changeTeacher();
    expect(page.teacherName.value).toBe('Ceci');
  });
});

