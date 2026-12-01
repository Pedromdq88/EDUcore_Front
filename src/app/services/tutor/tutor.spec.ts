import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TutorService } from './tutor';
describe('TutorService', () => {
  let service: TutorService;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
    service = TestBed.inject(TutorService);
  });
  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
