import { notBlank, integer, timeOfDay, scheduleOrder } from '../../validators/form.validator';
import { ChangeDetectorRef } from '@angular/core';
import { inject } from '@angular/core';
import { UiDialogService } from '../../services/ui-dialog/ui-dialog';
import { canDiscardForm } from '../../utils/forms/form-ux';
import { Component, OnInit, signal } from '@angular/core';
import { ReactiveFormsModule, FormControl, FormGroup, Validators } from '@angular/forms';
import { CalendarService } from '../../services/calendar/calendar';
import { ShiftService } from '../../services/shift/shift';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { getMultiTenantHeaders, TenantService } from '../../services/tenant/tenant';
import { hasClassroomForum } from '../../education-level';
import { schoolDate } from '../../utils/school-date';
import { apiErrorMessage } from '../../utils/forms/api-error';
interface RoomSchedule {
  id: string;
  validFrom: string;
  validUntil: string;
  classroomId: string;
  subject: string;
  subjectId?: string;
  teacherName: string;
  teacherId?: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}
interface LessonOption { subjectId: string; subject: string; teacherId: string; teacherName: string; }
interface LessonException { scheduleId: string; date: string; startTime: string | null; endTime: string | null; }
interface Deadline { id: string; roomId: string; subject: string; title: string; date: string; }
interface SchoolEvent {
  id: string;
  date: string;
  title: string;
  category: string;
  section: string;
}
@Component({
  selector: 'app-calendar',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './calendar.html',
  styleUrls: [
    './calendar.css',
    './calendar.events.css'
  ]
})
export class Calendar implements OnInit {
  private readonly formCdr = inject(ChangeDetectorRef);
  private readonly dialogs = inject(UiDialogService);
  private readonly http = inject(HttpClient);
  private readonly tenant = inject(TenantService);
  readonly canDiscardForm = canDiscardForm;
  section: 'school' | 'rooms' = ['STUDENT','TUTOR','TEACHER'].includes(sessionStorage.getItem('current_user_role') || '') ? 'rooms' : 'school';
  roomView: 'week' | 'month' = this.section === 'rooms' ? 'week' : 'month';
  monthOffset = 0;
  weekOffset = 0;
  readonly today = schoolDate();
  private scheduleYear = Number(this.today.slice(0, 4));
  private scheduleYearLoaded = false;
  readonly campus = hasClassroomForum(sessionStorage.getItem('current_institution_level'));
  readonly exceptions = signal<LessonException[]>([]);
  readonly deadlines = signal<Deadline[]>([]);
  readonly lessonOptions = signal<LessonOption[]>([]);
  readonly subjectChoice = new FormControl('', {nonNullable:true, validators:[Validators.required]});
  readonly teacherChoice = new FormControl('', {nonNullable:true, validators:[Validators.required]});
  get availableSubjects() {
    return [...new Map(this.lessonOptions().map(o=>[o.subjectId,o.subject])).entries()];
  }
  get availableTeachers() {
    return this.lessonOptions().filter(o=>o.subjectId===this.subjectChoice.value);
  }
  changeSubject() {
    this.teacherChoice.reset();
    if (this.availableTeachers.length===1) this.teacherChoice.setValue(this.availableTeachers[0].teacherId);
    this.changeTeacher();
  }
  changeTeacher() {
    const option=this.availableTeachers.find(o=>o.teacherId===this.teacherChoice.value);
    this.lessonChoice.setValue(option ? option.subjectId+'/'+option.teacherId : '');
    this.setLesson();
    this.scheduleForm.updateValueAndValidity();
  }
  readonly lessonChoice = new FormControl('', { nonNullable: true, validators: [Validators.required] });
  readonly shiftFilter = new FormControl('', { nonNullable: true });
  selectingLesson = false;
  pointChange: { item: RoomSchedule; date: string } | null = null;
  readonly pointForm = new FormGroup({
    mode: new FormControl('MOVE', { nonNullable: true, validators: [Validators.required] }),
    startTime: new FormControl('', { nonNullable: true, validators: [timeOfDay] }),
    endTime: new FormControl('', { nonNullable: true, validators: [timeOfDay] })
  });
  private optionsRequest = 0;
  private existingLesson: RoomSchedule | null = null;
  newEvent = false;
  editingEventId = '';
  selectedEvent: SchoolEvent | null = null;
  newSchedule = false;
  editingScheduleId = '';
  private readonly errorState = signal('');
  get error(): string {
    return this.errorState();
  }
  set error(value: string) {
    this.errorState.set(value);
  }
  private readonly busyState = signal(false);
  get busy(): boolean {
    return this.busyState();
  }
  set busy(value: boolean) {
    this.busyState.set(value);
  }
  rooms = signal<any[]>([]);
  schedules = signal<RoomSchedule[]>([]);
  schedulesReady = false;
  events = signal<SchoolEvent[]>([]);
  days = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  roomDays = this.days.slice(0, 5);
  eventForm: FormGroup;
  scheduleForm: FormGroup;
  roomFilter: FormControl;
  eventTitle: FormControl;
  eventDate: FormControl;
  eventCategory: FormControl;
  eventSection: FormControl;
  classroomId: FormControl;
  subject: FormControl;
  teacherName: FormControl;
  dayOfWeek: FormControl;
  startTime: FormControl;
  endTime: FormControl;
  constructor(private calendar: CalendarService, private shifts: ShiftService) {
    this.roomFilter = new FormControl<string>('', {
      nonNullable: true
    });
    this.eventTitle = new FormControl<string>('', {
      nonNullable: true,
      validators: [notBlank, Validators.required, Validators.maxLength(255)]
    });
    this.eventDate = new FormControl<string>('', {
      nonNullable: true,
      validators: [Validators.required]
    });
    this.eventCategory = new FormControl<string>('GENERAL', {
      nonNullable: true,
      validators: [Validators.required]
    });
    this.eventSection = new FormControl<string>('GENERAL', {
      nonNullable: true,
      validators: [Validators.required]
    });
    this.classroomId = new FormControl<string>('', {
      nonNullable: true,
      validators: [Validators.required]
    });
    this.subject = new FormControl<string>('', {
      nonNullable: true,
      validators: [notBlank, Validators.required, Validators.maxLength(255)]
    });
    this.teacherName = new FormControl<string>('', {
      nonNullable: true,
      validators: [notBlank, Validators.required, Validators.maxLength(255)]
    });
    this.dayOfWeek = new FormControl<number>(1, {
      nonNullable: true,
      validators: [integer, Validators.required, Validators.min(1), Validators.max(5)]
    });
    this.startTime = new FormControl<string>('08:00', {
      nonNullable: true,
      validators: [timeOfDay, Validators.required]
    });
    this.endTime = new FormControl<string>('09:00', {
      nonNullable: true,
      validators: [timeOfDay, Validators.required]
    });
    this.eventForm = new FormGroup({
      eventTitle: this.eventTitle,
      eventDate: this.eventDate,
      eventCategory: this.eventCategory,
      eventSection: this.eventSection
    });
    this.scheduleForm = new FormGroup({
      classroomId: this.classroomId,
      subject: this.subject,
      teacherName: this.teacherName,
      dayOfWeek: this.dayOfWeek,
      startTime: this.startTime,
      endTime: this.endTime
    }, {
      validators: [scheduleOrder, group => {
        const value = group.getRawValue();
        const edited = this.schedules().find(item => item.id === this.editingScheduleId);
        if ((!edited && !this.scheduleYearLoaded) || !value.startTime || !value.endTime) return null;
        const cycleStart = edited?.validFrom ?? `${this.scheduleYear}-01-01`;
        const effective = cycleStart > this.today ? cycleStart : this.today;
        const end = edited?.validUntil ?? `${this.scheduleYear + 1}-01-01`;
        const conflict = this.schedules().some(item => item.id !== this.editingScheduleId
          && item.validUntil > effective && item.validFrom < end
          && item.dayOfWeek === Number(value.dayOfWeek)
          && (item.classroomId === value.classroomId || (item.teacherId && this.teacherChoice.value ? item.teacherId === this.teacherChoice.value : item.teacherName.trim().toLowerCase() === String(value.teacherName).trim().toLowerCase()))
          && value.startTime.padEnd(8, ':00') < item.endTime.padEnd(8, ':00')
          && item.startTime.padEnd(8, ':00') < value.endTime.padEnd(8, ':00'));
        return conflict ? { overlap: true } : null;
      }]
    });
  }
  ngOnInit(): void {
    this.loadAll();
    if (this.canEdit) this.tenant.getProfile().subscribe({
      next: response => {
        const year = Number((response.profile ?? response).academicYear);
        if (Number.isInteger(year) && year >= 2000 && year <= 2100) {
          this.scheduleYear = year;
          this.scheduleYearLoaded = true;
          this.scheduleForm.updateValueAndValidity();
        }
      },
      error: () => { /* La API sigue validando las superposiciones si el perfil no se pudo consultar. */ }
    });
  }
  openNewEvent(): void {
    if (!this.canEdit)
      return;
    this.openEventOn(this.today);
  }
  get canEdit(): boolean {
    return ['DIRECTOR', 'ADMINISTRATIVE'].includes(sessionStorage.getItem('current_user_role') || '');
  }
  get isTutor(): boolean {
    return sessionStorage.getItem('current_user_role') === 'TUTOR';
  }
  get isStudent(): boolean {
    return sessionStorage.getItem('current_user_role') === 'STUDENT';
  }
  get monthDate(): Date {
    const [year, month] = this.today.split('-').map(Number);
    return new Date(year, month - 1 + this.monthOffset, 1);
  }
  get monthLabel(): string {
    return this.monthDate.toLocaleDateString('es-AR', {
      month: 'long',
      year: 'numeric'
    });
  }
  get filteredSchedules(): RoomSchedule[] {
    return this.schedules().filter(x => (!this.roomFilter.value || x.classroomId === this.roomFilter.value)
      && this.visibleRoom(x.classroomId)).sort((a, b) => a.startTime.localeCompare(b.startTime));
  }

