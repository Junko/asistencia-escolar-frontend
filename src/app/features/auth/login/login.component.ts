import { Component, inject, ChangeDetectorRef } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);

  email = '';
  password = '';
  errorMessage = '';
  isLoading = false;

  showRecoverModal = false;
  recoveryEmail = '';
  recoverySuccess = '';
  recoveryError = '';

  onSubmit() {
    if (!this.email || !this.password) {
      this.errorMessage = 'Por favor ingrese su correo y contraseña.';
      return;
    }

    this.isLoading = true;
    this.errorMessage = '';

    this.authService.login({ email: this.email, password: this.password }).subscribe({
      next: (res) => {
        this.isLoading = false;
        if (res.user.rol === 'admin') {
          this.router.navigate(['/users']);
        } else if (res.user.rol === 'docente') {
          this.router.navigate(['/attendance']);
        } else {
          this.router.navigate(['/attendance']);
        }
      },
      error: (err) => {
        this.isLoading = false;
        if (err.status === 0) {
          this.errorMessage = 'No se pudo conectar con el servidor backend (http://localhost:3000). Verifique que el servicio esté corriendo.';
        } else if (err?.error?.message) {
          this.errorMessage = err.error.message;
        } else if (typeof err?.error === 'string') {
          this.errorMessage = err.error;
        } else {
          this.errorMessage = 'Correo o contraseña incorrectos. Intente nuevamente.';
        }
        this.cdr.detectChanges();
      },
    });
  }

  loginAsRole(role: 'admin' | 'docente' | 'padre') {
    this.authService.setSimulatedRole(role);
    if (role === 'admin') {
      this.router.navigate(['/users']);
    } else {
      this.router.navigate(['/attendance']);
    }
  }

  openRecoverModal() {
    this.showRecoverModal = true;
    this.recoveryEmail = this.email;
    this.recoverySuccess = '';
    this.recoveryError = '';
  }

  closeRecoverModal() {
    this.showRecoverModal = false;
  }

  onRecoverPassword() {
    if (!this.recoveryEmail) {
      this.recoveryError = 'Ingrese su correo electrónico registrado.';
      return;
    }

    this.recoveryError = '';
    this.recoverySuccess = `Se han enviado las instrucciones de recuperación al correo: ${this.recoveryEmail}`;
    setTimeout(() => {
      this.showRecoverModal = false;
    }, 3500);
  }
}
