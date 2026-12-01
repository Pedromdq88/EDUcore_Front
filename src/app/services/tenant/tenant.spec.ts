import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TenantService } from './tenant';
describe('TenantService', () => {
  let service: TenantService;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
    service = TestBed.inject(TenantService);
  });
  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