  get visibleRooms(): any[] {
    return this.rooms().filter(room => this.visibleRoom(room.id));
  }

  get roomWeek() {
    const current = new Date(this.today + 'T12:00:00Z');
    current.setUTCDate(current.getUTCDate() - ((current.getUTCDay() + 6) % 7) + this.weekOffset * 7);
    return this.roomDays.map((day, i) => {
      const value = new Date(current);
      value.setUTCDate(value.getUTCDate() + i);
      const date = value.toISOString().slice(0, 10);
      const events = this.events().filter(e => e.date === date);
      const closed = this.closed(events);
      return { day, date, events, closed, deadlines: this.deadlinesOn(date),
        entries: closed ? [] : this.onDate(date, i + 1) };
    });
  }

  get unlinkedSchedules() {
    return this.filteredSchedules.filter(s => (!s.teacherId || !s.subjectId) && s.validUntil > this.today);
  }
  get nextWeekOffset(): number | null {
    const start = this.roomWeek[0].date;
    const dates = this.filteredSchedules.map(s => {
      const d = new Date((s.validFrom > start ? s.validFrom : start) + 'T12:00:00Z');
      d.setUTCDate(d.getUTCDate() + (s.dayOfWeek - d.getUTCDay() + 7) % 7);
      return d.toISOString().slice(0,10) < s.validUntil ? d.getTime() : Infinity;
    });
    const days = (Math.min(...dates) - Date.parse(start + 'T12:00:00Z')) / 86400000;
    return Number.isFinite(days) && days >= 7 ? this.weekOffset + Math.floor(days / 7) : null;
  }
  get weekLabel(): string {
    const week = this.roomWeek;
    return this.shortDate(week[0].date) + ' – ' + this.shortDate(week[4].date);
  }

