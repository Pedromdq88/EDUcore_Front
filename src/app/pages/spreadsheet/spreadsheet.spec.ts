import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { of } from 'rxjs';
import { StudentService } from '../../services/student/student';
import { Spreadsheet } from './spreadsheet';
import { createXlsx } from '../../utils/xlsx-export';

it('filtra por turno, impide duplicados y conserva ceros en el legajo guardado', () => {
  const student={id:'1',firstName:'José',lastName:'Paz',legajoNumber:null,classroom:'1°',studentShift:'TARDE'};
  const service={invalidate:()=>{},getStudents:()=>of([student,{...student,id:'2',studentShift:'MANANA',legajoNumber:'0001'}])};
  TestBed.configureTestingModule({imports:[Spreadsheet],providers:[provideRouter([]),provideHttpClient(),provideHttpClientTesting(),{provide:StudentService,useValue:service}]});
  const fixture=TestBed.createComponent(Spreadsheet);
  fixture.detectChanges();
  const page=fixture.componentInstance;
  const http=TestBed.inject(HttpTestingController);
  page.filters.patchValue({search:'paz jose',shift:'Tarde'});
  expect(page.filtered().length).toBe(1);
  const modal=fixture.nativeElement.querySelector('dialog');
  modal.showModal=()=>{};
  modal.close=()=>{};
  page.open(page.filtered()[0]);
  expect(page.number.value).toBe('0002');
  page.number.setValue('0001');
  page.save();
  expect(page.saveError()).toContain('asignado');
  page.number.setValue('0002');
  page.save();
  const req=http.expectOne('/api/v1/students/1/legajo');
  expect(req.request.method).toBe('PATCH');
  req.flush({legajoNumber:'0002'});
  expect(page.filtered()[0].legajoNumber).toBe('0002');
  page.filters.reset();
  expect(page.students()[0].legajoNumber).toBe('0002');
  http.verify();
});

it('genera hojas con estilos, filtros y texto de legajo sin perder ceros', async()=>{
  const blob=createXlsx([{name:'Matrícula',rows:[['Legajo','Apellido','Nombre'],['0002','Paz','José']]}]);
  const text=await new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsText(blob);
  });
  expect(text).toContain('xl/styles.xml');
  expect(text).toContain('Target="styles.xml"');
  expect(text).toContain('autoFilter ref="A1:C2"');
  expect(text).toContain('state="frozen"');
  expect(text).toContain('>0002</t>');
});
