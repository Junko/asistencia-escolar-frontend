import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { Observable } from 'rxjs';

export interface ScheduleConfigDto {
  id?: number;
  shift: string; // 'mañana' | 'tarde'
  entryTime: string; // 'HH:mm'
  toleranceTime: string; // 'HH:mm'
  cutoffTime?: string; // 'HH:mm' hora límite de cierre final
  period?: string; // 'AM' | 'PM'
}

@Injectable({
  providedIn: 'root',
})
export class ScheduleConfigService {
  private readonly api = inject(ApiService);

  getAllSchedules(): Observable<ScheduleConfigDto[]> {
    return this.api.get<ScheduleConfigDto[]>('schedules');
  }

  getScheduleByShift(shift: string): Observable<ScheduleConfigDto> {
    return this.api.get<ScheduleConfigDto>(`schedules/${shift}`);
  }

  updateSchedule(data: {
    shift: string;
    entryTime: string;
    toleranceTime: string;
    cutoffTime?: string;
    period?: string;
  }): Observable<ScheduleConfigDto> {
    return this.api.put<ScheduleConfigDto>('schedules', data);
  }
}