  shortDate(date: string): string { return date.slice(8, 10) + '/' + date.slice(5, 7); }

  private visibleRoom(id: string): boolean {
    const shift = this.rooms().find(r => r.id === id)?.shift;
    return !this.shiftFilter.value || shift === this.shiftFilter.value || shift === 'AMBOS';
  }

  changeShift(): void {
    if (!this.visibleRoom(this.roomFilter.value)) this.roomFilter.setValue('');
  }

  deadlinesOn(date: string): Deadline[] {
    return this.deadlines().filter(e => e.date === date && this.visibleRoom(e.roomId)
      && (!this.roomFilter.value || e.roomId === this.roomFilter.value));
  }

  private closed(events: SchoolEvent[]): boolean {
    return events.some(e => e.section === 'GENERAL' && ['FERIADO', 'SIN_CLASES'].includes(e.category));
  }

  private onDate(date: string, weekday: number) {
    return this.filteredSchedules.filter(s => s.dayOfWeek === weekday
      && date >= s.validFrom && date < s.validUntil).map(item => {
      const change = this.exceptions().find(ex => ex.scheduleId === item.id && ex.date === date);
      return { ...item, startTime: change?.startTime ?? item.startTime, endTime: change?.endTime ?? item.endTime,
        changed: !!change, cancelled: !!change && !change.startTime };
    }).sort((a,b) => a.startTime.localeCompare(b.startTime));
  }
  get monthCells(): {
    date: string;
    day: number;
    inMonth: boolean;
    events: SchoolEvent[];
    entries: ReturnType<Calendar['onDate']>;
  }[] {
    const first = this.monthDate;
    const padding = (first.getDay() + 6) % 7;
    const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const cells = [];
    const total = Math.ceil((count + padding) / 7) * 7;
    for (let i = 0;i < total;i++) {
      const d = new Date(first.getFullYear(), first.getMonth(), i - padding + 1);
      const date = [
        d.getFullYear(),
        String(d.getMonth() + 1).padStart(2, '0'),
        String(d.getDate()).padStart(2, '0')
      ].join('-');
      const dayOfWeek = (d.getDay() + 6) % 7 + 1;
      cells.push({
        date,
        day: d.getDate(),
        inMonth: d.getMonth() === first.getMonth(),
        events: this.events().filter(e => e.date === date),
        entries: this.closed(this.events().filter(e => e.date === date)) ? [] : this.onDate(date, dayOfWeek)
      });
    }
    return this.section === 'rooms' ? cells.filter(cell => {
      const day = new Date(cell.date + 'T12:00:00').getDay();
      return day !== 0 && day !== 6;
    }) : cells;
  }
  roomName(id: string): string {
    return this.rooms().find(r => r.id === id)?.name || 'Aula sin nombre';
  }
  loadAll(): void {
    this.error = '';
    this.schedulesReady = false;
    this.calendar.getEvents().subscribe({
      next: a => this.events.set(a),
      error: () => this.error = 'No se pudo cargar el calendario escolar.'
    });
    this.shifts.getClassroomsConfig().subscribe({
      next: a => this.rooms.set(a),
      error: () => this.error = 'No se pudo cargar el catálogo de aulas.'
    });
    this.shifts.getClassSchedules().subscribe({
      next: a => {
        this.schedules.set(a);
        this.schedulesReady = true;
        this.scheduleForm.updateValueAndValidity();
      },
      error: () => this.error = 'No se pudieron cargar los horarios.'
    });
    this.http.get<LessonException[]>('/api/v1/class-schedules/exceptions', { headers: getMultiTenantHeaders() })
      .subscribe({ next: data => this.exceptions.set(data), error: e => this.error = apiErrorMessage(e, 'No se pudieron cargar los cambios puntuales') });
    if (this.campus) {
      this.http.get<Deadline[]>('/api/v1/calendar/deadlines', { headers: getMultiTenantHeaders() })
        .subscribe({ next: data => this.deadlines.set(data), error: e => this.error = apiErrorMessage(e, 'No se pudieron cargar las entregas') });
    }
  }
  saveEvent(): void {
    this.eventForm.markAllAsTouched();
    if (this.eventForm.invalid) {
      this.error = "Corregí los campos marcados.";
      return;
    }
    if (this.busy)
      return;
    if (!this.canEdit)
      return;
    this.busy = true;
    const payload = {
      title: this.eventTitle.value.trim(),
      date: this.eventDate.value,
      category: this.eventCategory.value,
      section: this.eventSection.value
    };
    const request = this.editingEventId ? this.calendar.updateEvent(this.editingEventId, payload)
      : this.calendar.createEvent(payload);
    request.subscribe({
      next: () => {
        this.busy = false;
        this.newEvent = false;
        this.eventTitle.setValue('');
        this.loadAll();
      },
      error: () => {
        this.busy = false;
        this.error = 'No se pudo registrar el evento.';
      }
    });
  }
  openEventOn(date: string): void {
    if (!this.canEdit)
      return;
    this.error = '';
    this.editingEventId = '';
    this.eventForm.reset({ eventDate: date, eventTitle: '', eventCategory: 'GENERAL', eventSection: 'GENERAL' });
    this.newEvent = true;
  }
  editEvent(event: SchoolEvent): void {
    if (!this.canEdit) return;
    this.openEventOn(event.date);
    this.editingEventId = event.id;
    this.eventForm.reset({ eventDate: event.date, eventTitle: event.title, eventCategory: event.category, eventSection: event.section });
    this.selectedEvent = null;
  }
  viewEvent(event: SchoolEvent): void {
    this.selectedEvent = event;
  }
  async removeEvent(id: string): Promise<void> {
    if (!this.canEdit || !(await this.dialogs.confirm('¿Eliminar este evento?')))
      return;
    this.calendar.deleteEvent(id).subscribe({
      next: () => this.loadAll(),
      error: () => this.error = 'No se pudo eliminar el evento.'
    });
  }
  openSchedule(record?: RoomSchedule): void {
    this.error = '';
    this.newSchedule = true;
    this.editingScheduleId = record?.id || '';
    this.existingLesson = record ?? null;
    this.classroomId.setValue(record?.classroomId || this.roomFilter.value || this.rooms()[0]?.id || '');
    this.subject.setValue(record?.subject || '');
    this.teacherName.setValue(record?.teacherName || '');
    this.dayOfWeek.setValue(record?.dayOfWeek || 1);
    this.startTime.setValue(record?.startTime?.slice(0, 5) || '08:00');
    this.endTime.setValue(record?.endTime?.slice(0, 5) || '09:00');
    this.loadOptions();
  }

