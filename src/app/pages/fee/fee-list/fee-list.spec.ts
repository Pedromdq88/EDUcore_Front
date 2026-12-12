import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FeeList } from './fee-list';
describe('FeeList', () => {
  let component: FeeList;
  let fixture: ComponentFixture<FeeList>;
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FeeList],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
    })
      .compileComponents();
    fixture = TestBed.createComponent(FeeList);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });
  it('should create', () => {
    expect(component).toBeTruthy();
  });
  it('muestra los correos al recibirlos en la lista, sin abrir la ficha de un alumno', async () => {
    const http = TestBed.inject(HttpTestingController);
    const page: HTMLElement = fixture.nativeElement;
    const contacts = http.expectOne('/api/v1/institutions/settings/emails');
    expect(page.textContent).toContain('Cargando correos institucionales');
    expect(page.textContent).not.toContain('Sin configurar');
    contacts.flush({ receiptEmail: 'comprobantes@example.invalid', feeQueryEmail: 'cuotas@example.invalid' });
    await fixture.whenStable();
    expect(page.querySelector('a[href="mailto:comprobantes@example.invalid"]')).not.toBeNull();
    expect(page.querySelector('a[href="mailto:cuotas@example.invalid"]')).not.toBeNull();
    expect(component.selectedStudentId).toBe('');
  });
  it('guarda solamente meses de cuota en un lote con estados explícitos', () => {
    const previous = sessionStorage.getItem('current_user_role');
    sessionStorage.setItem('current_user_role', 'DIRECTOR');
    try {
      const http = TestBed.inject(HttpTestingController);
      // El fixture inicializa las consultas de pantalla.
      for (const pending of http.match(request => request.method === 'GET')) {
        pending.flush(pending.request.url.endsWith('/profile') ? { academicYear: 2026 } : []);
      }
      http.expectOne('/api/v1/students/tutor-primaries').flush({});
      component.selectedStudentId = 'student';
      component.academicYear = 2026;
      component.fees.set([{ monthNumber: 0, status: 'PAID', paymentRevision: 2 }, { monthNumber: 3, status: 'PENDING', paymentRevision: 0 }]);
      component.editMode = true;
      component.togglePreview(0);
      component.togglePreview(1);
      component.togglePreview(2);
      component.togglePreview(3);
      component.savePayments();
      const request = http.expectOne('/api/v1/students/student/fees/payments?academicYear=2026');
      expect(request.request.method).toBe('PUT');
      expect(request.request.body).toEqual([{ monthNumber: 0, paid: false, revision: 2 }, { monthNumber: 3, paid: true, revision: 0 }]);
      request.flush([{ monthNumber: 0, status: 'OVERDUE' }, { monthNumber: 3, status: 'PAID' }]);
      expect(component.pendingCount).toBe(0);
      expect(component.statusFor(3)).toBe('PAID');
      http.verify();
    } finally {
      if (previous === null) sessionStorage.removeItem('current_user_role');
      else sessionStorage.setItem('current_user_role', previous);
    }
  });
});
