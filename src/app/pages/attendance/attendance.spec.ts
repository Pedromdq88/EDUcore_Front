import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Attendance } from './attendance';
import { schoolDate } from '../../utils/school-date';

describe('Attendance', () => {
  it('guarda una media falta y completa los presentes pendientes', () => {
    const previous = sessionStorage.getItem('current_user_role');
    sessionStorage.setItem('current_user_role', 'PRECEPTOR');
    try {
      TestBed.configureTestingModule({
        imports: [Attendance], providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
      });
      const fixture = TestBed.createComponent(Attendance);
      const http = TestBed.inject(HttpTestingController);
      const date = schoolDate();
      const policy = { limitUnits: 40, countExcused: false };
      const month = { savedDates: [], closedDates: [], students: [], marks: [], totals: {}, totalUnits: 0, excusedUnits: 0, policy };
      fixture.detectChanges();
      http.expectOne('/api/v1/attendance').flush({
        year: Number(date.slice(0, 4)), rooms: [{ id: 'room', name: '1° Grado', shift: 'MANANA' }], policy
      });
      http.expectOne(r => r.url === '/api/v1/attendance/month').flush(month);

      const ui = fixture.componentInstance;
      ui.openDay(date);
      http.expectOne(r => r.url === '/api/v1/attendance/day' && r.method === 'GET').flush({
        revision: 0, students: [{ id: 'student-a', name: 'Ana' }, { id: 'student-b', name: 'Bruno' }], marks: [],
        registeredElsewhere: [{ id: 'transferred', name: 'Carla' }]
      });
      fixture.detectChanges();
      const page: HTMLElement = fixture.nativeElement;
      expect(page.textContent).toContain('Ya tienen asistencia en otro curso');
      expect(page.textContent).toContain('Carla');
      page.querySelector<HTMLButtonElement>('.student-row button[data-units="1"]')?.click();
      page.querySelector<HTMLButtonElement>('.present-all')?.click();
      page.querySelector<HTMLButtonElement>('.save-list button')?.click();
      const saved = http.expectOne(r => r.url === '/api/v1/attendance/day' && r.method === 'PUT');
      expect(saved.request.body).toEqual({ revision: 0, marks: [
        { studentId: 'student-a', units: 1, excused: false }, { studentId: 'student-b', units: 0, excused: false }
      ] });
      saved.flush({});
      http.expectOne(r => r.url === '/api/v1/attendance/month').flush({ ...month, savedDates: [date] });
      fixture.detectChanges();
      expect(page.textContent).toContain('Asistencia guardada.');
      http.verify();
    } finally {
      if (previous === null) sessionStorage.removeItem('current_user_role');
      else sessionStorage.setItem('current_user_role', previous);
    }
  });
});