  get keepLegacy(): boolean {
    return !!this.existingLesson && !this.existingLesson.subjectId &&
      this.existingLesson.classroomId === this.classroomId.value;
  }

  get legacyLabel(): string {
    return this.existingLesson ? this.existingLesson.subject + ' · ' + this.existingLesson.teacherName : '';
  }

  loadOptions(): void {
    const request = ++this.optionsRequest;
    this.selectingLesson = false;
    this.lessonChoice.reset();
    this.lessonOptions.set([]);
    this.subjectChoice.reset();
    this.teacherChoice.reset();
    this.setLesson();
    if (!this.classroomId.value) return;
    this.selectingLesson = true;
    this.http.get<LessonOption[]>('/api/v1/class-schedules/options', { headers: getMultiTenantHeaders(),
      params: { classroomId: this.classroomId.value } }).subscribe({
      next: options => {
        if (request !== this.optionsRequest) return;
        this.selectingLesson = false;
        this.lessonOptions.set(options);
        const current = this.existingLesson;
        if (current?.subjectId && options.some(o => o.subjectId === current.subjectId && o.teacherId === current.teacherId)) {
          this.subjectChoice.setValue(current.subjectId);
          this.teacherChoice.setValue(current.teacherId!);
          this.lessonChoice.setValue(current.subjectId + '/' + current.teacherId);
        } else if (!current && this.availableSubjects.length === 1) {
          this.subjectChoice.setValue(this.availableSubjects[0][0]);
          this.changeSubject();
        } else if (this.keepLegacy) {
          this.lessonChoice.setValue('');
        }
        this.setLesson();
      },
      error: e => {
        if (request !== this.optionsRequest) return;
        this.selectingLesson = false;
        this.error = apiErrorMessage(e, 'No se pudieron cargar las materias asignadas');
      }
    });
  }

