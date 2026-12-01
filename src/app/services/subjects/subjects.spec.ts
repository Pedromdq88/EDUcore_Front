import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { SubjectService } from './subjects';
describe('SubjectService', () => {
  let service: SubjectService;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
    service = TestBed.inject(SubjectService);
  });
  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
