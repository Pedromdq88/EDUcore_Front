import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { ExportOptions } from './export-options';
import { Student } from '../../models/student';

it('respeta las columnas por hoja, separa turnos y distingue ausencias de registros faltantes',()=>{
  TestBed.configureTestingModule({imports:[ExportOptions],providers:[provideHttpClient()]});
  const fixture=TestBed.createComponent(ExportOptions);
  fixture.detectChanges();
  fixture.nativeElement.querySelector('dialog').showModal=()=>{};
  const page=fixture.componentInstance;
  const student={id:'1',lastName:'Paz',firstName:'Ana',documentNumber:'12345678',academicYear:2026,status:'ACTIVE'} as Student;
  page.open([{student,room:'1°',shift:'Mañana',number:'0001'},
    {student:{...student,id:'2'},room:'1°',shift:'Tarde',number:'0002'}]);
  expect(page.sheetCount).toBe(4);
  const [general,contacts,attendance]=page.sections;
  page.select(general,false);
  expect(page.invalid).toBe(true);
  general.columns[0].selected.setValue(true);
  expect(page.invalid).toBe(false);
  attendance.enabled.setValue(true);
  contacts.enabled.setValue(true);
  const sheets=page.build(['1','2'].map((id,i)=>({id,year:2026,marks:i,full:0,half:0,excused:0,total:0,maximum:20,countExcused:false})));
  expect(sheets.length).toBe(6);
  expect(sheets[0].rows[1]).toEqual(['0001']);
  expect(sheets[2].rows[1][11]).toBe('Sin registros');
  expect(sheets[2].rows[2][11]).toBe(0);
  expect(sheets[3].rows[1][2]).toBe(2);
  expect(sheets[4].rows.length).toBe(2);
  expect(sheets[5].rows[1][0]).toBe('0002');
});