  setLesson(): void {
    const option = this.lessonOptions().find(o => o.subjectId + '/' + o.teacherId === this.lessonChoice.value);
    this.subject.setValue(option?.subject ?? (this.keepLegacy && this.lessonChoice.value === 'legacy' ? this.existingLesson?.subject : '') ?? '');
    this.teacherName.setValue(option?.teacherName ?? (this.keepLegacy && this.lessonChoice.value === 'legacy' ? this.existingLesson?.teacherName : '') ?? '');
  }
  saveSchedule(): void {
    if (!this.schedulesReady) {
      this.error = 'Esperá a que se carguen los horarios para comprobar superposiciones.';
      return;
    }
    this.scheduleForm.markAllAsTouched();
    this.lessonChoice.markAsTouched();
    if (this.selectingLesson || this.lessonChoice.invalid || !this.availableTeachers.some(o => o.teacherId === this.teacherChoice.value)) {
      this.error = 'Elegí la materia y el docente asignado.';
      return;
    }
    if (this.scheduleForm.invalid) {
      this.error = "Corregí los campos marcados.";
      return;
    }
    if (this.busy)
      return;
    if (!this.canEdit)
      return;
    this.error = '';
    this.busy = true;
    const item = {
      classroomId: this.classroomId.value,
      subject: this.subject.value.trim(),
      teacherName: this.teacherName.value.trim(),
      subjectId: this.lessonChoice.value.includes('/') ? this.lessonChoice.value.split('/')[0] : null,
      teacherId: this.lessonChoice.value.includes('/') ? this.lessonChoice.value.split('/')[1] : null,
      dayOfWeek: Number(this.dayOfWeek.value),
      startTime: this.startTime.value,
      endTime: this.endTime.value
    };
    this.shifts.saveClassSchedule(item, this.editingScheduleId || undefined).subscribe({
      next: () => {
        this.busy = false;
        this.newSchedule = false;
        this.loadAll();
      },
      error: (err) => {
        this.busy = false;
        this.error = err.status === 409 ? 'Superposición: el aula o docente ya tiene un horario en ese momento.' : 'No se pudo guardar el horario.';
      }
    });
  }

