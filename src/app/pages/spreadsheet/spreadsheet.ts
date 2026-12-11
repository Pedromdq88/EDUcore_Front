import { Component, OnInit, computed, signal, ChangeDetectionStrategy } from '@angular/core';
import { ElementRef, inject, viewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { studentOptionalRules } from '../../validators/student-optional.validator';
import { getMultiTenantHeaders } from '../../services/tenant/tenant';
import { apiErrorMessage } from '../../utils/forms/api-error';
import { RouterLink } from '@angular/router';
import { StudentService } from '../../services/student/student';
import { ExportOptions } from './export-options';
import { Student } from '../../models/student';
@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-spreadsheet',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, DatePipe, ExportOptions],
  templateUrl: './spreadsheet.html',
  styleUrl: './spreadsheet.css'
})
export class Spreadsheet implements OnInit {
  readonly students = signal<Student[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly selected = signal<Student|null>(null);
  readonly modal = viewChild.required<ElementRef<HTMLDialogElement>>('modal');
  readonly number = new FormControl('', {nonNullable:true, validators:[Validators.required,...studentOptionalRules.legajoNumber.validators]});
  readonly error = signal('');
  readonly saveError = signal('');
  readonly filters = new FormGroup({
    search: new FormControl('', {nonNullable:true}), room: new FormControl('', {nonNullable:true}),
    shift: new FormControl('', {nonNullable:true})
  });
  private readonly values = toSignal(this.filters.valueChanges,{initialValue:this.filters.value});
  private readonly http = inject(HttpClient);
  readonly classrooms = computed(() => [...new Set(this.students().map(s=>this.room(s)))].sort());
  readonly shifts = computed(() => [...new Set(this.students().map(s=>this.shift(s)))].sort());
  readonly filtered = computed(() => {
    const f=this.values();
    const clean=(v:string)=>v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    const terms=clean(f.search || '').trim().split(/[\s,]+/);
    return this.students().filter(s=>{
      const text=clean([s.firstName,s.lastName,s.documentNumber,this.legajo(s)].join(' '));
      return (!f.room || this.room(s)===f.room) && (!f.shift || this.shift(s)===f.shift)
        && terms.every(t=>text.includes(t));
    }).sort((a,b)=>a.lastName.localeCompare(b.lastName,'es') || a.firstName.localeCompare(b.firstName,'es'));
  });
  legajo(s:Student) { return String(s.legajoNumber ?? '').trim() || String(s.legajo ?? '').trim(); }
  room(s:Student) {
    const room = s.classroom?.trim() || 'Sin asignar';
    const suffix = ' (' + this.shift(s) + ')';
    return room.endsWith(suffix) ? room.slice(0, -suffix.length) : room;
  }
  shift(s:Student) {
    const labels:Record<string,string>={MANANA:'Mañana',TARDE:'Tarde',AMBOS:'Ambos turnos'};
    return labels[s.studentShift || ''] || s.studentShift || 'Sin turno';
  }
  constructor(private api: StudentService) { }
  ngOnInit(): void { this.load(); }
  load() {
    this.api.invalidate();
    this.loading.set(true);
    this.error.set('');
    this.api.getStudents().subscribe({
      next: items=>{this.students.set(items);this.loading.set(false);},
      error: ()=>{this.error.set('No se pudo cargar la planilla.');this.loading.set(false);}
    });
  }
  open(s:Student) {
    const taken=new Set(this.students().map(item=>this.legajo(item).replace(/^0+(?=\d)/,'')));
    let next=1;
    while(taken.has(String(next))) next++;
    this.number.reset(String(next).padStart(4,'0'));
    this.selected.set(s);
    this.saveError.set('');
    this.modal().nativeElement.showModal();
  }
  save() {
    const student=this.selected();
    this.number.markAsTouched();
    if(!student?.id || this.saving() || this.number.invalid) return;
    const legajoNumber=this.number.value.trim();
    if(this.students().some(s=>this.legajo(s).toLowerCase()===legajoNumber.toLowerCase())){
      this.saveError.set('Ese legajo ya está asignado a otro alumno.');return;
    }
    this.saving.set(true);
    this.http.patch<{legajoNumber:string}>('/api/v1/students/'+student.id+'/legajo',{legajoNumber},{headers:getMultiTenantHeaders()}).subscribe({
      next: result=>{
        this.students.update(rows=>rows.map(s=>s.id===student.id ? {...s,legajoNumber:result.legajoNumber}:s));
        this.api.invalidate();
        this.saving.set(false);
        this.modal().nativeElement.close();
      },
      error:e=>{this.saving.set(false);this.saveError.set(apiErrorMessage(e,'No se pudo asignar el legajo.'));}
    });
  }
  private readonly headers = [
    'N.º de legajo',
    'Apellido del alumno',
    'Nombre del alumno',
    'DNI del alumno',
    'Nacimiento',
    'Ciclo lectivo',
    'Sala / sección',
    'Turno',
    'Nacionalidad',
    'Provincia',
    'Localidad',
    'Calle',
    'Número',
    'Piso',
    'Departamento',
    'Teléfono del alumno',
    'Celular del alumno',
    'CUIL del alumno',
    'Tutor 1 - Apellido',
    'Tutor 1 - Nombre',
    'Tutor 1 - Vínculo',
    'Tutor 1 - DNI',
    'Tutor 1 - Teléfono',
    'Tutor 1 - Email',
    'Tutor 1 - Dirección',
    'Tutor 2 - Apellido',
    'Tutor 2 - Nombre',
    'Tutor 2 - Vínculo',
    'Tutor 2 - DNI',
    'Tutor 2 - Teléfono',
    'Tutor 2 - Email',
    'Tutor 2 - Dirección'
  ];
  private studentRow(s: Student): Array<string | number> {
    const sorted = [...(s.tutors || [])];
    if (s.primaryTutorId)
      sorted.sort((a, b) => a.id === s.primaryTutorId ? -1 : b.id === s.primaryTutorId ? 1 : 0);
    const first = sorted[0] || {}, second = sorted[1] || {};
    const rowTutor = (t: any): string[] => [
      t.lastName || '',
      t.firstName || '',
      t.relationship || '',
      t.documentNumber || '',
      t.phone || '',
      t.email || '',
      t.direccion || ''
    ];
    return [
      this.legajo(s) || 'Sin asignar',
      s.lastName,
      s.firstName,
      s.documentNumber,
      s.birthDate,
      s.academicYear,
      this.room(s),
      this.shift(s),
      s.nationality || '',
      s.birthProvince || '',
      s.addressLocality || '',
      s.street || '',
      s.streetNumber || '',
      s.floor || '',
      s.apartment || '',
      (s as any).studentLandlinePhone || (s as any).contactPhone || '',
      (s as any).studentCellphone || '',
      s.cuil || '',
      ...rowTutor(first),
      ...rowTutor(second)
    ];
  }
  readonly options = viewChild.required(ExportOptions);
  exportExcel(): void {
    this.options().open(this.filtered().map(student => ({
      student, number:this.legajo(student) || 'Sin asignar', room:this.room(student), shift:this.shift(student)
    })));
  }
  exportCsv(): void {
    const rows = [this.headers, ...this.filtered().map(s => this.studentRow(s))];
    const csv = '\uFEFF' + rows.map(row => row.map(value => '"' + String(value ?? '').replace(/"/g, '""') + '"').join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], {
      type: 'text/csv;charset=utf-8;'
    }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'educore-planilla-alumnos.csv';
    a.click();
    URL.revokeObjectURL(url);
  }
}

