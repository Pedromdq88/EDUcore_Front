import { Component, OnInit, signal } from '@angular/core';
import { ReactiveFormsModule, FormGroup, FormControl, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { TenantService } from '../../services/tenant/tenant';
import { landingFor } from '../../guards/roles';
import { hasClassroomForum, schoolLevel } from '../../education-level';
interface AuthResult {
  token: string;
  email: string;
  role: string;
  institutionId: string;
  requiresPasswordChange: boolean;
}
@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './login.html',
  styleUrls: [
    './login.css',
    './login.help.css'
  ]
})
export class Login implements OnInit {
  readonly schoolLevel = schoolLevel;
  readonly dni = new FormControl({value: '', disabled: true}, {
    nonNullable: true, validators: [Validators.required, Validators.pattern(/^[0-9]{6,8}$/)]
  });
  studentMode = false;
  institutions = signal<any[]>([]);
  private readonly errorState = signal('');
  get error(): string {
    return this.errorState();
  }
  set error(value: string) {
    this.errorState.set(value);
  }
  private readonly loadingState = signal(false);
  get loading(): boolean {
    return this.loadingState();
  }
  set loading(value: boolean) {
    this.loadingState.set(value);
  }
  institutionsLoading = true;
  showPassword = false;
  loginForm: FormGroup;
  institutionId: FormControl;
  email: FormControl;
  password: FormControl;
  constructor(private router: Router, private http: HttpClient, private tenantService: TenantService) {
    this.institutionId = new FormControl<string>('', {
      nonNullable: true,
      validators: [Validators.required]
    });
    this.email = new FormControl<string>('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.email,
        Validators.pattern(/^[^\s@]+@[^\s@]+\.[^\s@]+$/),
        Validators.maxLength(190)
      ]
    });
    this.password = new FormControl<string>('', {
      nonNullable: true,
      validators: [Validators.required]
    });
    this.loginForm = new FormGroup({
      institutionId: this.institutionId,
      email: this.email,
      dni: this.dni,
      password: this.password,
    });
  }
  get availableSchools() {
    return this.institutions().filter(school => !this.studentMode || hasClassroomForum(school.educationLevel));
  }
  toggleStudentMode(): void {
    if (this.loading) return;
    this.studentMode = !this.studentMode;
    this.error = '';
    this.password.reset();
    if (this.studentMode) {
      this.email.disable();
      this.dni.enable();
    } else {
      this.dni.disable();
      this.email.enable();
    }
    const schools = this.availableSchools;
    if (!schools.some(school => school.id === this.institutionId.value))
      this.institutionId.setValue(schools.length === 1 ? schools[0].id : '');
  }
  ngOnInit(): void {
    this.tenantService.getPublicInstitutions().subscribe({
      next: (list) => {
        this.institutions.set(list);
        this.institutionsLoading = false;
        if (this.availableSchools.length === 1)
          this.institutionId.setValue(this.availableSchools[0].id);
      },
      error: (err) => {
        this.institutionsLoading = false;
        const status = err?.status;
        if (status === 0) {
          this.error = 'No se pudo conectar con la API. Revisá si el backend está activo y si Angular tiene configurado el proxy.';
        }
        else if (status === 404 || status === 200) {
          this.error = 'Angular no recibió la respuesta JSON de instituciones. Revisá el proxy /api hacia el puerto 8080 y reiniciá ng serve.';
        }
        else if (status === 401 || status === 403) {
          this.error = 'La API rechazó el acceso al listado público de instituciones. Revisá la configuración de seguridad del backend.';
        }
        else if (status >= 500) {
          this.error = `El backend devolvió un error ${status} al consultar las instituciones. Revisá la consola de Spring Boot.`;
        }
        else {
          this.error = `No se pudieron cargar las instituciones (HTTP ${status ?? 'desconocido'}).`;
        }
      }
    });
  }
  handleLogin(): void {
    if (this.loading || this.institutionsLoading)
      return;
    this.loginForm.markAllAsTouched();
    if (this.loginForm.invalid) {
      this.error = 'Revisá los campos marcados del formulario.';
      return;
    }
    if (!this.institutionId.value || (!this.studentMode && !this.email.value.trim()) || !this.password.value) {
      this.error = 'Completá la institución y tus datos de acceso.';
      return;
    }
    this.error = '';
    this.loading = true;
    const identity = this.studentMode ? { dni: this.dni.value } : { email: this.email.value.trim() };
    this.http.post<AuthResult>(this.studentMode ? '/api/v1/auth/student-account/login' : '/api/v1/auth/login', {
      institutionId: this.institutionId.value,
      ...identity,
      password: this.password.value
    }).subscribe({
      next: async (data) => {
        if (!data.token) {
          this.loading = false;
          this.error = 'El servidor no devolvió la sesión de acceso.';
          return;
        }
        sessionStorage.setItem('educore_access_token', data.token);
        sessionStorage.setItem('current_user_email', data.role === 'STUDENT' ? '' : data.email);
        sessionStorage.setItem('current_user_role', data.role);
        sessionStorage.setItem('educore_requires_password_change', String(!!data.requiresPasswordChange));
        sessionStorage.setItem('current_institution_id', data.institutionId);
        const school = this.institutions().find(i => i.id === data.institutionId);
        sessionStorage.setItem('current_institution_name', school?.name || 'Institución activa');
        sessionStorage.setItem('current_institution_level', school?.educationLevel || '');
        try {
          if (!await this.router.navigate([data.requiresPasswordChange ? '/change-password' : landingFor(data.role)]))
            this.error = 'No se pudo abrir el inicio. Volvé a intentar.';
        } catch {
          this.error = 'No se pudo abrir el inicio. Volvé a intentar.';
        } finally {
          this.loading = false;
        }
      },
      error: (err) => {
        this.loading = false;
        this.error = err.status === 401 ? 'Correo, contraseña o institución incorrectos; o cuenta deshabilitada.' : `No se pudo iniciar sesión (${err.status || 'sin conexión'}). Revisá el backend.`;
      }
    });
  }
}