  editOne(item: RoomSchedule, date: string): void {
    this.error = '';
    this.pointChange = { item, date };
    this.pointForm.reset({ mode: 'MOVE', startTime: item.startTime.slice(0, 5), endTime: item.endTime.slice(0, 5) });
  }

  saveOne(): void {
    const change = this.pointChange;
    if (!change || this.busy) return;
    const { mode, startTime, endTime } = this.pointForm.getRawValue();
    if (mode === 'MOVE' && (this.pointForm.invalid || !startTime || !endTime || startTime >= endTime)) {
      this.error = 'Ingresá una franja con hora de inicio anterior a la hora de fin.';
      return;
    }
    const target = '/api/v1/class-schedules/' + encodeURIComponent(change.item.id) + '/exceptions/' + change.date;
    const options = { headers: getMultiTenantHeaders() };
    this.busy = true;
    this.error = '';
    const request = mode === 'RESTORE' ? this.http.delete(target, options)
      : this.http.put(target, mode === 'CANCEL' ? { startTime: null, endTime: null } : { startTime, endTime }, options);
    request.subscribe({
      next: () => { this.busy = false; this.pointChange = null; this.loadAll(); },
      error: e => { this.busy = false; this.error = apiErrorMessage(e, 'No se pudo cambiar la clase'); }
    });
  }
  async removeSchedule(id: string): Promise<void> {
    if (!this.canEdit || !(await this.dialogs.confirm('¿Dar de baja este horario a partir de hoy? Se conservarán las fechas anteriores.')))
      return;
    this.shifts.deleteClassSchedule(id).subscribe({
      next: () => this.loadAll(),
      error: () => this.error = 'No se pudo eliminar el horario.'
    });
  }
  async confirmDiscard(form: {
    dirty?: boolean | null;
  } | null | undefined, target: string): Promise<void> {
    if (form?.dirty && !(await this.dialogs.confirm('Tenés cambios sin guardar. ¿Querés descartarlos?', 'Descartar cambios')))
      return;
    this.formCdr.markForCheck();
    if (target === 'dismissed') {
      (this as any).dismissed?.emit();
    }
    else {
      (this as any)[target] = false;
      this.formCdr.markForCheck();
    }
  }
}
