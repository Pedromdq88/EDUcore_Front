import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { getMultiTenantHeaders } from '../services/tenant/tenant';
import { UiDialogService } from '../services/ui-dialog/ui-dialog';

interface Activity {
  id: number; year: number; roomId: string; room: string | null; shift: string;
  subjectId: string; subject: string | null; editorId: string; editor: string;
  at: string; title: string; deleted: boolean;
}
type Field = { label: string; before: string; after: string };
const control = () => new FormControl('', { nonNullable: true });

@Component({
  selector: 'app-publication-history',
  standalone: true,
  imports: [DatePipe, ReactiveFormsModule],
  templateUrl: './publication-history.html',
  styleUrl: './publication-history.css'
})
export class PublicationHistory {
  private readonly http = inject(HttpClient);
  private readonly dialogs = inject(UiDialogService);
  private readonly url = '/api/v1/classroom-spaces/history';
  readonly rows = signal<Activity[]>([]);
  readonly loading = signal(false);
  readonly failed = signal(false);
  readonly filters = new FormGroup({ roomId: control(), subjectId: control(), editorId: control(), year: control(), action: control() });
  private readonly values = toSignal(this.filters.valueChanges, {initialValue: this.filters.value});
  readonly limit = signal(20);
  readonly active = signal<number | null>(null);
  readonly fields = signal<Field[] | null>(null);
  readonly shifts: Record<string,string> = { MANANA:'Mañana', TARDE:'Tarde', AMBOS:'Ambos turnos' };
  readonly years = computed(() => [...new Set(this.rows().map(r => r.year))].sort((a,b) => b-a));
  readonly rooms = computed(() => this.options('roomId', r => this.roomLabel(r)));
  readonly subjects = computed(() => this.options('subjectId', r => this.subjectLabel(r)));
  readonly editors = computed(() => this.options('editorId', r => r.editor));
  readonly results = computed(() => {
    const f = this.values();
    return this.rows().filter(r => (!f.roomId || r.roomId === f.roomId) && (!f.subjectId || r.subjectId === f.subjectId)
      && (!f.editorId || r.editorId === f.editorId) && (!f.year || String(r.year) === f.year)
      && (!f.action || r.deleted === (f.action === 'delete')));
  });

  constructor() {
    this.filters.valueChanges.subscribe(() => { this.limit.set(20); this.active.set(null); });
    this.load();
  }

  roomLabel(r: Activity) {
    return r.room ? [r.room, this.shifts[r.shift] || r.shift].filter(Boolean).join(' · ') : 'Aula anterior · ' + r.roomId.slice(0,8);
  }
  subjectLabel(r: Activity) { return r.subject || 'Materia anterior · ' + r.subjectId.slice(0,8); }
  private options(key: 'roomId'|'subjectId'|'editorId', label: (r:Activity)=>string) {
    const map = new Map<string,string>();
    for (const r of this.rows()) if (!map.has(r[key])) map.set(r[key],label(r));
    return [...map].sort((a,b) => a[1].localeCompare(b[1],'es'));
  }

  load() {
    if (this.loading()) return;
    this.loading.set(true);
    this.active.set(null);
    this.failed.set(false);
    this.http.get<Activity[]>(this.url, { headers:getMultiTenantHeaders() }).subscribe({
      next: rows => { this.rows.set(rows); this.loading.set(false); },
      error: () => { this.loading.set(false); this.failed.set(true); void this.dialogs.notify('No se pudo cargar el historial. Volvé a intentarlo.'); }
    });
  }

  toggle(row: Activity) {
    if (this.active() === row.id) { this.active.set(null); return; }
    this.active.set(row.id);
    this.fields.set(null);
    this.http.get<Record<string,unknown>>(this.url + '/' + row.id, {headers:getMultiTenantHeaders()}).subscribe({
      next: data => {
        if (this.active() !== row.id) return;
        const labels = {author:'Autor original', title:'Título',body:'Contenido',link:'Enlace',due:'Fecha límite',file:'Archivo'};
        const fields: Field[] = [];
        for (const [key,label] of Object.entries(labels)) {
          const value = data[key];
          if (row.deleted && value) fields.push({label,before:'',after:String(value)});
          else if (Array.isArray(value) && (value[0] !== value[1] || (key === 'file' && data['fileChanged']))) {
            fields.push({label,before:value[0] || 'Sin valor',after:(value[1] || 'Sin valor') + (key === 'file' && value[0] === value[1] ? ' (reemplazado)' : '')});
          }
        }
        this.fields.set(fields);
      },
      error: () => {
        if (this.active() !== row.id) return;
        this.active.set(null);
        void this.dialogs.notify('No se pudo abrir el detalle del registro.');
      }
    });
  }
}
