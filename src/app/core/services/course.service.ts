import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class CourseService {
  private readonly api = inject(ApiService);

  getAllCourses(): Observable<any[]> {
    return this.api.get<any[]>('courses');
  }

  createCourse(data: { name: string; level: string }): Observable<any> {
    return this.api.post<any>('courses', data);
  }

  updateCourse(id: number, data: { name?: string; level?: string }): Observable<any> {
    return this.api.put<any>(`courses/${id}`, data);
  }

  deleteCourse(id: number): Observable<any> {
    return this.api.delete<any>(`courses/${id}`);
  }
}

