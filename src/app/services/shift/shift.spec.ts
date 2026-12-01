import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ShiftService } from './shift';
describe('ShiftService', () => {
  let service: ShiftService;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
    service = TestBed.inject(ShiftService);
  });
  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
