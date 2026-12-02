import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ClassroomForum } from './classroom-forum';

describe('ClassroomForum', () => {
  const collection = '/api/v1/classroom-spaces';
  const space = { classroomId: 'room', classroomName: '1° Grado', shift: 'MANANA', subjectId: 'math',
    subjectName: 'Matemática', academicYear: 2026, canPublish: false };
  const folder = { id: 'folder', parentId: null, name: 'Unidad 1' };
  const task = { id: 'exercise', folderId: 'folder', kind: 'TASK', title: 'Fracciones',
    body: 'Resolver los ejercicios', resourceUrl: null, fileName: null, dueDate: '2026-10-01',
    authorName: 'Ana Pérez', createdAt: '2026-09-01T10:00:00Z' };
  const prefix = `${collection}/2026/room/math`;
  let previousRole: string | null;

  beforeEach(() => {
    previousRole = sessionStorage.getItem('current_user_role');
    TestBed.configureTestingModule({
      imports: [ClassroomForum], providers: [provideHttpClient(), provideHttpClientTesting()]
    });
  });

  afterEach(() => {
    if (previousRole === null) sessionStorage.removeItem('current_user_role');
    else sessionStorage.setItem('current_user_role', previousRole);
    TestBed.inject(HttpTestingController).verify();
  });

  it('abre una tarea dentro de una carpeta y permite enviar después de la fecha límite', () => {
    sessionStorage.setItem('current_user_role', 'STUDENT');
    const fixture = TestBed.createComponent(ClassroomForum);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne(collection).flush([space]);
    http.expectOne(prefix + '/board').flush({ folders: [folder], materials: [task] });
    fixture.detectChanges();

    const view: HTMLElement = fixture.nativeElement;
    const findButton = (text: string) => [...view.querySelectorAll('button')].find(button => button.textContent?.includes(text));
    expect(findButton('Fracciones')).toBeUndefined();
    findButton('Unidad 1')?.click();
    fixture.detectChanges();
    findButton('Fracciones')?.click();
    http.expectOne(prefix + '/materials/exercise/submissions').flush([{ studentId: 'student', status: 'MISSING' }]);
    fixture.detectChanges();
    expect(view.textContent).toContain('No entregada');
    expect(view.textContent).toContain('Se registrará fuera de tiempo.');

    fixture.componentInstance.submission.controls.body.setValue('Ejercicio resuelto');
    fixture.componentInstance.submit();
    const sent = http.expectOne(prefix + '/materials/exercise/submission');
    expect(sent.request.method).toBe('PUT');
    expect(sent.request.headers.has('Content-Type')).toBe(false);
    expect(sent.request.body.get('data')).toBeInstanceOf(Blob);
    sent.flush(null, { status: 204, statusText: 'No Content' });
    http.expectOne(prefix + '/materials/exercise/submissions').flush([{ studentId: 'student', status: 'LATE' }]);
    fixture.detectChanges();
    expect(view.textContent).toContain('Entregada fuera de tiempo');
  });
});
