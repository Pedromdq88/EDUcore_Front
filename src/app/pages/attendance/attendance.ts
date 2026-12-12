import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, ElementRef, Injector, OnInit, afterNextRender, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { getMultiTenantHeaders } from '../../services/tenant/tenant';
import { UiDialogService } from '../../services/ui-dialog/ui-dialog';
import { apiErrorMessage } from '../../utils/forms/api-error';
import { schoolDate } from '../../utils/school-date';

type Room = { id: string; name: string; shift: string };
type Person = { id: string; name: string };
type Policy = { limitUnits: number | null; countExcused: boolean };
type Overview = { year: number; rooms: Room[]; policy: Policy; years?: number[] };
type Mark = { studentId: string; units: number; excused: boolean };
type Day = { revision: number; students: Person[]; marks: Mark[]; registeredElsewhere?: Person[] };
type Month = {
  savedDates: string[]; closedDates: string[]; students: Person[];
  marks: { date: string; units: number; excused: boolean }[];
  totals: Record<string, number>;
  totalUnits: number; excusedUnits: number; policy: Policy;
};
type Row = { student: Person; form: FormGroup<{ units: FormControl<number | null>; excused: FormControl<boolean> }> };

@Component({
  selector: 'app-attendance',
  imports: [ReactiveFormsModule, DatePipe, RouterLink],
  templateUrl: './attendance.html',
  styleUrl: './attendance.css'
})
export class Attendance implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly dialogs = inject(UiDialogService);
  private readonly injector = inject(Injector);
  private readonly element: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly url = '/api/v1/attendance';
  private request = 0;
  private revision = 0;
  readonly role = sessionStorage.getItem('current_user_role');
  readonly canWrite = this.role === 'DIRECTOR' || this.role === 'PRECEPTOR';
  readonly personal = this.role === 'TUTOR' || this.role === 'STUDENT';
  readonly overview = signal<Overview | null>(null);
  readonly month = signal<Month | null>(null);
  readonly room = signal<Room | null>(null);
  readonly shift = signal('');
  readonly monthDate = signal(schoolDate().slice(0, 7) + '-01');
  readonly selectedYear = computed(() => Number(this.monthDate().slice(0,4)));
  readonly activeYear = computed(() => this.selectedYear() === this.overview()?.year);
  readonly student = signal('');
  readonly date = signal('');
  readonly rows = signal<Row[]>([]);
  readonly registeredElsewhere = signal<Person[]>([]);
  readonly busy = signal(false);
  readonly loadingMonth = signal(false);
  readonly error = signal('');
  readonly status = signal('');
  readonly configuring = signal(false);
  readonly policyForm = new FormGroup({
    limit: new FormControl<number | null>(null, [Validators.min(.5), Validators.max(365),
      Validators.pattern(/^\d+(?:\.[05])?$/)]),
    countExcused: new FormControl(true, { nonNullable: true })
  });
  readonly calendar = computed(() => {
    const month = this.month();
    const [year, number] = this.monthDate().split('-').map(Number);
    const padding = (new Date(Date.UTC(year, number - 1, 1)).getUTCDay() + 6) % 7;
    const length = new Date(Date.UTC(year, number, 0)).getUTCDate();
    return Array.from({ length: padding + length }, (_, index) => {
      const day = index - padding + 1;
      if (day < 1) return null;
      const date = this.monthDate().slice(0, 8) + String(day).padStart(2, '0');
      return {
        day, date, closed: index % 7 >= 5 || !!month?.closedDates.includes(date),
        saved: !!month?.savedDates.includes(date), future: date > schoolDate(),
        mark: month?.marks.find(mark => mark.date === date)
      };
    });
  });

  ngOnInit(): void {
    this.http.get<Overview>(this.url, { headers: getMultiTenantHeaders() }).subscribe({
      next: data => {
        this.overview.set(data);
        if (!this.monthDate().startsWith(String(data.year))) this.monthDate.set(data.year + '-01-01');
        if (data.rooms.length === 1) this.selectRoom(data.rooms[0].id);
      },
      error: e => this.error.set(apiErrorMessage(e, 'No se pudo cargar asistencia'))
    });
  }

  selectRoom(id: string): void {
    const room = this.overview()?.rooms.find(item => item.id === id) ?? null;
    this.room.set(room);
    this.student.set('');
    this.shift.set(room?.shift === 'AMBOS' ? 'MANANA' : (room?.shift ?? ''));
    this.loadMonth();
  }

  selectShift(shift: string): void {
    this.student.set('');
    this.shift.set(shift);
    this.loadMonth();
  }

  moveMonth(delta: number): void {
    const [year, month] = this.monthDate().split('-').map(Number);
    const target = new Date(Date.UTC(year, month - 1 + delta, 1)).toISOString().slice(0, 10);
    if (!target.startsWith(String(this.selectedYear()))) return;
    this.monthDate.set(target);
    this.loadMonth();
  }

  selectYear(year: number): void {
    const data = this.overview();
    if (!data || !(data.years ?? [data.year]).includes(year) || this.date()) return;
    this.student.set('');
    this.monthDate.set(year + this.monthDate().slice(4));
    this.loadMonth();
  }

  selectStudent(student: string): void {
    this.student.set(student);
    this.loadMonth();
  }

  openDay(date: string): void {
    if (!this.canWrite || !this.activeYear() || this.busy()) return;
    this.date.set(date);
    this.registeredElsewhere.set([]);
    this.busy.set(true);
    this.error.set('');
    this.status.set('');
    this.http.get<Day>(this.url + '/day', { headers: getMultiTenantHeaders(), params: { ...this.scope(), date } })
      .pipe(finalize(() => this.busy.set(false))).subscribe({
        next: day => {
          this.setDay(day);
          afterNextRender(() => this.element.nativeElement.querySelector<HTMLElement>('.roll-call')?.focus(),
            { injector: this.injector });
        },
        error: e => { this.date.set(''); this.error.set(apiErrorMessage(e, 'No se pudo abrir la lista')); }
      });
  }

  markPresent(): void {
    this.rows().filter(row => row.form.controls.units.value === null).forEach(row => this.mark(row, 0));
  }

  mark(row: Row, units: number): void {
    row.form.controls.units.setValue(units);
    row.form.markAsDirty();
    if (!units) row.form.controls.excused.setValue(false);
  }

  async closeDay(): Promise<void> {
    if (this.rows().some(row => row.form.dirty) &&
        !(await this.dialogs.confirm('¿Querés descartar los cambios de esta lista?'))) return;
    this.date.set('');
    this.rows.set([]);
  }

  saveDay(): void {
    const rows = this.rows();
    if (!this.canWrite || !rows.length || this.busy()) return;
    if (rows.some(row => row.form.invalid)) {
      this.error.set('Marcá la asistencia de todos los alumnos antes de guardar.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.http.put<Day>(this.url + '/day', {
      revision: this.revision,
      marks: rows.map(row => ({ studentId: row.student.id, ...row.form.getRawValue() }))
    }, { headers: getMultiTenantHeaders(), params: { ...this.scope(), date: this.date() } })
      .pipe(finalize(() => this.busy.set(false))).subscribe({
        next: () => {
          this.date.set('');
          this.rows.set([]);
          this.status.set('Asistencia guardada.');
          this.loadMonth();
        },
        error: e => {
            this.error.set(apiErrorMessage(e, 'No se pudo guardar la asistencia'));
            if (e.status !== 409) return;
            const day = this.date();
            void this.dialogs.confirm(this.error() + ' ¿Descartás los cambios locales para cargar la lista actual?',
              'Asistencia sin guardar', true, 'Actualizar lista').then(yes => {
              if (yes && day && day === this.date()) this.openDay(day);
            });
          }
      });
  }

  configure(): void {
    const policy = this.overview()?.policy;
    if (!policy) return;
    this.policyForm.reset({ limit: policy.limitUnits == null ? null : policy.limitUnits / 2, countExcused: policy.countExcused });
    this.configuring.set(true);
  }

  savePolicy(): void {
    this.policyForm.markAllAsTouched();
    if (this.policyForm.invalid || this.busy()) return;
    const { limit, countExcused } = this.policyForm.getRawValue();
    this.busy.set(true);
    this.http.put<Policy>(this.url + '/policy', { limitUnits: limit === null ? null : limit * 2, countExcused },
      { headers: getMultiTenantHeaders() }).pipe(finalize(() => this.busy.set(false))).subscribe({
        next: policy => {
          this.overview.update(data => data ? { ...data, policy } : null);
          this.configuring.set(false);
          this.status.set('Regla de asistencia guardada.');
          this.loadMonth();
        },
        error: e => this.error.set(apiErrorMessage(e, 'No se pudo guardar el límite'))
      });
  }

  format(units: number): string { return (units / 2).toLocaleString('es-AR'); }
  get monthLabel(): string {
    return new Date(this.monthDate() + 'T12:00:00Z').toLocaleDateString('es-AR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  }

  private scope() { return { roomId: this.room()?.id ?? '', shift: this.shift() }; }

  private setDay(day: Day): void {
    this.registeredElsewhere.set(day.registeredElsewhere ?? []);
    this.revision = day.revision;
    const marks = new Map(day.marks.map(mark => [mark.studentId, mark]));
    this.rows.set(day.students.map(student => ({
      student,
      form: new FormGroup({
        units: new FormControl<number | null>(marks.get(student.id)?.units ?? null, [Validators.required, Validators.min(0), Validators.max(2)]),
        excused: new FormControl(marks.get(student.id)?.excused ?? false, { nonNullable: true })
      })
    })));
  }

  private loadMonth(): void {
    const request = ++this.request;
    this.month.set(null);
    this.error.set('');
    this.loadingMonth.set(!!this.room());
    if (!this.room()) return;
    const selected = this.student();
    this.http.get<Month>(this.url + '/month', { headers: getMultiTenantHeaders(),
      params: { ...this.scope(), month: this.monthDate(), ...(selected ? { studentId: selected } : {}) }
    }).subscribe({
      next: data => {
        if (request !== this.request) return;
        this.loadingMonth.set(false);
        if (this.personal && !selected && data.students.length === 1) {
          this.selectStudent(data.students[0].id);
          return;
        }
        this.month.set(data);
      },
      error: e => {
        if (request !== this.request) return;
        this.loadingMonth.set(false);
        if (this.personal && this.room()?.shift === 'AMBOS' && !selected && this.shift() === 'MANANA' && e.status === 404) {
          this.selectShift('TARDE');
          return;
        }
        this.error.set(apiErrorMessage(e, 'No se pudo cargar el mes'));
      }
    });
  }
}
