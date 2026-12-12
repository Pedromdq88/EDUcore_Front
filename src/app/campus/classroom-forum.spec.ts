import { UiDialogService } from '../services/ui-dialog/ui-dialog';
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

  it('muestra a Dirección las eliminaciones aunque la publicación ya no esté en el aula', () => {
    sessionStorage.setItem('current_user_role', 'DIRECTOR');
    const fixture = TestBed.createComponent(ClassroomForum);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne(collection).flush([space]);
    http.expectOne(prefix + '/board').flush({ folders: [], materials: [] });
    http.expectOne(prefix + '/edit-history').flush([{ id: 8, postId: task.id, editor: 'Ana Pérez',
      editedAt: task.createdAt, changes: JSON.stringify({ ...task, action: 'DELETE', author: task.authorName }) }]);
    fixture.detectChanges();
    const view = fixture.nativeElement.textContent;
    expect(view).toContain('Publicaciones eliminadas (1)');
    expect(view).toContain('Fracciones');
    expect(view).toContain('Eliminó Ana Pérez');
  });

  it('cancelar la ventana evita el borrado', async () => {
    sessionStorage.setItem('current_user_role', 'TEACHER');
    const forum = TestBed.createComponent(ClassroomForum).componentInstance;
    const dialogs = TestBed.inject(UiDialogService);
    forum.selected.set({ ...space, canPublish: true, shift: 'MANANA' });
    const item = { ...task, kind: 'TASK' as const };
    forum.material.set(item);
    const pending = forum.deleteTask(item);
    expect(dialogs.current()?.critical).toBe(true);
    dialogs.answer(false);
    await pending;
    expect(forum.material()).toEqual(item);
  });
  it('separa alumnos sin entrega, trabajos por corregir y corregidos', () => {
    sessionStorage.setItem('current_user_role', 'TEACHER');
    const forum = TestBed.createComponent(ClassroomForum).componentInstance;
    const base = { body: null, fileName: null, grade: null, feedback: null, submittedAt: null, reviewedAt: null };
    forum.deliveries.set([
      { ...base, studentId: '1', studentName: 'Ana Pérez', status: 'PENDING' },
      { ...base, studentId: '2', studentName: 'Luis', status: 'MISSING' },
      { ...base, studentId: '3', studentName: 'José', status: 'LATE', submittedAt: '2026-12-01' },
      { ...base, studentId: '4', studentName: 'Luz', status: 'SUBMITTED', submittedAt: '2026-12-01', reviewedAt: '2026-12-02' }
    ]);
    expect(forum.deliveryGroups().missing.length).toBe(2);
    expect(forum.deliveryGroups().overdue.map(d => d.studentId)).toEqual(['2']);
    forum.material.set({ ...task, kind: 'TASK', dueDate: '2000-01-01' });
    expect(forum.deliveryGroups().overdue.map(d => d.studentId)).toEqual(['1', '2']);
    expect(forum.deliveryGroups().done.length).toBe(1);
    forum.deliveryFilter.set('review');
    forum.studentSearch.set('jose');
    expect(forum.visibleDeliveries().map(d => d.studentId)).toEqual(['3']);
  });

  it('filtra las materias por aula y turno', () => {
    const forum = TestBed.createComponent(ClassroomForum).componentInstance;
    const tarde = { ...space, classroomId: 'otro', shift: 'TARDE' };
    forum.spaces.set([space, { ...space, subjectId: 'lengua' }, tarde]);
    expect(forum.roomChoices().length).toBe(2);
    forum.filterRoom(forum.roomKey(tarde));
    TestBed.inject(HttpTestingController).expectOne(collection + '/2026/otro/math/board').flush({ folders: [], materials: [] });
    expect(forum.filteredSpaces()).toEqual([tarde]);
    expect(forum.selected()).toEqual(tarde);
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

    const dialog = view.querySelector('dialog')!;
    // jsdom omite los métodos nativos de HTMLDialogElement.
    dialog.showModal = () => { dialog.open = true; };
    dialog.close = () => { dialog.open = false; dialog.dispatchEvent(new Event('close')); };
    findButton('Preparar entrega')!.click();
    fixture.detectChanges();
    expect(dialog.open).toBe(true);
    expect(dialog.textContent).toContain('Mi entrega');
    fixture.componentInstance.submission.controls.body.setValue('Ejercicio resuelto');
    fixture.componentInstance.submit();
    const sent = http.expectOne(prefix + '/materials/exercise/submission');
    expect(sent.request.method).toBe('PUT');
    expect(sent.request.headers.has('Content-Type')).toBe(false);
    expect(sent.request.body.get('data')).toBeInstanceOf(Blob);
    sent.flush(null, { status: 204, statusText: 'No Content' });
    http.expectOne(prefix + '/materials/exercise/submissions').flush([{ studentId: 'student', status: 'LATE' }]);
    fixture.detectChanges();
    expect(dialog.open).toBe(false);
    expect(view.textContent).toContain('Entregada fuera de tiempo');
  });
  it('abre un borrador privado de la carpeta sin publicarlo', async () => {
    sessionStorage.setItem('current_user_role', 'TEACHER');
    const fixture = TestBed.createComponent(ClassroomForum);
    const component = fixture.componentInstance;
    component.selected.set({...space, canPublish: true});
    component.navigate([folder]);
    await component.draft('open');
    TestBed.inject(HttpTestingController).expectOne('/api/v1/auth/activity/draft/2026/room/math/folder')
      .flush([{kind:'TASK', title:'Ejercicio privado', body:'Texto', resourceUrl:'', dueDate:null}]);
    expect(component.editorMode()).toBe('material');
    expect(component.editor.controls.title.value).toBe('Ejercicio privado');
    expect(component.editor.controls.dueDate.value).toBe('');
  });
});
