import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { StudentForm } from './student-form';
import { Student } from '../../../models/student';
describe('StudentForm', () => {
  let component: StudentForm;
  let fixture: ComponentFixture<StudentForm>;
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [StudentForm],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
    })
      .compileComponents();
    fixture = TestBed.createComponent(StudentForm);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });
  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('counts only selected active siblings and keeps the declared total', () => {
    component.tutorOne = 'shared-tutor';
    component.siblingCount.setValue(4);
    component.existingStudents.set([
      { id: 'active', status: 'ACTIVE', tutors: [{ id: 'shared-tutor' }] } as Student,
      { id: 'inactive', status: 'INACTIVE', tutors: [{ id: 'shared-tutor' }] } as Student,
    ]);

    component.toggleSibling('active', true);
    component.toggleSibling('inactive', true);
    expect(component.siblingsInThisSchool.value).toBe(1);
    expect(component.siblingCount.value).toBe(4);

    component.clearTutor(1);
    expect(component.siblingsInThisSchool.value).toBe(0);
    expect(component.siblingCount.value).toBe(4);
  });
});
