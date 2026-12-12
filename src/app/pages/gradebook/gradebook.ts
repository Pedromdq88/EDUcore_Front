import { printReport } from '../../print-report';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, FormRecord, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, finalize } from 'rxjs';
import { getMultiTenantHeaders } from '../../services/tenant/tenant';
import { UiDialogService } from '../../services/ui-dialog/ui-dialog';
import { apiErrorMessage } from '../../utils/forms/api-error';
import { schoolDate } from '../../utils/school-date';
import { notBlank } from '../../validators/form.validator';

interface Person { id: string; name: string; }
interface Period { id: string; name: string; startsOn: string; endsOn: string; }
interface Section { roomId: string; roomName: string; shift: string; subjectId: string; subjectName: string; }
interface Closure {period:string;room:string;shift:string;revision:number;closed:boolean;actor:string;reason:string;changedAt:string}
interface Overview { closures?:Closure[]; year: number; periods: Period[]; sections: Section[]; students: Person[]; }
interface Evaluation { id: string; title: string; date: string; taskId: string | null; }
interface Task { id: string; title: string; dueDate: string | null; }
interface Row { student: Person; grades: Record<string, number>; remark: string; average: number | null; graded: number; pending: number; }
interface Sheet { revisions: Record<string,string>; evaluations: Evaluation[]; tasks: Task[]; rows: Row[]; }
interface Assessment { id: string; title: string; date: string; grade: number | null; }
interface SubjectResult { subjectId: string; subject: string; average: number | null; graded: number; pending: number; remark: string | null; assessments: Assessment[]; }
interface Draft { fingerprint: string; student: Person; subjects: SubjectResult[]; latestVersion: number; }
interface Report { definitive?:boolean; id: string; year: number; period: string; student: string; room: string; shift: string; version: number; publishedAt: string; subjects: SubjectResult[]; }
interface Progress { subject: string; assessments: number; graded: number; expected: number; }
type View = 'notes' | 'reports' | 'progress';
const dateFormat = /^\d{4}-\d{2}-\d{2}$/;

