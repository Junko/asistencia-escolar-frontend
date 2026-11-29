import { Component, OnInit, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AttendanceService } from '../../core/services/attendance.service';
import { CourseService } from '../../core/services/course.service';
import { StudentService } from '../../core/services/student.service';
import { forkJoin, finalize } from 'rxjs';

@Component({
  selector: 'app-verification',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './verification.component.html',
  styleUrls: ['./verification.component.scss']
})
export class VerificationComponent implements OnInit {
  private attendanceService = inject(AttendanceService);
  private courseService = inject(CourseService);
  private studentService = inject(StudentService);
  private cdr = inject(ChangeDetectorRef);

  selectedDate: string = '2026-08-18';
  selectedCourseId: number = 1;
  selectedStatus: string = 'todos';
  selectedShift: string = 'todos'; // 'todos' | 'mañana' | 'tarde'

  courses: any[] = [];
  historyRecords: any[] = [];
  filteredRecords: any[] = [];
  currentPage = 1;
  pageSize = 15;

  get totalPages(): number {
    return Math.ceil((this.filteredRecords.length || 0) / this.pageSize) || 1;
  }

  get paginatedRecords(): any[] {
    const start = (this.currentPage - 1) * this.pageSize;
    return this.filteredRecords.slice(start, start + this.pageSize);
  }

  setPage(page: number) {
    if (page >= 1 && page <= this.totalPages) {
      this.currentPage = page;
      this.cdr.detectChanges();
    }
  }

  get pagesArray(): number[] {
    const total = this.totalPages;
    const current = this.currentPage;
    const maxVisible = 5;
    let start = Math.max(1, current - 2);
    let end = Math.min(total, start + maxVisible - 1);
    if (end - start < maxVisible - 1) {
      start = Math.max(1, end - maxVisible + 1);
    }
    const pages = [];
    for (let i = start; i <= end; i++) {
      pages.push(i);
    }
    return pages;
  }
  loading = true;
  message = '';
  error = '';

  ngOnInit() {
    this.loadCourses();
  }

  loadCourses() {
    this.courseService.getAllCourses().subscribe({
      next: (data) => {
        this.courses = data;
        if (data.length > 0) {
          this.selectedCourseId = data[0].id;
        }
        this.loadHistory();
      },
      error: () => {
        this.loadHistory();
      }
    });
  }

  get isWeekend(): boolean {
    if (!this.selectedDate) return false;
    const parts = this.selectedDate.split('-').map(Number);
    if (parts.length !== 3) return false;
    const dateObj = new Date(parts[0], parts[1] - 1, parts[2]);
    const day = dateObj.getDay();
    return day === 0 || day === 6; // 0 = Domingo, 6 = Sábado
  }

  get dayName(): string {
    if (!this.selectedDate) return '';
    const parts = this.selectedDate.split('-').map(Number);
    if (parts.length !== 3) return '';
    const dateObj = new Date(parts[0], parts[1] - 1, parts[2]);
    const day = dateObj.getDay();
    const days = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
    return days[day];
  }

  loadHistory() {
    this.error = '';

    // Si es fin de semana (sábado o domingo), no es día lectivo y no se registran asistencias ni ausencias
    if (this.isWeekend) {
      this.loading = true;
      this.historyRecords = [];
      this.filteredRecords = [];
      this.cdr.detectChanges();
      return;
    }

    this.loading = true;

    forkJoin({
      students: this.studentService.getAllStudents(),
      records: this.attendanceService.getCourseAttendanceReport(Number(this.selectedCourseId), this.selectedDate)
    })
      .pipe(finalize(() => {
        this.loading = true;
        this.cdr.detectChanges();
      }))
      .subscribe({
        next: ({ students, records }) => {
          // Si no hay registros de asistencia en la base de datos para la fecha, no inventar ausencias
          if (!records || records.length === 0) {
            this.historyRecords = [];
            this.filteredRecords = [];
            this.cdr.detectChanges();
            return;
          }

          const courseStudents = (students || []).filter(
            (s: any) => !this.selectedCourseId || Number(s.courseId) === Number(this.selectedCourseId) || Number(s.course?.id) === Number(this.selectedCourseId)
          );

          const recordMap = new Map<number, any>();
          (records || []).forEach((r: any) => {
            if (r.student && r.student.id) {
              recordMap.set(Number(r.student.id), r);
            }
          });

          this.historyRecords = courseStudents.map((st: any) => {
            const existing = recordMap.get(Number(st.id));
            if (existing) {
              return existing;
            }
            return {
              date: this.selectedDate,
              shift: st.shift || 'mañana',
              checkInTime: null,
              status: 'ausente',
              justificationReason: 'Sin registro de asistencia',
              student: st
            };
          });

          this.applyFilter();
          this.cdr.detectChanges();
        },
        error: (err) => {
          console.error('Error al cargar historial de asistencias:', err);
          this.error = 'Error al cargar el historial de asistencias de la fecha';
          this.cdr.detectChanges();
        }
      });
  }

