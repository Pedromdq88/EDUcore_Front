import { toSignal } from '@angular/core/rxjs-interop';
import { merge } from 'rxjs';
import { Component, inject, input, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { getMultiTenantHeaders } from '../../services/tenant/tenant';
import { printReport } from '../../print-report';

interface Row {
  id:string; name:string; room:string; reports:number; absences:number; submissions:number;
  paid:number|null; pending:number|null; overdue:number|null; future:number|null; overdueMonths:number[]|null;
}
interface Summary {year:number; rows:Row[]; metrics:Record<string,number>}
@Component({
  selector:'app-statistics', standalone:true, imports:[ReactiveFormsModule],
  templateUrl:'./statistics.html', styleUrl:'./statistics.css'
})
export class Statistics {
  readonly feesOnly=input(false);
  readonly role=sessionStorage.getItem('current_user_role') ?? '';
  readonly finance=['DIRECTOR','ADMINISTRATIVE','TUTOR'].includes(this.role);
  readonly teacher=this.role==='TEACHER';
  readonly titles:Record<string,string>={DIRECTOR:'Panorama institucional',ADMINISTRATIVE:'Gestión administrativa',
    TEACHER:'Mis espacios de aula',PRECEPTOR:'Seguimiento de asistencia',TUTOR:'Mis estudiantes',STUDENT:'Mi cursada'};
  readonly data=signal<Summary|null>(null);
  readonly error=signal(false);
  readonly search=new FormControl('',{nonNullable:true});
  readonly room=new FormControl('',{nonNullable:true});
  readonly state=new FormControl('',{nonNullable:true});
  private readonly filters=toSignal(merge(this.search.valueChanges,this.room.valueChanges,this.state.valueChanges),{equal:()=>false});
  readonly print=printReport;
  private readonly http=inject(HttpClient);
  open(panel:HTMLDialogElement) {
    if(!panel.open) panel.showModal();
    this.data.set(null);
    this.error.set(false);
    const sequence=++this.sequence;
    this.http.get<Summary>('/api/v1/auth/statistics',{headers:getMultiTenantHeaders()}).subscribe({
      next:d=>{if(sequence===this.sequence)this.data.set(d);},
      error:()=>{if(sequence===this.sequence)this.error.set(true);}
    });
  }
  private sequence=0;
  reset(){this.room.reset();this.search.reset();this.state.reset();}
  get rooms(){return [...new Set(this.data()?.rows.map(r=>r.room))].sort();}
  get rows(){
    this.filters();
    return (this.data()?.rows ?? []).filter(r=>
      (!this.room.value || r.room===this.room.value) &&
      r.name.toLowerCase().includes(this.search.value.trim().toLowerCase()) &&
      (!this.state.value || (this.state.value==='late' ? !!r.overdue :
        this.state.value==='pending' ? !!r.pending : !r.pending && !r.overdue)));
  }
  get cards(){
    const rows=this.rows;
    const total=(key:'paid'|'pending'|'overdue'|'future'|'absences'|'reports'|'submissions')=>
      rows.reduce((n,r)=>n+(r[key]??0),0);
    const result:Record<string,number>={};
    if(!this.teacher){
      if(this.role!=='STUDENT')result['Estudiantes']=rows.length;
      if(!this.feesOnly()){
        result['Faltas registradas']=total('absences');
        result['Boletines']=total('reports');
        result['Entregas']=total('submissions');
      }
      if(this.finance){
        result['Abonadas']=total('paid'); result['Pendientes']=total('pending');
        result['Vencidas']=total('overdue'); result['Futuras']=total('future');
      }
    }
    if(!this.feesOnly() && !this.room.value && !this.search.value && !this.state.value)
      Object.assign(result,this.data()?.metrics);
    return Object.entries(result);
  }
  late(r:Row){
    const names=['Matrícula','','','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
    return r.overdueMonths?.map(m=>names[m]).join(', ') || '—';
  }
}
