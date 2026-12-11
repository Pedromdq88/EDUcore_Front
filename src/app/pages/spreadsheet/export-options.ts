import {ChangeDetectorRef, Component, ElementRef, inject, viewChild, signal} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {FormControl, ReactiveFormsModule} from '@angular/forms';
import {firstValueFrom} from 'rxjs';
import {getMultiTenantHeaders} from '../../services/tenant/tenant';
import {schoolDate} from '../../utils/school-date';
import {createXlsx, saveBlob, SheetData} from '../../utils/xlsx-export';
import {Student} from '../../models/student';

interface Attendance {
  id:string; year:number; marks:number; full:number; half:number;
  excused:number; total:number; maximum:number|null; countExcused:boolean;
}
type Row = Array<string|number>;
const identity=['N.º de legajo','Apellido','Nombre'];
const enrollment=[...identity,'DNI','Nacimiento','Edad','Nacionalidad','Ciclo lectivo','Aula','Turno','Estado','Hermanos en la escuela'];
const contact=['Nombre completo','Vínculo','Teléfono','Teléfono fijo','Correo','Domicilio'];
const flag=(value=true)=>new FormControl(value,{nonNullable:true});
function section(name:string, icon:string, titles:string[], enabled=true){
  return {name,icon,enabled:flag(enabled),columns:titles.map(label=>({label,selected:flag()}))};
}
type Section=ReturnType<typeof section>;
export type Entry={student:Student;room:string;shift:string;number:string};

@Component({
  selector:'app-export-options',standalone:true,imports:[ReactiveFormsModule],
  templateUrl:'./export-options.html',styleUrl:'./export-options.css'
})
export class ExportOptions {
  private readonly changes=inject(ChangeDetectorRef);
  private readonly http=inject(HttpClient);
  readonly dialog=viewChild.required<ElementRef<HTMLDialogElement>>('box');
  readonly busy=signal(false);
  readonly error=signal('');
  readonly sections=[
    section('Matrícula general','school',enrollment),
    section('Contactos','contacts',[...identity,'Tutor principal',...['Tutor 1','Tutor 2'].flatMap(prefix=>contact.map(c=>prefix+' · '+c))],false),
    section('Asistencias','event_available',[...identity,'Ciclo lectivo','Aula','Turno','Días registrados','Faltas completas','Medias faltas','Justificadas (equivalente)','Cuentan justificadas','Total computable','Límite'],false),
    section('Resumen institucional','insights',['Aula','Turno','Total','Activos','Baja pendiente','Bajas','Sin aula']),
    section('Una hoja por aula y turno','groups',enrollment)
  ];
  entries:Entry[]=[];
  groups=new Map<string,Entry[]>();
  active=0;
  open(entries:Entry[]){
    this.entries=entries;
    this.groups.clear();
    for(const e of entries){
      const key=JSON.stringify([e.room,e.shift]);
      if(!this.groups.has(key)) this.groups.set(key,[]);
      this.groups.get(key)!.push(e);
    }
    this.error.set('');
    this.changes.detectChanges();
    this.dialog().nativeElement.showModal();
  }
  count(s:Section){return s.columns.filter(c=>c.selected.value).length;}
  select(s:Section,value:boolean){s.columns.forEach(c=>c.selected.setValue(value));}
  get sheetCount(){return this.sections.reduce((n,s,i)=>n+(s.enabled.value?(i===4?this.groups.size:1):0),0);}
  get invalid(){return !this.sheetCount || this.sections.some(s=>s.enabled.value && !this.count(s));}
  private row(e:Entry,i:number,marks:Map<string,Attendance>,today:string):Row{
    const s=e.student;
    const id=[e.number,s.lastName,s.firstName];
    if(i===1){
      const tutors=[...(s.tutors||[])].sort((a,b)=>Number(b.id===s.primaryTutorId)-Number(a.id===s.primaryTutorId));
      const name=(t:any)=>t?[t.lastName,t.firstName].filter(Boolean).join(', '):'';
      return [...id,name(tutors.find(t=>s.primaryTutorId && t.id===s.primaryTutorId)) || 'Sin identificar',
        ...[0,1].flatMap(n=>{const t=tutors[n];return [name(t),t?.relationship,t?.phone,t?.phoneFijo,t?.email,t?.direccion].map(v=>String(v??''));})];
    }
    if(i===2){
      const a=marks.get(s.id||'');
      if(!a || a.year!==s.academicYear) throw Error('Faltan datos del ciclo lectivo. Actualizá la planilla y reintentá.');
      return [...id,s.academicYear,e.room,e.shift,a.marks,...(a.marks?[a.full,a.half,a.excused]:Array(3).fill('Sin registros')),
        a.maximum==null && !a.marks?'Sin datos':a.countExcused?'Sí':'No',a.marks?a.total:'Sin registros',a.maximum??'Sin límite informado'];
    }
    const birth=s.birthDate?.slice(0,10);
    const age=birth && birth<=today?Number(today.slice(0,4))-Number(birth.slice(0,4))-Number(today.slice(5)<birth.slice(5)):'';
    const status:Record<string,string>={ACTIVE:'Activo',PENDING_WITHDRAWAL:'Baja pendiente',WITHDRAWN:'Baja'};
    return [...id,String(s.documentNumber??''),birth?.split('-').reverse().join('/')||'',age,s.nationality||'',s.academicYear,
      e.room,e.shift,status[s.status]||s.status||'',s.siblingsInThisSchool??''];
  }
  build(data:Attendance[]):SheetData[]{
    const marks=new Map(data.map(a=>[a.id,a]));
    const sheets:SheetData[]=[];
    const today=schoolDate();
    const groups=[...this.groups.values()];
    this.sections.forEach((s,i)=>{
      if(!s.enabled.value) return;
      const indexes=s.columns.flatMap((c,n)=>c.selected.value?[n]:[]);
      const add=(name:string,rows:Row[])=>sheets.push({name,rows:[indexes.map(n=>s.columns[n].label),...rows.map(r=>indexes.map(n=>r[n]))]});
      const rows=(entries:Entry[])=>entries.map(e=>this.row(e,i,marks,today));
      if(i===4) groups.forEach(g=>add(g[0].room+' - '+g[0].shift,rows(g)));
      else if(i===3){
        const summary=(g:Entry[],total=false)=>[total?'Total de la selección':g[0].room,total?'':g[0].shift,g.length,
          ...['ACTIVE','PENDING_WITHDRAWAL','WITHDRAWN'].map(k=>g.filter(e=>e.student.status===k).length),
          g.filter(e=>e.room==='Sin asignar').length];
        add(s.name,[summary(this.entries,true),...groups.map(g=>summary(g))]);
      }else add(s.name,rows(this.entries));
    });
    return sheets;
  }
  async download(){
    if(this.busy() || this.invalid) return;
    this.busy.set(true);this.error.set('');
    try{
      const data=this.sections[2].enabled.value?await firstValueFrom(this.http.get<Attendance[]>('/api/v1/spreadsheet/attendance',{headers:getMultiTenantHeaders()})):[];
      saveBlob(createXlsx(this.build(data)),'EduCore-'+schoolDate()+'.xlsx');
      this.dialog().nativeElement.close();
    }catch{
      this.error.set(this.sections[2].enabled.value?'No se pudo completar el Excel con las asistencias. Actualizá la planilla o desmarcá esa hoja para continuar.':'No se pudo generar el Excel. Volvé a intentarlo.');
    }finally{this.busy.set(false);}
  }
}

