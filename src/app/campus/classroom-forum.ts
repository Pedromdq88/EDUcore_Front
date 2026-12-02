import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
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
  styleUrl: './classroom-forum.css'
})
export class ClassroomForum implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly url = '/api/v1/classroom-spaces';
  private boardRequest = 0;
  private deliveryRequest = 0;
  readonly role = sessionStorage.getItem('current_user_role');
  readonly spaces = signal<ClassroomSpace[]>([]);
  readonly selected = signal<ClassroomSpace | null>(null);
  readonly board = signal<Board>({ folders: [], materials: [] });
  readonly path = signal<Folder[]>([]);
  readonly folderId = computed(() => this.path().at(-1)?.id ?? null);
  readonly folders = computed(() => this.board().folders.filter(folder => folder.parentId === this.folderId()));
  readonly materials = computed(() => this.board().materials.filter(item => item.folderId === this.folderId()));
  readonly material = signal<Material | null>(null);
  readonly deliveries = signal<Delivery[]>([]);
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
      || dueDate < schoolDate() || dueDate > '2100-12-31')) return { dueDate: true };
    return body.trim() || resourceUrl.trim() || file ? null : { material: true };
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

  ngOnInit(): void {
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
    this.reviewing.set(null);
    this.submission.reset();
    this.loadDeliveries(item);
  }

  openEditor(mode: 'folder' | 'material'): void {
    this.error.set('');
    this.folderForm.reset();
    this.editor.reset();
    this.editorMode.set(mode);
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
    this.http.post<void>(this.spaceUrl(space) + '/materials', data, { headers: getMultiTenantHeaders().delete('Content-Type') })
      .pipe(finalize(() => this.busy.set(false))).subscribe({
        next: () => { this.editorMode.set(null); this.loadBoard(space); },
        error: e => this.report(e, 'No se pudo publicar')
      });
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
    this.http.put<void>(target + '/submission', this.multipart({ body }, file), {
      headers: getMultiTenantHeaders().delete('Content-Type')
    })
      .pipe(finalize(() => this.busy.set(false))).subscribe({
        next: () => { this.submission.reset(); this.loadDeliveries(item); },
        error: e => this.report(e, 'No se pudo guardar la entrega')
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
      this.review.getRawValue(), { headers: getMultiTenantHeaders() }).pipe(finalize(() => this.busy.set(false))).subscribe({
        next: () => { this.reviewing.set(null); this.loadDeliveries(item); },
        error: e => this.report(e, 'No se pudo guardar la corrección')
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
