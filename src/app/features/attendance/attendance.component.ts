import { Component, OnInit, inject, ChangeDetectorRef, NgZone } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { StudentService } from '../../core/services/student.service';
import { AttendanceService } from '../../core/services/attendance.service';
import { AuthService } from '../../core/services/auth.service';
import { CourseService } from '../../core/services/course.service';
import { JustificationService } from '../../core/services/justification.service';

import { ScheduleConfigService } from '../../core/services/schedule-config.service';

@Component({
  selector: 'app-attendance',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './attendance.component.html',
  styleUrl: './attendance.component.scss',
})
export class AttendanceComponent implements OnInit {
  private readonly studentService = inject(StudentService);
  private readonly attendanceService = inject(AttendanceService);
  private readonly courseService = inject(CourseService);
  private readonly scheduleConfigService = inject(ScheduleConfigService);
  private readonly justificationService = inject(JustificationService);
  private readonly authService = inject(AuthService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly ngZone = inject(NgZone);

  currentUser = this.authService.currentUser;

  courses: any[] = [];
  isLoadingData = true;
  students: any[] = [];
  attendanceDate = '';
  selectedCourseId = 1;
  selectedShift = 'mañana';

  limitOnTime = '';
  limitTardiness = '';
  limitCutoff = '';
  shiftSchedules: { [shift: string]: { entryTime: string; toleranceTime: string; cutoffTime: string } } = {};

  loadSchedules() {
    this.scheduleConfigService.getAllSchedules().subscribe({
      next: (list) => {
        if (list && list.length > 0) {
          list.forEach((item) => {
            const raw = (item.shift || '').toLowerCase();
            const key = raw.includes('tar') ? 'tarde' : 'mañana';
            this.shiftSchedules[key] = {
              entryTime: item.entryTime,
              toleranceTime: item.toleranceTime,
              cutoffTime: item.cutoffTime || (key === 'mañana' ? '09:00' : '14:30')
            };
          });
          if (this.shiftSchedules[this.selectedShift]) {
            this.limitOnTime = this.shiftSchedules[this.selectedShift].entryTime;
            this.limitTardiness = this.shiftSchedules[this.selectedShift].toleranceTime;
            this.limitCutoff = this.shiftSchedules[this.selectedShift].cutoffTime;
          }
        }
      }
    });
  }

  getShiftOptionLabel(shift: string): string {
    const title = shift === 'mañana' ? 'Turno Mañana' : 'Turno Tarde';
    const config = this.shiftSchedules[shift];
    if (config && config.entryTime) {
      return `${title} (${this.formatTimeAmPm(config.entryTime)} - Cierre: ${this.formatTimeAmPm(config.cutoffTime)})`;
    }
    return title;
  }

  onShiftChange() {
    if (this.shiftSchedules[this.selectedShift]) {
      this.limitOnTime = this.shiftSchedules[this.selectedShift].entryTime;
      this.limitTardiness = this.shiftSchedules[this.selectedShift].toleranceTime;
      this.limitCutoff = this.shiftSchedules[this.selectedShift].cutoffTime;
    }
    this.scheduleConfigService.getScheduleByShift(this.selectedShift).subscribe({
      next: (config) => {
        if (config) {
          this.limitOnTime = config.entryTime;
          this.limitTardiness = config.toleranceTime;
          this.limitCutoff = config.cutoffTime || (this.selectedShift === 'tarde' ? '14:30' : '09:00');
          this.shiftSchedules[this.selectedShift] = {
            entryTime: config.entryTime,
            toleranceTime: config.toleranceTime,
            cutoffTime: this.limitCutoff
          };
        }
        this.onDateOrCourseChange();
      },
      error: () => this.onDateOrCourseChange()
    });
  }

  formatTimeAmPm(timeStr: string): string {
    if (!timeStr) return '';
    const parts = timeStr.split(':');
    if (parts.length < 2) return timeStr;
    let h = parseInt(parts[0], 10);
    const m = parts[1];
    if (isNaN(h)) return timeStr;
    const period = h >= 12 ? 'PM' : 'AM';
    const displayH = h % 12 === 0 ? 12 : h % 12;
    const paddedH = String(displayH).padStart(2, '0');
    return `${paddedH}:${m} ${period}`;
  }

  isEditing = false;
  hasExistingRecords = false;
  isWeekend = false;
  isFutureDate = false;
  todayDate = new Date().toISOString().split('T')[0];

  // Cronómetro de sesión de toma de asistencia
  sessionStartMs: number | null = null;
  sessionElapsedSeconds = 0;
  private sessionTimerInterval: any = null;

  startSessionTimer() {
    this.sessionStartMs = Date.now();
    this.sessionElapsedSeconds = 0;
    if (this.sessionTimerInterval) clearInterval(this.sessionTimerInterval);
    this.sessionTimerInterval = setInterval(() => {
      this.sessionElapsedSeconds = Math.floor((Date.now() - this.sessionStartMs!) / 1000);
      this.cdr.detectChanges();
    }, 1000);
  }

  stopSessionTimer() {
    if (this.sessionTimerInterval) { clearInterval(this.sessionTimerInterval); this.sessionTimerInterval = null; }
  }

  // Registro local temporal de asistencia
  attendanceSheet: {
    [studentId: number]: {
      status: string;
      justificationReason: string;
    };
  } = {};

  successMessage = '';
  errorMessage = '';
  isSaving = false;

  // Datos para Padres con Múltiples Hijos
  myChildren: any[] = [];
  selectedChildId: number | 'ALL' = 'ALL';
  selectedChild: any = null;
  parentAttendanceRecords: any[] = [];

  getMostRecentWeekday(): string {
    const d = new Date();
    const day = d.getDay(); // 0 = Domingo, 6 = Sábado
    if (day === 0) {
      d.setDate(d.getDate() - 2); // Retroceder a Viernes
    } else if (day === 6) {
      d.setDate(d.getDate() - 1); // Retroceder a Viernes
    }
    return d.toISOString().split('T')[0];
  }

  ngOnInit() {
    this.attendanceDate = this.getMostRecentWeekday();
    this.checkWeekendAndFuture();
    this.loadSchedules();

    if (this.currentUser()?.rol === 'padre') {
      this.loadParentChildrenData();
    } else {
      this.loadCourses();
    }
  }

  loadParentChildrenData() {
    const user = this.currentUser();
    if (!user) return;

    this.studentService.getAllStudents().subscribe({
      next: (data) => {
        const list = (data || []).filter((s: any) => {
          if (s.parentUser && (s.parentUser.id === user.id || s.parentUser.email === user.email)) {
            return true;
          }
          if (s.guardianPhone && user.phone && s.guardianPhone === user.phone) {
            return true;
          }
          return false;
        });
        this.myChildren = list;
        if (list.length > 0) {
          if (this.selectedChildId === 'ALL') {
            this.selectedChildId = list[0].id;
            this.selectedChild = list[0];
          } else {
            this.selectedChild = list.find((c: any) => c.id === Number(this.selectedChildId)) || list[0];
          }
          this.loadParentAttendanceHistory();
        }
        this.cdr.detectChanges();
      }
    });
  }

  onParentChildChange() {
    if (this.selectedChildId === 'ALL') {
      this.selectedChild = this.myChildren.length > 0 ? this.myChildren[0] : null;
    } else {
      this.selectedChild = this.myChildren.find((c: any) => c.id === Number(this.selectedChildId)) || null;
    }
    this.loadParentAttendanceHistory();
  }

  parentJustifications: any[] = [];

  loadParentAttendanceHistory() {
    if (!this.selectedChild) { this.isLoadingData = false; return; }
    this.isLoadingData = true;
    this.attendanceService.getStudentAttendanceHistory(this.selectedChild.id).subscribe({
      next: (records) => {
        this.parentAttendanceRecords = records || [];
        this.justificationService.getAllJustifications().subscribe({
          next: (justs) => {
            this.isLoadingData = false;
            this.parentJustifications = (justs || []).filter(
              (j: any) => j.student && j.student.id === this.selectedChild.id
            );
            this.cdr.detectChanges();
          },
          error: () => { this.isLoadingData = false; this.cdr.detectChanges(); }
        });
      },
      error: () => {
        this.parentAttendanceRecords = [];
        this.isLoadingData = false;
        this.cdr.detectChanges();
      }
    });
  }

  getPendingJustificationForDate(dateStr: string): any | null {
    if (!dateStr || !this.parentJustifications || this.parentJustifications.length === 0) return null;
    const formattedDate = dateStr.split('T')[0];
    return this.parentJustifications.find(
      (j) => j.absenceDate === formattedDate && j.status === 'pendiente'
    ) || null;
  }

  loadCourses() {
    this.courseService.getAllCourses().subscribe({
      next: (data) => {
        this.courses = data;
        if (data.length > 0) {
          this.selectedCourseId = data[0].id;
        }
        this.loadCourseStudents();
      },
      error: () => {
        this.loadCourseStudents();
      }
    });
  }

  loadCourseStudents() {
    this.checkWeekendAndFuture();
    this.isLoadingData = true;
    this.studentService.getAllStudents().subscribe({
      next: (data) => {
        // Filtrar por el curso seleccionado
        const courseStudents = (data || []).filter((s: any) => !s.course || Number(s.course.id) === Number(this.selectedCourseId));
        // Filtrar por el turno activo (mañana / tarde)
        this.students = courseStudents.filter(
          (s: any) => (s.shift || 'mañana').toLowerCase() === this.selectedShift.toLowerCase()
        );

        // Inicializar la planilla de asistencia vacía para cada alumno (SIN MARCAR POR DEFECTO HASTA QUE EL DOCENTE UBIQUE EL ESTADO)
        this.attendanceSheet = {};
        this.students.forEach((s) => {
          this.attendanceSheet[s.id] = {
            status: '', // Estado neutro vacío por defecto (requiere selección del docente)
            justificationReason: '',
          };
        });

        this.cdr.detectChanges();
        // Intentar cargar la planilla guardada anteriormente para esa fecha si existe
        this.loadExistingAttendanceReport();
      },
      error: (err) => {
        console.error('Error al cargar alumnos del curso:', err);
        this.isLoadingData = false;
        this.cdr.detectChanges();
      },
    });
  }

  markAllStatus(newStatus: string) {
    if (!this.isEditing || this.isWeekend || this.isFutureDate) return;
    this.students.forEach((s) => {
      this.attendanceSheet[s.id].status = newStatus;
    });
    this.cdr.detectChanges();
  }

  checkWeekend() {
    this.checkWeekendAndFuture();
  }

  checkWeekendAndFuture() {
    if (!this.attendanceDate) return;

    // 1. Validar fecha futura
    if (this.attendanceDate > this.todayDate) {
      this.isFutureDate = true;
      this.errorMessage = `Atención: No se permite registrar ni consultar asistencias para fechas futuras (${this.attendanceDate}). La fecha máxima es hoy (${this.todayDate}).`;
      this.isEditing = false;
      return;
    } else {
      this.isFutureDate = false;
    }

    // 2. Validar fin de semana
    const parts = this.attendanceDate.split('-');
    if (parts.length === 3) {
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      const d = new Date(year, month, day);
      const dayOfWeek = d.getDay(); // 0 = Domingo, 6 = Sábado
      if (dayOfWeek === 0 || dayOfWeek === 6) {
        this.isWeekend = true;
        this.errorMessage = `Atención: La fecha seleccionada (${this.attendanceDate}) corresponde a un fin de semana (${dayOfWeek === 0 ? 'Domingo' : 'Sábado'}). Seleccione un día hábil (Lunes a Viernes).`;
        this.isEditing = false;
      } else {
        this.isWeekend = false;
        if (this.errorMessage.includes('fin de semana') || this.errorMessage.includes('fechas futuras') || this.errorMessage.includes('fines de semana')) {
          this.errorMessage = '';
        }
      }
    }
  }

  loadExistingAttendanceReport() {
    if (!this.attendanceDate) return;

    this.checkWeekendAndFuture();
    if (this.isFutureDate || this.isWeekend) { this.isLoadingData = false; return; }

    this.attendanceService
      .getCourseAttendanceReport(this.selectedCourseId, this.attendanceDate)
      .subscribe({
        next: (savedAttendances) => {
          this.ngZone.run(() => {
            if (savedAttendances && savedAttendances.length > 0) {
              this.hasExistingRecords = true;
              this.isEditing = false; // Bloqueado por defecto
              savedAttendances.forEach((record: any) => {
                if (this.attendanceSheet[record.student.id]) {
                  this.attendanceSheet[record.student.id].status = record.status;
                  this.attendanceSheet[record.student.id].justificationReason =
                    record.justificationReason || '';
                }
              });
            } else {
              this.hasExistingRecords = false;
              this.isEditing = false; // Espera a presionar "Tomar Asistencia"
            }
            this.isLoadingData = false;
            this.cdr.detectChanges();
          });
        },
        error: (err) => {
          this.isLoadingData = false;
          this.ngZone.run(() => {
            console.error('Error al verificar asistencia existente:', err);
            this.cdr.detectChanges();
          });
        },
      });
  }

  isAdmin(): boolean {
    const r = (this.currentUser()?.rol || '').toLowerCase();
    return r === 'admin' || r === 'administrador';
  }

  adminBypassConfirmed = false;

  confirmAdminBypass() {
    if (!this.isAdmin()) return;
    this.adminBypassConfirmed = true;
    this.isEditing = true;
    this.startSessionTimer();
    this.successMessage = 'Acción de asistencia habilitada con autorización de Administrador.';
    setTimeout(() => (this.successMessage = ''), 4000);
    this.cdr.detectChanges();
  }

  onDateOrCourseChange() {
    this.adminBypassConfirmed = false;
    this.successMessage = '';
    this.errorMessage = '';
    this.checkWeekendAndFuture();
    if (this.isWeekend || this.isFutureDate) {
      this.isLoadingData = false;
      this.cdr.detectChanges();
    }
    this.loadCourseStudents();
  }

  getEffectiveCutoff(): string {
    return this.limitCutoff || (this.selectedShift === 'tarde' ? '14:30' : '09:00');
  }

  isOutsideScheduleWindow(): boolean {
    if (this.isWeekend || this.isFutureDate) return true;
    return false;
  }

  getScheduleWindowErrorMessage(): string {
    if (this.isWeekend) {
      return 'Acceso Restringido: No se puede registrar asistencia en fin de semana (Sábado o Domingo). Seleccione un día hábil (Lunes a Viernes).';
    }
    if (this.isFutureDate) {
      return `Fecha Futura: No se permite registrar asistencia en fechas posteriores a hoy (${this.attendanceDate}).`;
    }
    return '';
  }

  enableAttendanceTaking() {
    if (this.isWeekend || this.isFutureDate) {
      this.errorMessage = this.getScheduleWindowErrorMessage();
      return;
    }
    this.isEditing = true;
    this.startSessionTimer();
    this.successMessage = 'Edición de asistencia habilitada. Modifique los estados y haga clic en "Guardar Planilla de Asistencia".';
    setTimeout(() => (this.successMessage = ''), 4000);
  }

    cancelEditing() {
    this.isEditing = false;
    this.stopSessionTimer();
    this.sessionStartMs = null;
    this.sessionElapsedSeconds = 0;
    this.errorMessage = '';
    this.successMessage = 'Edición cancelada. Se restablecieron los registros originales.';
    this.loadExistingAttendanceReport();
    setTimeout(() => (this.successMessage = ''), 3500);
  }

  deleteDayRecords() {
    if (!confirm(`¿Está seguro de eliminar TODOS los registros de asistencia del día ${this.attendanceDate}?`)) return;

    this.attendanceService.deleteCourseAttendance(this.selectedCourseId, this.attendanceDate).subscribe({
      next: () => {
        this.successMessage = 'Registros de asistencia del día eliminados correctamente.';
        this.hasExistingRecords = false;
        this.isEditing = false;
        this.loadCourseStudents();
        setTimeout(() => (this.successMessage = ''), 3000);
      },
      error: () => {
        this.errorMessage = 'No se pudieron eliminar los registros del día';
      }
    });
  }

  onSubmitAttendance() {
    if (this.isSaving) return;

    if (this.isWeekend || this.isFutureDate) {
      this.errorMessage = 'No se puede registrar asistencia en fines de semana ni fechas futuras.';
      return;
    }

    if (this.isOutsideScheduleWindow()) {
      if (this.isAdmin()) {
        const wantsToProceed = confirm(
          `${this.getScheduleWindowErrorMessage()}\n\n¿Desea continuar con la acción de asistencia como Administrador?`
        );
        if (wantsToProceed) {
          this.adminBypassConfirmed = true;
        } else {
          this.errorMessage = this.getScheduleWindowErrorMessage();
          return;
        }
      } else {
        this.errorMessage = this.getScheduleWindowErrorMessage();
        return;
      }
    }

    // Validar que el docente haya seleccionado el estado para todos los estudiantes
    const unmarkedStudents = this.students.filter(s => !this.attendanceSheet[s.id] || !this.attendanceSheet[s.id].status);
    if (unmarkedStudents.length > 0) {
      this.errorMessage = `Atención: Hay ${unmarkedStudents.length} estudiante(s) sin marcar estado (Presente, Tarde, Ausente o Justificado). Debe indicar el estado de todos los alumnos antes de guardar la planilla.`;
      return;
    }

    this.successMessage = '';
    this.errorMessage = '';


    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;

    // Calcular duración de la sesión antes de detener el timer
    const sessionDurationSeconds = this.sessionStartMs
      ? Math.floor((Date.now() - this.sessionStartMs) / 1000)
      : undefined;
    this.stopSessionTimer();
    this.sessionStartMs = null;
    this.sessionElapsedSeconds = 0;

    const recordsPayload = this.students.map((s) => {
      const currentStatus = this.attendanceSheet[s.id].status;
      // Solo asignar checkInTime a presente/tarde o si el alumno ya tenia una marcacion fisica
      const isAbsentOrJustified = currentStatus === 'ausente' || currentStatus === 'justificado';
      return {
        studentId: s.id,
        status: currentStatus,
        date: this.attendanceDate,
        shift: this.selectedShift,
        checkInTime: isAbsentOrJustified ? undefined : timeStr,
        justificationReason:
          currentStatus === 'justificado'
            ? this.attendanceSheet[s.id].justificationReason
            : undefined,
        sessionDurationSeconds,
        isAdminOverride: this.isAdmin()
      };
    });

    this.isSaving = true;
    this.cdr.detectChanges();

    this.attendanceService.recordBulkAttendance(recordsPayload).subscribe({
      next: () => {
        this.ngZone.run(() => {
          this.isSaving = false;
          this.isEditing = false; // Bloquear planilla de inmediato tras guardar
          this.hasExistingRecords = true;
          this.adminBypassConfirmed = false;
          this.successMessage = '✅ ¡PLANILLA REGISTRADA CORRECTAMENTE! La asistencia de todos los alumnos ha sido guardada en la base de datos.';
          this.loadExistingAttendanceReport(); // Refrescar reporte oficial
          this.cdr.detectChanges(); // Actualización reactiva inmediata
          setTimeout(() => {
            this.ngZone.run(() => {
              this.successMessage = '';
              this.cdr.detectChanges();
            });
          }, 4000);
        });
      },
      error: (err) => {
        this.ngZone.run(() => {
          this.isSaving = false;
          this.errorMessage = err?.error?.message || 'Error al guardar la planilla de asistencia';
          this.cdr.detectChanges();
        });
      },
    });
  }

  // Getters para Tarjetas KPI Resumen
  get countPresent(): number {
    return Object.values(this.attendanceSheet).filter((s) => s.status === 'presente').length;
  }

  get countLate(): number {
    return Object.values(this.attendanceSheet).filter((s) => s.status === 'tarde').length;
  }

  get countAbsent(): number {
    return Object.values(this.attendanceSheet).filter((s) => s.status === 'ausente').length;
  }

  get countJustified(): number {
    return Object.values(this.attendanceSheet).filter((s) => s.status === 'justificado').length;
  }

  get totalStudentsCount(): number {
    return this.students.length;
  }

  get percentPresent(): number {
    if (this.totalStudentsCount === 0) return 0;
    return Math.round(((this.countPresent + this.countJustified) / this.totalStudentsCount) * 100);
  }

  get percentLate(): number {
    if (this.totalStudentsCount === 0) return 0;
    return Math.round((this.countLate / this.totalStudentsCount) * 100);
  }

  get percentAbsent(): number {
    if (this.totalStudentsCount === 0) return 0;
    return Math.round((this.countAbsent / this.totalStudentsCount) * 100);
  }

  // Getters Dinámicos para el Portal del Padre (Multi-Hijo)
  get parentCountPresent(): number {
    return this.parentAttendanceRecords.filter((r) => r.status === 'presente').length;
  }
  get parentCountLate(): number {
    return this.parentAttendanceRecords.filter((r) => r.status === 'tarde').length;
  }
  get parentCountAbsent(): number {
    return this.parentAttendanceRecords.filter((r) => r.status === 'ausente').length;
  }
  get parentCountJustified(): number {
    return this.parentAttendanceRecords.filter((r) => r.status === 'justificado').length;
  }
  get parentPercentPresent(): number {
    const total = this.parentAttendanceRecords.length;
    if (total === 0) return 100;
    return Math.round(((this.parentCountPresent + this.parentCountJustified) / total) * 100);
  }
}





