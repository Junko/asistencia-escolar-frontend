import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { Observable } from 'rxjs';
import { HttpParams } from '@angular/common/http';

@Injectable({
  providedIn: 'root',
})
export class VerificationService {
  private readonly api = inject(ApiService);

  getVerifications(date: string): Observable<any[]> {
    const params = new HttpParams().set('date', date);
    return this.api.get<any[]>('verifications', params);
  }

  recordVerification(attendanceId: number, isCoincident: boolean, observation?: string): Observable<any> {
    return this.api.post<any>('verifications', { attendanceId, isCoincident, observation });
  }
}