@Component({
  selector: 'app-gradebook',
  imports: [DatePipe, NgTemplateOutlet, ReactiveFormsModule],
  templateUrl: './gradebook.html',
  styleUrl: './gradebook.css'
})
export class Gradebook implements OnInit {
  readonly printReport = printReport;
  private readonly http = inject(HttpClient);
  private readonly dialogs = inject(UiDialogService);
  private readonly url = '/api/v1/gradebook';
  private request = 0;
  readonly role = sessionStorage.getItem('current_user_role');
  readonly teacher = this.role === 'TEACHER';
  readonly manager = this.role === 'DIRECTOR' || this.role === 'ADMINISTRATIVE';
  readonly family = this.role === 'STUDENT' || this.role === 'TUTOR';
  readonly view = signal<View>(this.role === 'PRECEPTOR' ? 'progress' : 'notes');
  readonly overview = signal<Overview | null>(null);
  readonly periodId = signal('');
  readonly courseId = signal('');
  readonly subjectId = signal('');
  readonly studentId = signal('');
  readonly search = signal('');
  readonly sheet = signal<Sheet | null>(null);
  readonly drafts = signal<Draft[]>([]);
  readonly reports = signal<Report[]>([]);
  readonly progress = signal<Progress[]>([]);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly status = signal('');
  readonly editor = signal<'period' | 'evaluation' | 'scores' | 'remark' | null>(null);
  readonly activeEvaluation = signal<Evaluation | null>(null);
  readonly remarkStudent = signal<Person | null>(null);
  readonly period = computed(() => this.overview()?.periods.find(p => p.id === this.periodId()));
  readonly courses = computed(() => {
    const found = new Map<string, Section>();
    this.overview()?.sections.forEach(section => found.set(this.courseKey(section), section));
    return [...found.entries()].map(([id, section]) => ({ id, ...section }));
  });
  readonly currentCourse = computed(() => this.courses().find(course => course.id === this.courseId()));
  readonly subjects = computed(() => this.overview()?.sections.filter(s => this.courseKey(s) === this.courseId()) ?? []);
  readonly filteredRows = computed(() => this.sheet()?.rows.filter(row => this.matches(row.student)) ?? []);
  readonly filteredDrafts = computed(() => this.drafts().filter(draft => this.matches(draft.student)));
  readonly canPublishCourse = computed(() => this.drafts().length > 0 && this.drafts().every(draft => this.hasGrades(draft)));
  readonly periodForm = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required, notBlank, Validators.maxLength(70)] }),
    startsOn: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(dateFormat)] }),
    endsOn: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(dateFormat)] })
  }, { validators: group => {
    const { startsOn, endsOn } = group.getRawValue();
    return startsOn <= endsOn ? null : { dateOrder: true };
  } });
  readonly evaluationForm = new FormGroup({
    kind: new FormControl<'manual' | 'task'>('manual', { nonNullable: true, validators: Validators.required }),
    title: new FormControl('', { nonNullable: true, validators: Validators.maxLength(150) }),
    taskId: new FormControl('', { nonNullable: true }),
    date: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(dateFormat)] })
  }, { validators: group => {
    const { kind, title, taskId, date } = group.getRawValue();
    const period = this.period();
    const hasSource = kind === 'task' ? !!taskId : !!title.trim();
    return hasSource && period && date >= period.startsOn && date <= period.endsOn ? null : { evaluation: true };
  } });
  scores = new FormRecord<FormControl<number | null>>({});
  readonly remark = new FormControl('', { nonNullable: true, validators: Validators.maxLength(1000) });

  ngOnInit(): void {
    this.http.get<Overview>(this.url, { headers: getMultiTenantHeaders() }).subscribe({
      next: data => {
        this.overview.set(data);
        this.loading.set(false);
        if (this.family) {
          if (data.students.length === 1) this.selectStudent(data.students[0].id);
        } else {
          this.periodId.set(data.periods.at(-1)?.id ?? '');
          if (this.courses().length === 1) this.selectCourse(this.courses()[0].id);
        }
      },
      error: e => this.readFailed(e, 'No se pudo cargar Notas y boletín')
    });
  }

  selectView(view: View): void {
    if (this.view() === view) return;
    this.view.set(view);
    this.search.set('');
    this.refresh();
  }

  selectPeriod(id: string): void {
    this.periodId.set(id);
    this.refresh();
  }

  selectCourse(id: string): void {
    this.courseId.set(id);
    this.subjectId.set(this.subjects()[0]?.subjectId ?? '');
    this.search.set('');
    this.refresh();
  }

  selectSubject(id: string): void {
    this.subjectId.set(id);
    this.refresh();
  }

  selectStudent(id: string): void {
    this.studentId.set(id);
    this.reports.set([]);
    this.error.set('');
    const request = ++this.request;
    this.loading.set(!!id);
    if (!id) return;
    this.http.get<Report[]>(this.url + '/published', {
      params: { studentId: id }, headers: getMultiTenantHeaders()
    }).subscribe({
      next: reports => {
        if (request !== this.request) return;
        this.reports.set(reports);
        this.loading.set(false);
      },
      error: e => { if (request === this.request) this.readFailed(e, 'No se pudieron cargar los boletines'); }
    });
  }

  openPeriod(): void {
    this.error.set('');
    this.periodForm.reset();
    this.editor.set('period');
  }

  createPeriod(): void {
    if (!this.manager || this.busy()) return;
    this.periodForm.markAllAsTouched();
    if (this.periodForm.invalid) return;
    const { startsOn, endsOn } = this.periodForm.getRawValue();
    if (![startsOn, endsOn].every(date => date.startsWith(this.overview()?.year + '-'))) {
      this.error.set('Las fechas deben estar dentro del ciclo lectivo activo.');
      return;
    }
    this.write(this.http.post<Period>(this.url + '/periods', this.periodForm.getRawValue(), {
      headers: getMultiTenantHeaders()
    }), period => {
      this.overview.update(data => data ? { ...data, periods: [...data.periods, period]
        .sort((a,b) => a.startsOn.localeCompare(b.startsOn)) } : data);
      this.periodId.set(period.id);
      this.closeAndRefresh('Período creado.');
    }, 'No se pudo crear el período');
  }

  openEvaluation(): void {
    const period = this.period();
    if (!period) return;
    const today = schoolDate();
    const date = today < period.startsOn ? period.startsOn : today > period.endsOn ? period.endsOn : today;
    this.error.set('');
    this.evaluationForm.reset({ date });
    this.editor.set('evaluation');
  }

  createEvaluation(): void {
    if (!this.teacher || this.busy()) return;
    this.evaluationForm.markAllAsTouched();
    if (this.evaluationForm.invalid) return;
    const { kind, title, date, taskId } = this.evaluationForm.getRawValue();
    this.write(this.http.post<Evaluation>(this.subjectUrl() + '/evaluations', {
      title, date, taskId: kind === 'task' ? taskId : null
    }, { headers: getMultiTenantHeaders() }), () => this.closeAndRefresh(
      kind === 'task' ? 'La tarea cuenta para el boletín.' : 'Evaluación creada.'
    ), 'No se pudo crear la evaluación');
  }

  async removeEvaluation(evaluation: Evaluation): Promise<void> {
    if (!this.teacher || this.busy()) return;
    const url = this.evaluationUrl(evaluation);
    const revision = this.sheet()?.revisions[evaluation.id];
    if (!revision) return;
    if (!(await this.dialogs.confirm(evaluation.taskId
      ? 'La tarea dejará de contar para el borrador. Su corrección seguirá en Espacios de aula.'
      : 'Se quitarán la evaluación y sus notas del borrador. Los boletines publicados conservarán su versión.',
    'Quitar evaluación', true, 'Quitar'))) return;
    if (this.busy() || !this.currentCourse() || url !== this.evaluationUrl(evaluation)) return;
    this.write(this.http.delete<void>(url, { headers: getMultiTenantHeaders(), params: {revision} }),
      () => this.closeAndRefresh('Evaluación quitada.'), 'No se pudo quitar la evaluación');
  }

  openScores(evaluation: Evaluation): void {
    this.error.set('');
    this.activeEvaluation.set(evaluation);
    this.scores = new FormRecord<FormControl<number | null>>({});
    for (const row of this.sheet()?.rows ?? []) {
      this.scores.addControl(row.student.id, new FormControl(row.grades[evaluation.id] ?? null,
        [Validators.min(0), Validators.max(10), Validators.pattern(/^\d+(?:\.\d{1,2})?$/)]));
    }
    this.editor.set('scores');
  }

  saveScores(): void {
    const evaluation = this.activeEvaluation();
    if (!this.teacher || !evaluation || this.busy()) return;
    this.scores.markAllAsTouched();
    if (this.scores.invalid) return;
    const notes = Object.entries(this.scores.controls).filter(([,control]) => control.dirty)
      .map(([studentId, control]) => ({ studentId, grade: control.value,
        previous: String(this.sheet()?.rows.find(r => r.student.id === studentId)?.grades[evaluation.id] ?? '') }));
    if (!notes.length) { this.editor.set(null); return; }
    this.write(this.http.put<void>(this.evaluationUrl(evaluation) + '/notes', notes, { headers: getMultiTenantHeaders() }),
      () => this.closeAndRefresh('Notas guardadas.'), 'No se pudieron guardar las notas');
  }

  openRemark(row: Row): void {
    this.error.set('');
    this.remarkStudent.set(row.student);
    this.remark.reset(row.remark);
    this.editor.set('remark');
  }

  saveRemark(): void {
    const student = this.remarkStudent();
    if (!this.teacher || !student || this.remark.invalid || this.busy()) return;
    this.write(this.http.put<void>(this.subjectUrl() + '/remark', { studentId: student.id, remark: this.remark.value,
      previous: this.sheet()?.rows.find(r => r.student.id === student.id)?.remark },
      { headers: getMultiTenantHeaders() }), () => this.closeAndRefresh('Observación guardada.'),
    'No se pudo guardar la observación');
  }

  async cancelEditor(): Promise<void> {
    const controls = { period: this.periodForm, evaluation: this.evaluationForm, scores: this.scores, remark: this.remark };
    const editor = this.editor();
    if (this.busy() || (editor && controls[editor].dirty &&
        !(await this.dialogs.confirm('¿Querés descartar los cambios sin guardar?', 'Cerrar edición', false)))) return;
    this.editor.set(null);
    this.error.set('');
  }

  readonly history = computed(() => (this.overview()?.closures ?? []).filter(c =>
    c.period === this.periodId() && c.room === this.currentCourse()?.roomId && c.shift === this.currentCourse()?.shift));
  readonly closed = computed(() => !!this.history()[0]?.closed);
  readonly complete = computed(() => this.canPublishCourse() &&
    this.drafts().every(d => d.subjects.every(s => s.average !== null && !s.pending)));
  readonly reason = new FormControl('', {nonNullable:true, validators:[
    Validators.required, Validators.minLength(10), Validators.maxLength(500), Validators.pattern(/\S/)
  ]});
  async changeClosure(): Promise<void> {
    const course = this.currentCourse();
    const closing = !this.closed();
    const reason = closing ? '' : this.reason.value.trim();
    if (!course || !this.manager || this.busy() || this.loading() ||
        (closing ? !this.complete() : this.reason.invalid || reason.length < 10)) return;
    const url = this.courseUrl();
    const fingerprints = closing ? this.drafts().map(d => d.fingerprint) : [];
    const revision = this.history()[0]?.revision ?? 0;
    const label = course.roomName + ' · ' + this.shiftLabel(course.shift) + ' · ' + this.period()?.name;
    const message = closing ? 'Se publicarán ' + this.drafts().length +
      ' boletines definitivos y se bloquearán las notas, observaciones y tareas vinculadas de todo el curso.'
      : 'Se permitirá modificar las notas del curso. Las familias seguirán viendo la última versión publicada. Motivo: ' + reason;
    if (!await this.dialogs.confirm(message, label, true, closing ? 'Cerrar y publicar' : 'Reabrir notas')) return;
    if (this.busy() || this.courseUrl() !== url) return;
    this.write(this.http.put<Closure>(url + '/closure', {closed:closing, reason, revision, fingerprints},
      {headers:getMultiTenantHeaders()}), event => {
      this.overview.update(o => o ? {...o,closures:[event,...(o.closures ?? [])]} : o);
      this.reason.reset();
      this.closeAndRefresh(closing ? 'Notas cerradas y boletines publicados.' : 'Notas reabiertas.');
    }, 'No se pudo cambiar el cierre');
  }

  async publish(draft?: Draft): Promise<void> {
    if (!this.manager || this.busy() || this.loading()) return;
    const target = draft ? [draft] : this.drafts();
    if (!target.length || target.some(d => !this.hasGrades(d))) return;
    const url = this.courseUrl();
    const fingerprints = target.map(d => d.fingerprint);
    const label = draft ? draft.student.name : 'todo el curso';
    const pending = target.some(d => d.subjects.some(s => s.average === null || s.pending > 0));
    const message = `Se guardará una nueva versión del boletín de ${label}, visible para estudiantes y tutores.`
      + (pending ? ' Hay materias sin notas o evaluaciones pendientes.' : '');
    if (!(await this.dialogs.confirm(message,'Publicar boletín',true,'Publicar'))) return;
    if (this.busy() || !this.currentCourse() || url !== this.courseUrl()) return;
    this.write(this.http.post<number>(url + '/publish', { studentId: draft?.student.id ?? null, fingerprints },
      { headers: getMultiTenantHeaders() }), count => this.closeAndRefresh(
      count === 1 ? 'Boletín publicado.' : `${count} boletines publicados.`
    ), 'No se pudo publicar el boletín');
  }

  hasGrades(draft: Draft): boolean { return draft.subjects.some(subject => subject.average !== null); }
  shiftLabel(shift: string): string { return shift === 'MANANA' ? 'Mañana' : 'Tarde'; }
  grade(value: number): string { return value.toLocaleString('es-AR', { maximumFractionDigits: 2 }); }

  private refresh(): void {
    const request = ++this.request;
    this.sheet.set(null);
    this.drafts.set([]);
    this.progress.set([]);
    this.error.set('');
    if (!this.period() || !this.currentCourse() || (this.view() === 'notes' && !this.subjectId())) {
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    if (this.view() === 'notes') this.read<Sheet>(this.subjectUrl(), request, value => this.sheet.set(value));
    else if (this.view() === 'reports') this.read<Draft[]>(this.courseUrl() + '/drafts', request, value => this.drafts.set(value));
    else this.read<Progress[]>(this.courseUrl() + '/progress', request, value => this.progress.set(value));
  }

  private read<T>(url: string, request: number, apply: (value: T) => void): void {
    this.http.get<T>(url, { headers: getMultiTenantHeaders() }).subscribe({
      next: value => {
        if (request !== this.request) return;
        apply(value);
        this.loading.set(false);
      },
      error: e => { if (request === this.request) this.readFailed(e, 'No se pudieron cargar los datos'); }
    });
  }

  private write<T>(request: Observable<T>, success: (value: T) => void, fallback: string): void {
    this.error.set('');
    this.status.set('');
    this.busy.set(true);
    request.pipe(finalize(() => this.busy.set(false))).subscribe({
      next: success,
      error: e => {
          this.error.set(apiErrorMessage(e, fallback));
          if (e.status === 409 && this.currentCourse() && this.editor() !== 'period') {
            const scope = this.courseUrl();
            void this.dialogs.confirm(this.error() + ' ¿Querés descartar la edición local y actualizar el curso?',
              'No se guardaron los cambios', true, 'Actualizar curso').then(yes => {
              if (!yes || !this.currentCourse() || this.courseUrl() !== scope || this.busy()) return;
              this.busy.set(true);
              this.http.get<Overview>(this.url, { headers: getMultiTenantHeaders() })
                .pipe(finalize(() => this.busy.set(false))).subscribe({
                  next: data => { this.overview.set(data); this.editor.set(null); this.refresh(); },
                  error: err => this.error.set(apiErrorMessage(err, 'No se pudo actualizar el curso'))
                });
            });
          }
        }
    });
  }

  private closeAndRefresh(message: string): void {
    this.editor.set(null);
    this.status.set(message);
    this.refresh();
  }

  private readFailed(error: unknown, fallback: string): void {
    this.loading.set(false);
    this.error.set(apiErrorMessage(error, fallback));
  }

  private matches(person: Person): boolean {
    const normalize = (text: string) => text.toLocaleLowerCase('es-AR').normalize('NFD').replace(/\p{M}/gu, '');
    return normalize(person.name).includes(normalize(this.search().trim()));
  }

  private courseKey(section: Section): string { return section.roomId + '/' + section.shift; }
  private courseUrl(): string {
    const course = this.currentCourse();
    return this.url + '/periods/' + encodeURIComponent(this.periodId()) + '/rooms/'
      + encodeURIComponent(course?.roomId ?? '') + '/' + encodeURIComponent(course?.shift ?? '');
  }
  private subjectUrl(): string { return this.courseUrl() + '/subjects/' + encodeURIComponent(this.subjectId()); }
  private evaluationUrl(evaluation: Evaluation): string {
    return this.subjectUrl() + '/evaluations/' + encodeURIComponent(evaluation.id);
  }
}
