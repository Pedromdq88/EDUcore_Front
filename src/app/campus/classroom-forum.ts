import { UiDialogService } from '../services/ui-dialog/ui-dialog';
import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, ElementRef, viewChild, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { ActivatedRoute } from '@angular/router';
import { getMultiTenantHeaders } from '../services/tenant/tenant';
import { apiErrorMessage } from '../utils/forms/api-error';
import { schoolDate } from '../utils/school-date';
import { notBlank } from '../validators/form.validator';

type Kind = 'TASK' | 'NOTICE' | 'CONTENT';
type DeliveryStatus = 'PENDING' | 'MISSING' | 'LATE' | 'SUBMITTED';

interface ClassroomSpace {
  classroomId: string;
  classroomName: string;
  shift: string;
  subjectId: string;
  subjectName: string;
  academicYear: number;
  canPublish: boolean;
}

interface Folder {
  id: string;
  parentId: string | null;
  name: string;
}

interface Material {
  id: string;
  folderId: string | null;
  kind: Kind;
  title: string;
  body: string;
  resourceUrl: string | null;
  fileName: string | null;
  dueDate: string | null;
  authorName: string;
  createdAt: string;
}

interface Board {
  folders: Folder[];
  materials: Material[];
}

interface EditRecord {
  id: number; postId: string; editedAt: string; editor: string; changes: string;
}
interface Delivery {
  studentId: string;
  studentName: string;
  status: DeliveryStatus;
  body: string | null;
  fileName: string | null;
  submittedAt: string | null;
  grade: number | null;
  feedback: string | null;
  reviewedAt: string | null;
}

const fileExtensions = '.pdf,.png,.jpg,.jpeg,.webp,.txt,.docx,.xlsx,.pptx,.odt,.ods,.odp';

function validFile(file: File | null): boolean {
  if (!file) return true;
  const dot = file.name.lastIndexOf('.');
  return file.size > 0 && file.size <= 5 * 1024 * 1024 && file.name.length <= 180 && dot > 0 &&
    fileExtensions.split(',').includes(file.name.slice(dot).toLowerCase());
}

