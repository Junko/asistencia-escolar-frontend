import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class UserService {
  private readonly api = inject(ApiService);

  getAllUsers(): Observable<any[]> {
    return this.api.get<any[]>('users');
  }

  createUser(userData: any): Observable<any> {
    return this.api.post<any>('users', userData);
  }

  updateUser(id: number, userData: any): Observable<any> {
    return this.api.put<any>(`users/${id}`, userData);
  }

  deleteUser(id: number): Observable<any> {
    return this.api.delete<any>(`users/${id}`);
  }
}

