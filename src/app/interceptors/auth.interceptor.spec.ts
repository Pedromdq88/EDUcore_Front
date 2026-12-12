import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { UiDialogService } from '../services/ui-dialog/ui-dialog';
import { authInterceptor } from './auth.interceptor';

describe('Conflictos de fichas', () => {
  beforeEach(() => TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()]
  }));
  for (const path of ['students/1','institution/staff/1','tutors/1','institution/profile','profile/staff']) {
    it('permite cancelar sin repetir la edición de '+path, async () => {
      const http = TestBed.inject(HttpTestingController);
      const dialogs = TestBed.inject(UiDialogService);
      const url = '/api/v1/'+path;
      let status = 0;
      TestBed.inject(HttpClient).put(url,{editVersion:1}).subscribe({error:e=>status=e.status});
      http.expectOne(url).flush({code:'STALE_RECORD'},{status:409,statusText:'Conflict'});
      expect(status).toBe(409);
      expect(dialogs.current()?.title).toBe('Ficha desactualizada');
      dialogs.answer(false);
      await Promise.resolve();
      expect(dialogs.current()).toBeNull();
      http.verify();
    });
  }
  it('distingue datos duplicados de ediciones simultáneas', () => {
    const http = TestBed.inject(HttpTestingController);
    TestBed.inject(HttpClient).put('/api/v1/tutors/1',{}).subscribe({error:()=>{}});
    http.expectOne('/api/v1/tutors/1').flush({message:'DNI duplicado'},{status:409,statusText:'Conflict'});
    expect(TestBed.inject(UiDialogService).current()).toBeNull();
    http.verify();
  });
});
