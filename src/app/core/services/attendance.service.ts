import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { Observable } from 'rxjs';
import { HttpParams } from '@angular/common/http';

@Injectable({
  providedIn: 'root',
})
export class AttendanceService {
  private readonly api = inject(ApiService);

  recordAttendance(record: any): Observable<any> {
    return this.api.post<any>('attendance/record', record);
  }

  recordBulkAttendance(records: any[]): Observable<any[]> {
    return this.api.post<any[]>('attendance/record-bulk', { attendances: records });
  }

  getCourseAttendanceReport(courseId: number, date: string): Observable<any[]> {
    const params = new HttpParams()
      .set('courseId', courseId.toString())
      .set('date', date);
    return this.api.get<any[]>('attendance/report', params);
  }

  getStudentAttendanceHistory(studentId: number): Observable<any[]> {
    return this.api.get<any[]>(`attendance/student/${studentId}`);
  }

  deleteCourseAttendance(courseId: number, date: string): Observable<any> {
    const params = new HttpParams()
      .set('courseId', courseId.toString())
      .set('date', date);
    return this.api.delete<any>('attendance/course', params);
  }
}
