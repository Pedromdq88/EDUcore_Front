import { Component, inject, signal, computed, ElementRef, viewChild, OnInit, DestroyRef } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { getMultiTenantHeaders } from '../../services/tenant/tenant';
import { UiDialogService } from '../../services/ui-dialog/ui-dialog';

interface Notice { id:string; title:string; subject:string; kind:string; created:string; roomId:string; subjectId:string; due:string|null; seen:boolean }
interface Session {isCurrent:boolean;expiresAt:string}
interface EventRow { id:number;actor:string;actorRole:string;operation:string;route:string;occurredAt:string;entityId:string|null }
@Component({
  selector:'app-activity',standalone:true,imports:[DatePipe,RouterLink,ReactiveFormsModule],
  templateUrl:'./activity.html',styleUrl:'./activity.css'
})
export class Activity implements OnInit {
  private readonly http=inject(HttpClient);
  private readonly destroy=inject(DestroyRef);
  private readonly dialogs=inject(UiDialogService);
  private readonly base='/api/v1/auth/activity';
  readonly panel=viewChild.required<ElementRef<HTMLDialogElement>>('panel');
  readonly director=sessionStorage.getItem('current_user_role')==='DIRECTOR';
  readonly notices=signal<Notice[]>([]);
  readonly unread=computed(()=>this.notices().filter(n=>!n.seen));
  readonly sessions=signal<Session[]>([]);
  readonly events=signal<EventRow[]>([]);
  readonly error=signal('');
  readonly query=new FormControl('',{nonNullable:true});
  readonly pending=new FormControl(false,{nonNullable:true});
  readonly labels:Record<string,string>={POST:'Alta o acción',PUT:'Actualización',PATCH:'Cambio',DELETE:'Eliminación'};
  tab='Avisos';
  busy=signal(false);
  more=true;
  private request=0;
  ngOnInit(){if(sessionStorage.getItem('educore_access_token')) this.load('Avisos');}
  open(){this.panel().nativeElement.showModal();this.load('Avisos');}
  load(tab:string,append=false){
    this.tab=tab;
    const request=++this.request;
    this.error.set('');this.busy.set(true);
    const path=tab==='Avisos'?'':tab==='Sesiones'?'/sessions':'/audit?before='+(append?this.events().at(-1)?.id:0);
    this.http.get<Notice[]|Session[]|EventRow[]>(this.base+path,{headers:getMultiTenantHeaders()})
      .pipe(takeUntilDestroyed(this.destroy)).subscribe({
        next:data=>{
          if(request!==this.request)return;
          if(tab==='Avisos')this.notices.set(data as Notice[]);
          else if(tab==='Sesiones')this.sessions.set(data as Session[]);
          else {this.events.set([...(append?this.events():[]),...data as EventRow[]]);this.more=data.length===100;}
          this.busy.set(false);
        },error:()=>{if(request===this.request){this.busy.set(false);this.error.set('No se pudo cargar esta sección.');}}
      });
  }
  get filtered(){
    const q=this.query.value.toLowerCase().trim();
    return this.events().filter(e=>[e.actor,e.actorRole,e.route,e.entityId,this.labels[e.operation],e.occurredAt].join(' ').toLowerCase().includes(q));
  }
  mark(items:Notice[]){
    const ids=new Set(items.filter(n=>!n.seen).map(n=>n.id));
    if(!ids.size)return;
    this.http.put(this.base+'/read',[...ids],{headers:getMultiTenantHeaders()}).subscribe({
      next:()=>this.notices.update(all=>all.map(n=>ids.has(n.id)?{...n,seen:true}:n)),
      error:()=>this.error.set('No se pudo guardar la lectura.')
    });
  }
  async revoke(){
    this.panel().nativeElement.close();
    const yes=await this.dialogs.confirm('Vas a cerrar las otras sesiones de esta cuenta. Podrás seguir usando este dispositivo.','Cerrar otras sesiones',true,'Cerrar sesiones');
    if(this.destroy.destroyed)return;
    this.panel().nativeElement.showModal();
    if(!yes)return;
    this.busy.set(true);
    this.http.delete(this.base+'/sessions/others',{headers:getMultiTenantHeaders()}).subscribe({
      next:()=>this.load('Sesiones'),error:()=>{this.busy.set(false);this.error.set('No se pudieron cerrar las sesiones.');}
    });
  }
}