  applyFilter() {
    let result = [...this.historyRecords];

    if (this.selectedShift && this.selectedShift !== 'todos') {
      const targetShift = this.selectedShift.toLowerCase().trim();
      result = result.filter(r => (r.shift || r.student?.shift || '').toLowerCase().trim() === targetShift);
    }

    if (this.selectedStatus && this.selectedStatus !== 'todos') {
      const targetStatus = this.selectedStatus.toLowerCase().trim();
      result = result.filter(r => r.status && r.status.toLowerCase().trim() === targetStatus);
    }

    this.filteredRecords = result;
    this.currentPage = 1;
  }

  get countPresent(): number {
    return this.historyRecords.filter(r => r.status && r.status.toLowerCase().trim() === 'presente').length;
  }

  get countLate(): number {
    return this.historyRecords.filter(r => r.status && r.status.toLowerCase().trim() === 'tarde').length;
  }

  get countAbsent(): number {
    return this.historyRecords.filter(r => r.status && r.status.toLowerCase().trim() === 'ausente').length;
  }

  get countJustified(): number {
    return this.historyRecords.filter(r => r.status && r.status.toLowerCase().trim() === 'justificado').length;
  }

  get countMorning(): number {
    return this.historyRecords.filter(r => (r.shift || r.student?.shift) === 'mañana').length;
  }

  get countAfternoon(): number {
    return this.historyRecords.filter(r => (r.shift || r.student?.shift) === 'tarde').length;
  }

  get avgDuration(): string {
    const valid = this.historyRecords.filter(r => (r.sessionDurationSeconds || r.durationSeconds) > 0);
    if (valid.length === 0) return '--';
    const sum = valid.reduce((acc, r) => acc + (r.sessionDurationSeconds || r.durationSeconds), 0);
    return (sum / valid.length).toFixed(1) + 's';
  }

  exportToExcel() {
    if (!this.filteredRecords || this.filteredRecords.length === 0) {
      alert('No hay registros disponibles para exportar en esta fecha.');
      return;
    }

    // Encabezados en formato CSV compatible con Excel
    const headers = ['Fecha', 'Estudiante', 'DNI', 'Aula / Grado', 'Turno', 'Hora Entrada', 'Duración (seg)', 'Estado', 'Observación'];
    
    const rows = this.filteredRecords.map(r => [
      `"${r.date || this.selectedDate}"`,
      `"${r.student ? r.student.firstName + ' ' + r.student.lastName : 'Estudiante'}"`,
      `"${r.student?.dni || ''}"`,
      `"${r.student?.course?.name || '3ro de Secundaria'}"`,
      `"${(r.shift || r.student?.shift || 'mañana').toUpperCase()}"`,
      `"${r.checkInTime || '--:--'}"`,
      `"${r.durationSeconds || r.sessionDurationSeconds || 0}"`,
      `"${(r.status || 'ausente').toUpperCase()}"`,
      `"${(r.justificationReason || '').replace(/"/g, '""')}"`
    ]);

    // Usar BOM \uFEFF para que Excel reconozca tildes y caracteres en español correctamente
    const csvContent = '\uFEFF' + [headers.join(';'), ...rows.map(e => e.join(';'))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Reporte_Asistencias_${this.selectedDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
}

