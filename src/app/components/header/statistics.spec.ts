import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { Statistics } from './statistics';

it('recalcula las cuotas al filtrar por vencimiento y aula',()=>{
  const old=sessionStorage.getItem('current_user_role');
  try {
    sessionStorage.setItem('current_user_role','ADMINISTRATIVE');
    TestBed.configureTestingModule({imports:[Statistics],providers:[provideHttpClient()]});
    const panel=TestBed.createComponent(Statistics).componentInstance;
    const row={id:'a',name:'Ana',room:'1A',reports:1,absences:0.5,submissions:1,paid:2,pending:1,overdue:1,future:7,overdueMonths:[3]};
    panel.data.set({year:2026,metrics:{},rows:[row,{...row,id:'b',name:'Juan',room:'2A',overdue:0,paid:3,overdueMonths:[]}]});
    expect(Object.fromEntries(panel.cards)['Abonadas']).toBe(5);
    panel.state.setValue('late');
    expect(panel.rows).toEqual([row]);
    expect(panel.late(row)).toBe('Mar');
    panel.room.setValue('2A');
    expect(panel.rows).toHaveLength(0);
    panel.reset();
    expect(panel.rows).toHaveLength(2);
  } finally {
    if(old===null)sessionStorage.removeItem('current_user_role');
    else sessionStorage.setItem('current_user_role',old);
  }
});
