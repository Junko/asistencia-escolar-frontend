import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class StudentService {
  private readonly api = inject(ApiService);

  getAllStudents(): Observable<any[]> {
    return this.api.get<any[]>('students');
  }

  getStudentById(id: number): Observable<any> {
    return this.api.get<any>(`students/${id}`);
  }

  createStudent(studentData: any): Observable<any> {
    return this.api.post<any>('students', studentData);
  }

  updateStudent(id: number, studentData: any): Observable<any> {
    return this.api.put<any>(`students/${id}`, studentData);
  }

  deleteStudent(id: number): Observable<any> {
    return this.api.delete<any>(`students/${id}`);
  }
}

