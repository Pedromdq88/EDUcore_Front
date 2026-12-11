import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { provideHttpClient } from '@angular/common/http';
import { App } from './app';
describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([]), provideHttpClient()]
    }).compileComponents();
  });
  it('should create EduCore', () => {
    const fixture = TestBed.createComponent(App);
    expect(fixture.componentInstance).toBeTruthy();
  });
  it('muestra la recuperación sin el encabezado ni el menú de una sesión abierta', () => {
    const url = vi.spyOn(TestBed.inject(Router), 'url', 'get').mockReturnValue('/forgot-password');
    try {
      const fixture = TestBed.createComponent(App);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('app-header')).toBeNull();
      expect(fixture.nativeElement.querySelector('app-sidebar')).toBeNull();
    } finally {
      url.mockRestore();
    }
  });
});
