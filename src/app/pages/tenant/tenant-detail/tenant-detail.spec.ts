import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TenantDetail } from './tenant-detail';
describe('TenantDetail', () => {
  let component: TenantDetail;
  let fixture: ComponentFixture<TenantDetail>;
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TenantDetail],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
    })
      .compileComponents();
    fixture = TestBed.createComponent(TenantDetail);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });
  it('should create', () => {
    expect(component).toBeTruthy();
  });
  it('shows an error when the profile request fails', () => {
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('/api/v1/institution/profile').flush(null, {
      status: 503,
      statusText: 'Service Unavailable'
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent)
      .toContain('No se pudo cargar el perfil institucional.');
  });
});