@Component({
  selector: 'app-classroom-forum',
  imports: [DatePipe, ReactiveFormsModule],
  templateUrl: './classroom-forum.html',
  styleUrls: [
    './classroom-forum.css',
    './classroom-forum.deliveries.css',
    './classroom-forum.roster.css',
    './classroom-forum.dialogs.css'
  ]
})
export class ClassroomForum implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly url = '/api/v1/classroom-spaces';
  private boardRequest = 0;
  private deliveryRequest = 0;
  readonly role = sessionStorage.getItem('current_user_role');
  readonly spaces = signal<ClassroomSpace[]>([]);
  readonly roomFilter = signal('');
  readonly roomChoices = computed(() => Array.from(new Map(
    this.spaces().map(space => [this.roomKey(space), space])
  ).values()));
  readonly filteredSpaces = computed(() => this.spaces().filter(space =>
    !this.roomFilter() || this.roomKey(space) === this.roomFilter()));
  readonly selected = signal<ClassroomSpace | null>(null);
  readonly board = signal<Board>({ folders: [], materials: [] });
  readonly path = signal<Folder[]>([]);
  readonly folderId = computed(() => this.path().at(-1)?.id ?? null);
  readonly folders = computed(() => this.board().folders.filter(folder => folder.parentId === this.folderId()));
  readonly materials = computed(() => this.board().materials.filter(item => item.folderId === this.folderId()));
  readonly material = signal<Material | null>(null);
  private readonly dialogs = inject(UiDialogService);
  readonly removed = signal<Array<EditRecord & {
    snapshot: { kind: Kind; title: string; author: string; body?: string; link?: string; due?: string; file?: string }
  }>>([]);
  readonly history = signal<Record<string, { id: number; editedAt: string; editor: string; fields: {label: string; before: string; after: string}[] }[]>>({});
  readonly historyError = signal('');
  private loadHistory(space: ClassroomSpace, request: number): void {
    this.removed.set([]);
    this.history.set({});
    this.historyError.set('');
    if (this.role !== 'DIRECTOR') return;
    this.http.get<EditRecord[]>(this.spaceUrl(space) + '/edit-history', { headers: getMultiTenantHeaders() }).subscribe({
      next: records => {
        if (request !== this.boardRequest) return;
        const grouped: ReturnType<typeof this.history> = {};
        const deleted: ReturnType<typeof this.removed> = [];
        for (const entry of records) {
          const changes = JSON.parse(entry.changes);
          if (changes.action === 'DELETE') { deleted.push({ ...entry, snapshot: changes }); continue; }
          const labels = { title: 'Título', body: 'Texto', link: 'Enlace', due: 'Fecha límite', file: 'Adjunto' };
          const fields = Object.entries(labels).flatMap(([key, label]) => {
            const [before, after] = changes[key];
            return before !== after || (key === 'file' && changes.fileChanged)
              ? [{ label, before: before || 'Sin valor', after: after || 'Sin valor' }] : [];
          });
          (grouped[entry.postId] ??= []).push({ ...entry, fields });
        }
        this.removed.set(deleted);
        this.history.set(grouped);
      },
      error: () => { if (request === this.boardRequest) this.historyError.set('No se pudo cargar el historial de edición.'); }
    });
  }

  readonly deliveries = signal<Delivery[]>([]);
  readonly deliveryFilter = signal<'all' | 'submitted' | 'late' | 'missing' | 'overdue' | 'review' | 'done'>('all');
  readonly studentSearch = signal('');
  readonly replacing = signal(false);
  readonly sentMessage = signal('');
  private readonly schoolDay = signal(schoolDate());
  private readonly destroy = inject(DestroyRef);
  readonly currentDeliveries = computed(() => {
    const due = this.material()?.dueDate;
    return this.deliveries().map(d => d.status === 'PENDING' && due && due < this.schoolDay()
      ? { ...d, status: 'MISSING' as const } : d);
  });
  readonly deliveryGroups = computed(() => {
    const all = this.currentDeliveries();
    return {
      all,
      submitted: all.filter(d => !!d.submittedAt),
      late: all.filter(d => d.status === 'LATE'),
      missing: all.filter(d => d.status === 'PENDING' || d.status === 'MISSING'),
      overdue: all.filter(d => d.status === 'MISSING'),
      review: all.filter(d => !!d.submittedAt && !d.reviewedAt),
      done: all.filter(d => !!d.reviewedAt)
    };
  });
  readonly filterOptions = [
    { key: 'all', label: 'Todos' }, { key: 'submitted', label: 'Entregaron' }, { key: 'missing', label: 'Sin entrega' },
    { key: 'overdue', label: 'Vencidas sin entregar' }, { key: 'late', label: 'Fuera de plazo' }, { key: 'review', label: 'Por corregir' }, { key: 'done', label: 'Corregidos' }
  ] as const;
  readonly visibleDeliveries = computed(() => {
    if (this.role !== 'TEACHER') return this.currentDeliveries();
    const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const query = normalize(this.studentSearch().trim());
    return this.deliveryGroups()[this.deliveryFilter()].filter(d => normalize(d.studentName).includes(query));
  });
  readonly deliveryLoading = signal(false);
  readonly reviewing = signal<Delivery | null>(null);
  readonly loading = signal(true);
  readonly loadingBoard = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly deliveryError = signal('');
  readonly editorMode = signal<'folder' | 'material' | null>(null);
  readonly attachmentTypes = fileExtensions;
  readonly today = schoolDate;
  readonly shifts: Record<string, string> = { MANANA: 'Mañana', TARDE: 'Tarde', AMBOS: 'Ambos turnos' };
  readonly kinds: Record<Kind, string> = { TASK: 'Tarea', NOTICE: 'Aviso', CONTENT: 'Material' };
  readonly statuses: Record<DeliveryStatus, string> = {
    PENDING: 'Pendiente', MISSING: 'No entregada', LATE: 'Entregada fuera de tiempo', SUBMITTED: 'Entregada'
  };

  readonly folderForm = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required, notBlank, Validators.maxLength(100)] })
  });
  readonly editingTask = signal<Material | null>(null);
  readonly editor = new FormGroup({
    kind: new FormControl<Kind>('TASK', {
      nonNullable: true, validators: [Validators.required, Validators.pattern(/^(TASK|NOTICE|CONTENT)$/)]
    }),
    title: new FormControl('', { nonNullable: true, validators: [Validators.required, notBlank, Validators.maxLength(150)] }),
    body: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(8000)] }),
    resourceUrl: new FormControl('', { nonNullable: true, validators: [
      Validators.maxLength(2048), Validators.pattern(/^https?:\/\/[^\s]+$/i)
    ] }),
    dueDate: new FormControl('', { nonNullable: true }),
    file: new FormControl<File | null>(null, control => validFile(control.value) ? null : { file: true })
  }, { validators: group => {
    const { kind, dueDate, body, resourceUrl, file } = group.getRawValue();
    if (kind === 'TASK' && dueDate && (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)
      || (dueDate < schoolDate() && dueDate !== this.editingTask()?.dueDate) || dueDate > '2100-12-31')) return { dueDate: true };
    return body.trim() || resourceUrl.trim() || file || this.editingTask()?.fileName ? null : { material: true };
  } });
  readonly submission = new FormGroup({
    body: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(8000)] }),
    file: new FormControl<File | null>(null, control => validFile(control.value) ? null : { file: true })
  }, { validators: group => {
    const { body, file } = group.getRawValue();
    return body.trim() || file ? null : { submission: true };
  } });
  readonly review = new FormGroup({
    grade: new FormControl<number | null>(null, [Validators.min(0), Validators.max(10),
      Validators.pattern(/^\d+(?:\.\d{1,2})?$/)]),
    feedback: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(4000)] })
  }, { validators: group => {
    const { grade, feedback } = group.getRawValue();
    return grade != null || feedback.trim() ? null : { review: true };
  } });

  roomKey(space: ClassroomSpace): string {
    return [space.classroomId, space.shift, space.academicYear].join('/');
  }

  filterRoom(key: string): void {
    this.roomFilter.set(key);
    const options = this.filteredSpaces();
    if (key && options.length && !options.includes(this.selected()!)) this.select(options[0]);
  }

  applyDeliveryFilter(key: string): void {
    const option = this.filterOptions.find(o => o.key === key);
    if (option) this.deliveryFilter.set(option.key);
  }

  refreshRoster(): void {
    const task = this.material();
    if (task && !this.busy() && !this.deliveryLoading()) this.loadDeliveries(task);
  }

  ngOnInit(): void {
    const timer = window.setInterval(() => this.schoolDay.set(schoolDate()), 60000);
    this.destroy.onDestroy(() => window.clearInterval(timer));
    this.http.get<ClassroomSpace[]>(this.url, { headers: getMultiTenantHeaders() })
      .pipe(finalize(() => this.loading.set(false))).subscribe({
        next: spaces => {
          this.spaces.set(spaces);
          const params = this.route?.snapshot.queryParamMap;
          const target = spaces.find(space => params?.get('classroomId') === space.classroomId
            && params?.get('subjectId') === space.subjectId);
          if (target) this.select(target);
          else if (spaces.length === 1) this.select(spaces[0]);
        },
        error: e => this.report(e, 'No se pudieron cargar los espacios')
      });
  }

  select(space: ClassroomSpace): void {
    if (this.busy() || this.selected() === space) return;
    this.selected.set(space);
    this.board.set({ folders: [], materials: [] });
    this.navigate([]);
    this.loadBoard(space);
  }

  navigate(folders: Folder[]): void {
    if (this.busy()) return;
    this.error.set('');
    this.draftStatus.set('');
    this.path.set(folders);
    this.material.set(null);
    this.deliveries.set([]);
    this.deliveryRequest++;
    this.deliveryLoading.set(false);
    this.editorMode.set(null);
    this.reviewing.set(null);
  }

  openMaterial(item: Material): void {
    if (this.busy()) return;
    this.error.set('');
    this.editorMode.set(null);
    this.material.set(item);
    this.deliveryFilter.set('all');
    this.studentSearch.set('');
    this.replacing.set(false);
    this.sentMessage.set('');
    this.reviewing.set(null);
    this.submission.reset();
    this.loadDeliveries(item);
  }

  openEditor(mode: 'folder' | 'material'): void {
    this.error.set('');
    this.editingTask.set(null);
    this.folderForm.reset();
    this.draftStatus.set('');
    this.editor.reset();
    this.editorMode.set(mode);
  }

  editTask(item: Material): void {
    this.navigate(this.path());
    this.openEditor('material');
    this.editingTask.set(item);
    this.editor.patchValue({ kind: item.kind, title: item.title, body: item.body,
      resourceUrl: item.resourceUrl ?? '', dueDate: item.dueDate ?? '' });
  }

  async deleteTask(item: Material): Promise<void> {
    const space = this.selected();
    const url = this.materialUrl();
    if (!url || !space?.canPublish || this.busy() || this.material()?.id !== item.id) return;
    const accepted = await this.dialogs.confirm(
      '«' + item.title + '» dejará de estar disponible para el aula. Dirección conservará un registro de la eliminación.',
      item.kind === 'NOTICE' ? 'Eliminar aviso' : 'Eliminar tarea', true, 'Sí, eliminar');
    if (!accepted || this.busy() || this.selected() !== space || this.materialUrl() !== url) return;
    this.busy.set(true);
    this.http.delete<void>(url, { headers: getMultiTenantHeaders() })
      .pipe(finalize(() => this.busy.set(false))).subscribe({
        next: () => { this.material.set(null); this.loadBoard(space); },
        error: e => void this.dialogs.notify(apiErrorMessage(e, 'No se pudo eliminar la publicación'), 'No se pudo eliminar')
      });
  }

  createFolder(): void {
    const space = this.selected();
    if (!space?.canPublish || this.busy()) return;
    this.folderForm.markAllAsTouched();
    if (this.folderForm.invalid) return;
    this.busy.set(true);
    this.error.set('');
    this.http.post<Folder>(this.spaceUrl(space) + '/folders', {
      parentId: this.folderId(), name: this.folderForm.controls.name.value
    }, { headers: getMultiTenantHeaders() }).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: folder => {
        this.editorMode.set(null);
        this.board.update(board => ({ ...board, folders: [...board.folders, folder]
          .sort((a, b) => a.name.localeCompare(b.name, 'es')) }));
      },
      error: e => this.report(e, 'No se pudo crear la carpeta')
    });
  }

  pickFile(control: FormControl<File | null>, event: Event): void {
    const input = event.target as HTMLInputElement;
    control.setValue(input.files?.[0] ?? null);
    control.markAsTouched();
  }

  readonly draftStatus = signal('');
  private draftUrl(space: ClassroomSpace): string {
    return '/api/v1/auth/activity/draft/' + [space.academicYear, space.classroomId,
      space.subjectId, this.folderId() ?? 'root'].map(encodeURIComponent).join('/');
  }

  async draft(action: 'save' | 'open' | 'discard'): Promise<void> {
    const space = this.selected();
    if (!space?.canPublish || this.busy() || this.editingTask() && this.editorMode()) return;
    const url = this.draftUrl(space);
    const options = { headers: getMultiTenantHeaders() };
    if (action !== 'open') {
      const yes = await this.dialogs.confirm(action === 'save'
        ? 'Se reemplazará tu borrador de esta carpeta. Los archivos se adjuntan al publicar.'
        : 'Se eliminará tu borrador de esta carpeta. Las publicaciones no cambian.',
        action === 'save' ? 'Guardar borrador' : 'Eliminar borrador', action === 'discard',
        action === 'save' ? 'Guardar' : 'Eliminar');
      if (!yes || this.destroy.destroyed || this.busy() || this.selected() !== space || this.draftUrl(space) !== url) return;
    }
    this.busy.set(true);
    this.error.set('');
    this.draftStatus.set('');
    const error = (e: unknown) => this.report(e, 'No se pudo acceder al borrador');
    if (action === 'open') {
      this.http.get<{kind: Kind; title: string; body: string; resourceUrl: string; dueDate: string | null}[]>(url, options)
        .pipe(finalize(() => this.busy.set(false))).subscribe({ error, next: ([item]) => {
          if (!item) { this.draftStatus.set('No hay borrador en esta carpeta.'); return; }
          this.openEditor('material');
          this.editor.patchValue({...item, dueDate: item.dueDate ?? ''});
          this.draftStatus.set('Borrador privado. Volvé a adjuntar el archivo antes de publicar.');
        }});
      return;
    }
    const {file, dueDate, ...fields} = this.editor.getRawValue();
    const request = action === 'save'
      ? this.http.put<void>(url, {...fields, dueDate: fields.kind === 'TASK' && dueDate || null}, options)
      : this.http.delete<void>(url, options);
    request.pipe(finalize(() => this.busy.set(false))).subscribe({ error, next: () => {
      this.draftStatus.set(action === 'save' ? 'Borrador privado guardado sin archivos. Se conserva al publicar.' : 'Borrador eliminado.');
    }});
  }


  publish(): void {
    const space = this.selected();
    if (!space?.canPublish || this.busy()) return;
    this.editor.markAllAsTouched();
    if (this.editor.invalid) return;
    const { file, dueDate, ...values } = this.editor.getRawValue();
    const data = this.multipart({ ...values, folderId: this.folderId(),
      dueDate: values.kind === 'TASK' && dueDate ? dueDate : null }, file);
    this.busy.set(true);
    this.error.set('');
    const editing = this.editingTask();
    const url = this.spaceUrl(space) + '/materials' + (editing ? '/' + encodeURIComponent(editing.id) : '');
    this.http.request<void>(editing ? 'PUT' : 'POST', url, { body: data, headers: getMultiTenantHeaders().delete('Content-Type') })
      .pipe(finalize(() => this.busy.set(false))).subscribe({
        next: () => { this.editorMode.set(null); this.loadBoard(space); },
        error: e => this.report(e, 'No se pudo publicar')
      });
  }

  readonly dialogDelivery = signal<Delivery | null>(null);
  private readonly deliveryDialog = viewChild<ElementRef<HTMLDialogElement>>('deliveryDialog');

  openDeliveryDialog(delivery: Delivery): void {
    if (this.busy()) return;
    this.error.set('');
    this.dialogDelivery.set(delivery);
    if (this.role === 'TEACHER') this.startReview(delivery);
    else this.replaceDelivery(delivery);
    this.deliveryDialog()?.nativeElement.showModal();
  }

  cancelDeliveryDialog(event: Event): void {
    if (this.busy()) event.preventDefault();
  }

  readonly deliveryConflict = signal(false);

  private deliveryFailure(error: {status: number}, message: string): void {
    this.report(error, message);
    this.deliveryConflict.set(error.status === 409);
  }

  clearDeliveryDialog(): void {
    const item = this.material();
    if (item && this.deliveryConflict()) {
      this.error.set('');
      this.loadDeliveries(item);
    }
    this.deliveryConflict.set(false);
    this.dialogDelivery.set(null);
    this.reviewing.set(null);
    this.replacing.set(false);
  }

  replaceDelivery(delivery: Delivery): void {
    this.submission.reset({ body: delivery.body ?? '', file: null });
    this.replacing.set(true);
    this.sentMessage.set('');
  }

  submit(): void {
    const target = this.materialUrl();
    const item = this.material();
    if (!target || !item || this.role !== 'STUDENT' || this.busy()) return;
    this.submission.markAllAsTouched();
    if (this.submission.invalid) return;
    const { body, file } = this.submission.getRawValue();
    this.busy.set(true);
    this.error.set('');
    this.http.put<void>(target + '/submission', this.multipart({ body, submittedAt: this.dialogDelivery()?.submittedAt ?? null }, file), {
      headers: getMultiTenantHeaders().delete('Content-Type')
    })
      .pipe(finalize(() => this.busy.set(false))).subscribe({
        next: () => {
          this.submission.reset();
          this.replacing.set(false);
          this.deliveryDialog()?.nativeElement.close();
          this.sentMessage.set('Tu entrega quedó guardada.');
          this.loadDeliveries(item);
        },
        error: e => this.deliveryFailure(e, 'No se pudo guardar la entrega')
      });
  }

  startReview(delivery: Delivery): void {
    this.error.set('');
    this.review.reset({ grade: delivery.grade, feedback: delivery.feedback ?? '' });
    this.reviewing.set(delivery);
  }

  saveReview(): void {
    const target = this.materialUrl();
    const item = this.material();
    const delivery = this.reviewing();
    if (!target || !item || !delivery || this.busy()) return;
    this.review.markAllAsTouched();
    if (this.review.invalid) return;
    this.busy.set(true);
    this.error.set('');
    this.http.put<void>(target + '/submissions/' + encodeURIComponent(delivery.studentId) + '/review',
      { ...this.review.getRawValue(), submittedAt: delivery.submittedAt, reviewedAt: delivery.reviewedAt }, { headers: getMultiTenantHeaders() }).pipe(finalize(() => this.busy.set(false))).subscribe({
        next: () => { this.deliveryDialog()?.nativeElement.close(); this.reviewing.set(null); this.loadDeliveries(item); },
        error: e => this.deliveryFailure(e, 'No se pudo guardar la corrección')
      });
  }

  download(name: string, delivery?: Delivery): void {
    const target = this.materialUrl();
    if (!target) return;
    const filePath = delivery ? '/submissions/' + encodeURIComponent(delivery.studentId) + '/file' : '/file';
    this.error.set('');
    this.http.get(target + filePath, { headers: getMultiTenantHeaders(), responseType: 'blob' }).subscribe({
      next: file => {
        const url = URL.createObjectURL(file);
        const link = document.createElement('a');
        link.href = url;
        link.download = name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      error: e => this.report(e, 'No se pudo descargar el archivo')
    });
  }

  private loadBoard(space: ClassroomSpace): void {
    const request = ++this.boardRequest;
    this.loadHistory(space, request);
    this.loadingBoard.set(true);
    this.http.get<Board>(this.spaceUrl(space) + '/board', { headers: getMultiTenantHeaders() }).subscribe({
      next: board => {
        if (request !== this.boardRequest) return;
        this.board.set(board);
        this.loadingBoard.set(false);
      },
      error: e => {
        if (request !== this.boardRequest) return;
        this.report(e, 'No se pudo cargar la materia');
        this.loadingBoard.set(false);
      }
    });
  }

  private loadDeliveries(item: Material): void {
    const request = ++this.deliveryRequest;
    this.deliveries.set([]);
    this.deliveryError.set('');
    this.deliveryLoading.set(false);
    const target = this.materialUrl();
    if (!target || item.kind !== 'TASK' || !['TEACHER', 'STUDENT', 'TUTOR'].includes(this.role ?? '')) return;
    this.deliveryLoading.set(true);
    this.http.get<Delivery[]>(target + '/submissions', { headers: getMultiTenantHeaders() }).subscribe({
      next: deliveries => {
        if (request !== this.deliveryRequest) return;
        this.deliveries.set(deliveries);
        this.deliveryLoading.set(false);
      },
      error: e => {
        if (request !== this.deliveryRequest) return;
        this.deliveryError.set(apiErrorMessage(e, 'No se pudieron cargar las entregas'));
        this.deliveryLoading.set(false);
      }
    });
  }

  private multipart(data: object, file: File | null): FormData {
    const request = new FormData();
    request.set('data', new Blob([JSON.stringify(data)], { type: 'application/json' }));
    if (file) request.set('file', file);
    return request;
  }

  private materialUrl(): string | null {
    const space = this.selected();
    const item = this.material();
    return space && item ? this.spaceUrl(space) + '/materials/' + encodeURIComponent(item.id) : null;
  }

  private spaceUrl(space: ClassroomSpace): string {
    return `${this.url}/${space.academicYear}/${encodeURIComponent(space.classroomId)}/${encodeURIComponent(space.subjectId)}`;
  }

  private report(error: unknown, fallback: string): void {
    this.error.set(apiErrorMessage(error, fallback));
  }
}
