import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { Observable, tap } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly api = inject(ApiService);
  
  // Señales de estado del usuario
  currentUser = signal<any>(null);

  constructor() {
    const userStr = localStorage.getItem('user');
    if (userStr) {
      this.currentUser.set(JSON.parse(userStr));
    }
  }

  login(credentials: any): Observable<any> {
    return this.api.post<any>('auth/login', credentials).pipe(
      tap((res) => {
        localStorage.setItem('token', res.token);
        localStorage.setItem('user', JSON.stringify(res.user));
        this.currentUser.set(res.user);
      })
    );
  }

  setSimulatedRole(role: 'admin' | 'docente' | 'padre' | 'padre1' | 'padre2' | 'padre3') {
    const profiles: Record<string, any> = {
      admin: {
        id: 1,
        email: 'admin01escuela@gmail.com',
        firstName: 'Administrador',
        lastName: 'Sistema',
        rol: 'admin',
      },
      docente: {
        id: 2,
        email: 'maestro01escuela@gmail.com',
        firstName: 'Profesor',
        lastName: 'Ejemplo',
        rol: 'docente',
      },
      padre: {
        id: 3,
        email: 'padre01escuela@gmail.com',
        firstName: 'María',
        lastName: 'Quispe (Apoderada)',
        rol: 'padre',
      },
      padre1: {
        id: 3,
        email: 'padre01escuela@gmail.com',
        firstName: 'María',
        lastName: 'Quispe (Apoderada)',
        rol: 'padre',
      },
      padre2: {
        id: 4,
        email: 'padre02escuela@gmail.com',
        firstName: 'Carlos',
        lastName: 'Gómez (Apoderado)',
        rol: 'padre',
      },
      padre3: {
        id: 5,
        email: 'padre03escuela@gmail.com',
        firstName: 'Ana',
        lastName: 'Mendoza (Apoderada)',
        rol: 'padre',
      },
    };

    const user = profiles[role] || profiles['admin'];
    localStorage.setItem('token', 'simulated_token_' + role);
    localStorage.setItem('user', JSON.stringify(user));
    this.currentUser.set(user);
  }

  register(userData: any): Observable<any> {
    return this.api.post<any>('auth/register', userData);
  }

  logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    this.currentUser.set(null);
  }

  isAuthenticated(): boolean {
    return !!localStorage.getItem('token');
  }
}
