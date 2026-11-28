import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet, NavigationEnd } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { filter } from 'rxjs';

@Component({
  selector: 'app-layout',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './layout.component.html',
  styleUrl: './layout.component.scss',
})
export class LayoutComponent {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  currentUser = this.authService.currentUser;
  today = new Date();
  isCollapsed = signal(false);
  isMobileOpen = signal(false);
  pageTitle = signal('Control Escolar');

  constructor() {
    this.updateTitle(this.router.url);
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe((event) => {
        this.updateTitle(event.urlAfterRedirects);
        this.closeMobileSidebar();
      });
  }

  toggleSidebar() {
    if (typeof window !== 'undefined' && window.innerWidth <= 900) {
      this.isMobileOpen.update((val) => !val);
    } else {
      this.isCollapsed.update((val) => !val);
    }
  }

  closeMobileSidebar() {
    this.isMobileOpen.set(false);
  }

  logout() {
    this.authService.logout();
    this.router.navigate(['/login']);
  }

  onRoleChange(newRole: 'admin' | 'docente' | 'padre') {
    this.authService.setSimulatedRole(newRole);
    const currentUrl = this.router.url;

    // Redirección si la ruta actual no es permitida para el nuevo rol
    if (newRole === 'docente' && (currentUrl.includes('/users') || currentUrl.includes('/academic') || currentUrl.includes('/admin'))) {
      this.router.navigate(['/attendance']);
    } else if (newRole === 'padre' && (currentUrl.includes('/users') || currentUrl.includes('/academic') || currentUrl.includes('/admin') || currentUrl.includes('/verification'))) {
      this.router.navigate(['/attendance']);
    }
  }

  private updateTitle(url: string) {
    const role = this.currentUser()?.rol;
    if (url.includes('/users')) {
      this.pageTitle.set('Administración de Usuarios');
    } else if (url.includes('/academic')) {
      this.pageTitle.set('Gestión Académica');
    } else if (url.includes('/registro-qr')) {
      this.pageTitle.set('Registro de Asistencia por Código QR');
    } else if (url.includes('/attendance')) {
      if (role === 'padre') {
        this.pageTitle.set('Portal del Padre: Asistencia de mi Hijo');
      } else if (role === 'docente') {
        this.pageTitle.set('Control y Toma de Asistencia de Aula');
      } else {
        this.pageTitle.set('Registro de Asistencia');
      }
    } else if (url.includes('/verification')) {
      this.pageTitle.set('Verificación Presencial de Asistencia');
    } else if (url.includes('/justifications')) {
      if (role === 'padre') {
        this.pageTitle.set('Mis Justificaciones de Inasistencia');
      } else {
        this.pageTitle.set('Gestión de Justificaciones');
      }
    } else if (url.includes('/admin')) {
      this.pageTitle.set('Administración Escolar');
    } else if (url.includes('/chatbot')) {
      this.pageTitle.set('Agente Virtual / Chatbot');
    } else {
      this.pageTitle.set('Portal Escolar');
    }
  }
}

