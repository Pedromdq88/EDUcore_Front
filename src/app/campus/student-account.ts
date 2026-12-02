import { HttpClient } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import { getMultiTenantHeaders } from '../services/tenant/tenant';
import { apiErrorMessage } from '../utils/forms/api-error';

interface LinkedStudentAccount {
  name: string;
  canManage: boolean;
  eligible: boolean;
  activated: boolean;
}

@Component({
  selector: 'app-student-account',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './student-account.html'
})
export class StudentAccount implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly url = '/api/v1/auth/student-account';
  readonly studentId = inject(ActivatedRoute).snapshot.paramMap.get('id');
  readonly linked = signal<LinkedStudentAccount | null>(null);
  readonly email = signal('');
  readonly busy = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  readonly codeSent = signal(false);
  readonly tutorForm = new FormGroup({
    code: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/^\d{6}$/)] }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(12), Validators.maxLength(72),
        control => new TextEncoder().encode(control.value).length > 72 ? { passwordBytes: true } : null]
    })
  });
  readonly emailForm = new FormGroup({
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email, Validators.maxLength(150)] }),
    code: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/^\d{6}$/)] })
  });

  ngOnInit(): void {
    if (this.studentId) this.loadLinked();
    else this.run(this.http.get<{email: string}>(this.url + '/profile', this.options()), data => this.email.set(data.email));
  }

  sendTutorCode(): void {
    if (!this.studentId || !this.linked()?.canManage || !this.linked()?.eligible || this.busy()) return;
    this.run(this.http.post<void>(this.linkedUrl() + '/code', {}, this.options()), () => {
      this.codeSent.set(true);
      this.message.set('Enviamos un código al correo del tutor principal.');
    });
  }

  setPassword(): void {
    if (!this.studentId || !this.codeSent() || this.busy()) return;
    this.tutorForm.markAllAsTouched();
    if (this.tutorForm.invalid) return;
    this.run(this.http.put<void>(this.linkedUrl() + '/password', this.tutorForm.getRawValue(), this.options()), () => {
      this.tutorForm.reset();
      this.codeSent.set(false);
      this.loadLinked();
      this.message.set('La cuenta puede ingresar con el DNI y la nueva contraseña.');
    });
  }

  sendPersonalCode(): void {
    if (this.studentId || this.busy()) return;
    this.emailForm.controls.email.markAsTouched();
    if (this.emailForm.controls.email.invalid) return;
    this.run(this.http.post<void>(this.url + '/profile/email/code', { email: this.emailForm.controls.email.value },
      this.options()), () => {
      this.codeSent.set(true);
      this.message.set('Enviamos un código al correo ingresado.');
    });
  }

  confirmEmail(): void {
    if (this.studentId || !this.codeSent() || this.busy()) return;
    this.emailForm.markAllAsTouched();
    if (this.emailForm.invalid) return;
    const values = this.emailForm.getRawValue();
    this.run(this.http.put<void>(this.url + '/profile/email', values, this.options()), () => {
      this.email.set(values.email.trim().toLowerCase());
      this.emailForm.reset();
      this.codeSent.set(false);
      this.message.set('Correo personal verificado.');
    });
  }

  private loadLinked(): void {
    this.run(this.http.get<LinkedStudentAccount>(this.linkedUrl(), this.options()), data => this.linked.set(data));
  }

  private linkedUrl(): string {
    return this.url + '/linked/' + encodeURIComponent(this.studentId ?? '');
  }

  private options() {
    return { headers: getMultiTenantHeaders() };
  }

  private run<T>(operation: Observable<T>, success: (data: T) => void): void {
    this.busy.set(true);
    this.error.set('');
    this.message.set('');
    operation.subscribe({
      next: data => { this.busy.set(false); success(data); },
      error: e => { this.busy.set(false); this.error.set(apiErrorMessage(e, 'No se pudo completar la operación')); }
    });
  }
}
