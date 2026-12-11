import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { PublicationHistory } from './publication-history';

describe('Historial de publicaciones', () => {
  it('combina aula, materia, docente, ciclo y acción, y abre el detalle seleccionado', () => {
    TestBed.configureTestingModule({imports:[PublicationHistory], providers:[provideHttpClient(),provideHttpClientTesting()]});
    const fixture = TestBed.createComponent(PublicationHistory);
    const page = fixture.componentInstance;
    const http = TestBed.inject(HttpTestingController);
    const url = '/api/v1/classroom-spaces/history';
    const row = {id:1, year:2026, roomId:'a',room:'1°',shift:'TARDE',subjectId:'m',subject:'Música',
      editorId:'u',editor:'Ana',at:'2026-12-01T12:00:00Z',title:'Trabajo',deleted:false};
    http.expectOne(url).flush([row,{...row,id:2,roomId:'b'}, {...row,id:3,subjectId:'s'},
      {...row,id:4,editorId:'v'}, {...row,id:5,year:2025}, {...row,id:6,deleted:true}]);
    page.filters.setValue({roomId:'a',subjectId:'m',editorId:'u',year:'2026',action:'edit'});
    expect(page.results()).toEqual([row]);
    page.toggle(row);
    http.expectOne(url+'/1').flush({title:['Ejercicio','Trabajo']});
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Ejercicio');
    page.filters.controls.action.setValue('delete');
    expect(page.active()).toBeNull();
    expect(page.results().map(r=>r.id)).toEqual([6]);
    page.filters.reset();
    expect(page.results().length).toBe(6);
    http.verify();
  });
});
