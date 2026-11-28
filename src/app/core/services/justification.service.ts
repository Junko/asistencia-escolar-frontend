import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class JustificationService {
  private readonly api = inject(ApiService);

  getAllJustifications(): Observable<any[]> {
    return this.api.get<any[]>('justifications');
  }

  createJustification(data: { studentId: number; absenceDate: string; reason: string; channel?: string; documentUrl?: string; status?: string }): Observable<any> {
    return this.api.post<any>('justifications', data);
  }

  updateJustification(id: number, data: any): Observable<any> {
    return this.api.put<any>(`justifications/${id}`, data);
  }

  updateStatus(id: number, status: string): Observable<any> {
    return this.api.patch<any>(`justifications/${id}/status`, { status });
  }
}

