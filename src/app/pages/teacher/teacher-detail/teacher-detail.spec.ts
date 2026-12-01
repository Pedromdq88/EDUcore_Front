import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TeacherDetail } from './teacher-detail';
describe('TeacherDetail', () => {
  let component: TeacherDetail;
  let fixture: ComponentFixture<TeacherDetail>;
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TeacherDetail],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
    })
      .compileComponents();
    fixture = TestBed.createComponent(TeacherDetail);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });
  it('should create', () => {
    expect(component).toBeTruthy();
  });
  it('requires the successor check and exact confirmation to enable transfer', () => {
    component.teacher.set({
      id: 'successor',
      firstName: 'Ana',
      lastName: 'Pérez',
      email: 'ana@example.invalid',
      role: 'DIRECTOR',
      status: 'ACTIVE',
      phone: '',
      hireDate: '2026-03-01',
      classroom: null,
      assignments: [],
      canReceiveDirectorship: true
    });
    fixture.detectChanges();
    const confirm = fixture.nativeElement.querySelector('dialog .btn-danger') as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    component.transferConfirmation.setValue('confirmar');
    fixture.detectChanges();
    expect(confirm.disabled).toBe(true);
    component.transferConfirmation.setValue('CONFIRMAR');
    fixture.detectChanges();
    expect(confirm.disabled).toBe(true);
    component.transferAcknowledged.setValue(true);
    fixture.detectChanges();
    expect(confirm.disabled).toBe(false);
  });
});
