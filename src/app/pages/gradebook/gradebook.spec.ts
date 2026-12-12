import { vi as printMock } from 'vitest';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { UiDialogService } from '../../services/ui-dialog/ui-dialog';
import { Gradebook } from './gradebook';

describe('Gradebook', () => {
  const endpoint = '/api/v1/gradebook';
  const course = endpoint + '/periods/period/rooms/room/MANANA';
  const section = { roomId: 'room', roomName: '1º Grado', shift: 'MANANA', subjectId: 'math', subjectName: 'Matemática' };
  const student = { id: 'student', name: 'Ana Pérez' };
  const subjects = [{ subjectId: 'math', subject: 'Matemática', average: 8.25, graded: 1, pending: 1,
    remark: 'Buen trabajo', assessments: [{ id: 'exam', title: 'Fracciones', date: '2026-03-15', grade: 8.25 }] }];
  let previousRole: string | null;

  beforeEach(() => {
    previousRole = sessionStorage.getItem('current_user_role');
    TestBed.configureTestingModule({
      imports: [Gradebook], providers: [provideHttpClient(), provideHttpClientTesting()]
    });
  });

  afterEach(() => {
    if (previousRole === null) sessionStorage.removeItem('current_user_role');
    else sessionStorage.setItem('current_user_role', previousRole);
    TestBed.inject(HttpTestingController).verify();
  });

  it('ofrece publicar un boletín al administrativo y confirma si hay notas pendientes', async () => {
    sessionStorage.setItem('current_user_role', 'ADMINISTRATIVE');
    const fixture = TestBed.createComponent(Gradebook);
    const http = TestBed.inject(HttpTestingController);
    const confirm = vi.spyOn(TestBed.inject(UiDialogService), 'confirm').mockResolvedValue(true);
    fixture.detectChanges();
    http.expectOne(endpoint).flush({
      year: 2026, students: [], sections: [section],
      periods: [{ id: 'period', name: 'Primer trimestre', startsOn: '2026-03-01', endsOn: '2026-05-31' }]
    });
    http.expectOne(course + '/subjects/math').flush({ evaluations: [], tasks: [], rows: [] });
    fixture.componentInstance.selectView('reports');
    http.expectOne(course + '/drafts').flush([{ student, subjects, latestVersion: 0, fingerprint:'v1' }]);
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    const publish = [...page.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Publicar boletín');
    expect(publish?.disabled).toBe(false);
    publish?.click();
    await Promise.resolve();
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('evaluaciones pendientes'), 'Publicar boletín', true, 'Publicar');
    const request = http.expectOne(course + '/publish');
    expect(request.request.body).toEqual({ studentId: 'student', fingerprints:['v1'] });
    request.flush(1);
    http.expectOne(course + '/drafts').flush([{ student, subjects, latestVersion: 1 }]);
    fixture.detectChanges();
    expect(page.textContent).toContain('Boletín publicado.');
    expect(page.textContent).toContain('Publicar nueva versión');
  });

  it('muestra al alumno la copia publicada, con el promedio y sus evaluaciones', () => {
    sessionStorage.setItem('current_user_role', 'STUDENT');
    const fixture = TestBed.createComponent(Gradebook);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne(endpoint).flush({ year: 2026, students: [student], sections: [], periods: [] });
    http.expectOne(endpoint + '/published?studentId=student').flush([{
      id: 'report', year: 2026, period: 'Primer trimestre', student: student.name, room: '1º Grado',
      shift: 'MANANA', version: 1, publishedAt: '2026-05-31T14:00:00Z', subjects
    }]);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    expect(page.textContent).toContain('8,25');
    expect(page.textContent).toContain('Fracciones');
    expect(page.textContent).toContain('Buen trabajo');
    expect([...page.querySelectorAll('button')].map(b => b.textContent?.trim())).toEqual(['Imprimir o guardar PDF']);
    const print = printMock.spyOn(window, 'print').mockImplementation(() => {
      const sheet = document.querySelector('.eco-print-copy');
      expect(sheet?.textContent).toContain('Primer trimestre');
      expect(sheet?.querySelector('button')).toBeNull();
    });
    try {
      page.querySelector('button')!.click();
      expect(print).toHaveBeenCalledOnce();
      expect(document.querySelector('.eco-print-copy')).toBeNull();
    } finally {
      print.mockRestore();
    }
  });
  it('conserva la nota local al cancelar la recarga por conflicto', async () => {
    sessionStorage.setItem('current_user_role','TEACHER');
    const fixture=TestBed.createComponent(Gradebook);
    const page=fixture.componentInstance;
    const http=TestBed.inject(HttpTestingController);
    const confirm=vi.spyOn(TestBed.inject(UiDialogService),'confirm').mockResolvedValue(false);
    fixture.detectChanges();
    http.expectOne(endpoint).flush({year:2026,students:[],sections:[section],
      periods:[{id:'period',name:'Primer trimestre',startsOn:'2026-03-01',endsOn:'2026-05-31'}]});
    const exam={id:'exam',title:'Fracciones',date:'2026-03-15',taskId:null};
    const sheet=course+'/subjects/math';
    http.expectOne(sheet).flush({evaluations:[exam],tasks:[],revisions:{exam:'r1'},
      rows:[{student,grades:{exam:7},remark:'',average:7,graded:1,pending:0}]});
    page.openScores(exam);
    const score=page.scores.controls['student'];
    score.setValue(9);
    score.markAsDirty();
    page.saveScores();
    const save=http.expectOne(sheet+'/evaluations/exam/notes');
    expect(save.request.body).toEqual([{studentId:'student',grade:9,previous:'7'}]);
    save.flush({message:'Otra sesión cambió la nota.'},{status:409,statusText:'Conflict'});
    await Promise.resolve();
    expect(confirm).toHaveBeenCalledOnce();
    expect(page.editor()).toBe('scores');
    expect(score.value).toBe(9);
    expect(page.busy()).toBe(false);
  });

  it('impide cerrar con pendientes y requiere un motivo para reabrir', async () => {
    sessionStorage.setItem('current_user_role','DIRECTOR');
    const fixture=TestBed.createComponent(Gradebook);
    const page=fixture.componentInstance;
    const http=TestBed.inject(HttpTestingController);
    const confirm=vi.spyOn(TestBed.inject(UiDialogService),'confirm').mockResolvedValue(true);
    fixture.detectChanges();
    http.expectOne(endpoint).flush({year:2026,students:[],sections:[section],
      periods:[{id:'period',name:'Primer trimestre',startsOn:'2026-03-01',endsOn:'2026-05-31'}]});
    http.expectOne(course+'/subjects/math').flush({evaluations:[],tasks:[],rows:[]});
    page.selectView('reports');
    http.expectOne(course+'/drafts').flush([{student,subjects,latestVersion:0}]);
    await page.changeClosure();
    expect(confirm).not.toHaveBeenCalled();
    const done=[{student,fingerprint:'v2',subjects:[{...subjects[0],pending:0}],latestVersion:1}];
    page.drafts.set(done);
    await page.changeClosure();
    const request=http.expectOne(course+'/closure');
    expect(request.request.body).toEqual({closed:true,revision:0,reason:'',fingerprints:['v2']});
    request.flush({period:'period',room:'room',shift:'MANANA',revision:1,closed:true});
    http.expectOne(course+'/drafts').flush(done);
    expect(page.closed()).toBe(true);
    await page.changeClosure();
    expect(confirm).toHaveBeenCalledTimes(1);
    page.reason.setValue('Corregir una nota');
    await page.changeClosure();
    const reopen=http.expectOne(course+'/closure');
    expect(reopen.request.body.revision).toBe(1);
    reopen.flush({period:'period',room:'room',shift:'MANANA',revision:2,closed:false});
    http.expectOne(course+'/drafts').flush(done);
    expect(page.closed()).toBe(false);
  });
});
