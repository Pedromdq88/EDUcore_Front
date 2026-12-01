import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { FeeService } from './fee';
describe('FeeService', () => {
  let service: FeeService;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
    service = TestBed.inject(FeeService);
  });
  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
