import { Component, OnInit, OnDestroy, inject, ChangeDetectorRef, NgZone } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { StudentService } from '../../core/services/student.service';
import { AttendanceService } from '../../core/services/attendance.service';
import { CourseService } from '../../core/services/course.service';
import { JustificationService } from '../../core/services/justification.service';
import { AuthService } from '../../core/services/auth.service';
import { Html5Qrcode } from 'html5-qrcode';

export interface ScanResult {
  student: any;
  timestamp: string;
  calculatedStatus: 'presente' | 'tarde' | 'ausente' | 'justificado';
  justificationInfo?: any;
  overrideApplied?: boolean;
}

import { ScheduleConfigService } from '../../core/services/schedule-config.service';

@Component({
  selector: 'app-qr-attendance',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './qr-attendance.component.html',
  styleUrl: './qr-attendance.component.scss'
})
export class QrAttendanceComponent implements OnInit, OnDestroy {
  private readonly studentService = inject(StudentService);
  private readonly attendanceService = inject(AttendanceService);
  private readonly courseService = inject(CourseService);
  private readonly justificationService = inject(JustificationService);
  private readonly scheduleConfigService = inject(ScheduleConfigService);
  private readonly authService = inject(AuthService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly ngZone = inject(NgZone);

  currentUser = this.authService.currentUser;

  courses: any[] = [];
  students: any[] = [];         // Filtrado por curso + turno seleccionado
  allStudents: any[] = [];      // TODOS los estudiantes para búsqueda QR global
  justifications: any[] = [];
  attendanceSheet: { [studentId: number]: any } = {};
  isLoadingData = true;

  selectedCourseId = 0;
  selectedShift: 'mañana' | 'tarde' = 'mañana';
  attendanceDate = new Date().toISOString().split('T')[0];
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

  // Control de fecha válida
  todayDate = new Date().toISOString().split('T')[0];
  isWeekend = false;
  isFutureDate = false;
  dateErrorMessage = '';

  checkDateValidity() {
    const date = this.attendanceDate;
    this.dateErrorMessage = '';
    if (date > this.todayDate) {
      this.isFutureDate = true;
      this.isWeekend = false;
      this.dateErrorMessage = `⚠️ No se puede registrar asistencia en fecha futura (${date}). La fecha máxima es hoy.`;
      return;
    }
    this.isFutureDate = false;
    const parts = date.split('-');
    const d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
    const dow = d.getDay();
    if (dow === 0 || dow === 6) {
      this.isWeekend = true;
      this.dateErrorMessage = `⚠️ No hay clases los fines de semana (${dow === 0 ? 'Domingo' : 'Sábado'}). Seleccione un día hábil.`;
    } else {
      this.isWeekend = false;
    }
  }

  // Vista Limpia de Carnets
  showCarnets = false;
  activeTab: 'scanner' | 'sheet' | 'metrics' | 'cards' = 'scanner';
  searchTerm = '';
  // Flag: si el QR ya se está procesando, ignorar nuevos scans hasta resolver
  isQrProcessing = false;
  // Control de visualización: no mostrar la tabla debajo del escaneo hasta que se haya escaneado el primer carnet QR
  hasScannedInSession = false;

  toggleCarnetsView() {
    this.showCarnets = !this.showCarnets;
  }

  // Configuración Institucional de Horarios por Turno
  limitOnTime = '';
  limitTardiness = '';
  limitCutoff = '';

  // Estado del Escáner por Cámara
  isCameraActive = false;
  cameraError = '';
  html5QrcodeScanner: Html5Qrcode | null = null;
  availableCameras: Array<{ id: string; label: string }> = [];
  selectedCameraId = '';

  // Último Alumno Escaneado / Notificación
  lastScannedResult: ScanResult | null = null;
  scannedHistory: ScanResult[] = [];
  activeToast: { message: string; type: 'success' | 'warning' | 'info' | 'error'; undoStudentId?: number } | null = null;
  toastTimeout: any = null;

  // Modal / Edición Manual y Justificación
  showManualJustificationModal = false;
  selectedStudentForModal: any = null;
  manualReason = '';

  // Modal de Códigos QR por ID para Pruebas e Impresión
  showQrModal = false;
  selectedStudentForQr: any = null;

  // Modos de entrada rápida
  manualIdInput = '';

  ngOnInit() {
    this.loadInitialData();
    this.checkDateValidity();
  }

  ngOnDestroy() {
    this.stopCamera();
  }

  shiftSchedules: { [shift: string]: { entryTime: string; toleranceTime: string; cutoffTime: string } } = {};

  loadInitialData() {
    this.loadCourses();
    this.loadJustifications();
    this.loadAllSchedules();
    this.loadShiftScheduleConfig();
  }

  loadAllSchedules() {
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

  loadShiftScheduleConfig() {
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
      },
      error: () => {}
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

  isAdmin(): boolean {
    const r = (this.currentUser()?.rol || '').toLowerCase();
    return r === 'admin' || r === 'administrador';
  }

  adminBypassConfirmed = false;

  confirmAdminBypass() {
    if (!this.isAdmin()) return;
    this.adminBypassConfirmed = true;
    this.showToast('Acción de escaneo QR habilitada con autorización de Administrador.', 'success');
    this.cdr.detectChanges();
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
      return 'Acceso Restringido: No se puede registrar asistencia por QR en fin de semana (Sábado o Domingo). Seleccione un día hábil (Lunes a Viernes).';
    }
    if (this.isFutureDate) {
      return `Fecha Futura: No se permite registrar asistencia en fechas posteriores a hoy (${this.attendanceDate}).`;
    }
    return '';
  }

  onShiftChange() {
    this.loadShiftScheduleConfig();
    this.onCourseOrDateChange();
  }

  loadCourses() {
    this.courseService.getAllCourses().subscribe({
      next: (data) => {
        this.courses = data;
        if (data.length > 0) {
          this.selectedCourseId = data[0].id;
        }
        this.loadCourseData();
      },
      error: () => this.loadCourseData()
    });
  }

  loadJustifications() {
    this.justificationService.getAllJustifications().subscribe({
      next: (data) => {
        this.justifications = data || [];
        this.cdr.detectChanges();
      },
      error: (err) => console.error('Error al cargar justificaciones:', err)
    });
  }

  loadCourseData() {
    this.isLoadingData = true;
    this.studentService.getAllStudents().subscribe({
      next: (data) => {
        // Guardar todos los estudiantes para la búsqueda global del QR
        this.allStudents = data || [];

        // Filtrar por el curso seleccionado
        const courseStudents = (data || []).filter((s: any) => !s.course || Number(s.course.id) === Number(this.selectedCourseId));
        // Filtrar por el turno activo (mañana / tarde)
        this.students = courseStudents.filter(
          (s: any) => (s.shift || 'mañana').toLowerCase() === this.selectedShift.toLowerCase()
        );

        this.attendanceSheet = {};
        this.students.forEach((s) => {
          this.attendanceSheet[s.id] = {
            status: 'ausente',
            checkInTime: null,
            justificationReason: ''
          };
        });

        this.loadExistingAttendance();
      }
    });
  }

  loadExistingAttendance() {
    if (!this.attendanceDate || !this.selectedCourseId) return;
    this.attendanceService.getCourseAttendanceReport(Number(this.selectedCourseId), this.attendanceDate).subscribe({
      next: (savedRecords) => {
        if (savedRecords && savedRecords.length > 0) {
          savedRecords.forEach((rec: any) => {
            if (this.attendanceSheet[rec.student.id]) {
              this.attendanceSheet[rec.student.id] = {
                status: rec.status,
                checkInTime: rec.checkInTime,
                justificationReason: rec.justificationReason || ''
              };
            }
          });
        }
        this.cdr.detectChanges();
      }
    });
  }

  onCourseOrDateChange() {
    this.adminBypassConfirmed = false;
    this.checkDateValidity();
    this.loadCourseData();
    this.loadJustifications();
  }

  // ==========================================
  // LÓGICA DE CONTROL Y CAMARA QR
  // ==========================================

  async toggleCamera() {
    if (this.isCameraActive) {
      await this.stopCamera();
    } else {
      if (this.isWeekend || this.isFutureDate) {
        this.showToast(this.dateErrorMessage || 'No se puede escanear en día no hábil.', 'error');
        return;
      }
      if (this.isOutsideScheduleWindow()) {
        if (this.isAdmin()) {
          const wantsToProceed = confirm(
            `${this.getScheduleWindowErrorMessage()}\n\n¿Desea continuar con la acción de asistencia como Administrador?`
          );
          if (wantsToProceed) {
            this.confirmAdminBypass();
            await this.startCamera();
            return;
          }
        }
        this.showToast(this.getScheduleWindowErrorMessage(), 'error');
        return;
      }
      await this.startCamera();
    }
  }

  async startCamera() {
    if (this.isWeekend || this.isFutureDate) {
      this.cameraError = this.dateErrorMessage || 'No se puede escanear en día no hábil.';
      this.isCameraActive = false;
      return;
    }
    if (this.isOutsideScheduleWindow()) {
      this.cameraError = this.getScheduleWindowErrorMessage();
      this.isCameraActive = false;
      return;
    }
    this.hasScannedInSession = false;
    this.cameraError = '';
    try {
      this.isCameraActive = true;
      this.cdr.detectChanges();
      // Esperar un instante para que Angular monte <div id="qr-reader"> en el DOM
      await new Promise((resolve) => setTimeout(resolve, 100));

      const devices = await Html5Qrcode.getCameras();
      if (devices && devices.length > 0) {
        this.availableCameras = devices;
        this.selectedCameraId = devices[0].id;

        if (this.html5QrcodeScanner) {
          try {
            await this.html5QrcodeScanner.stop();
            this.html5QrcodeScanner.clear();
          } catch (_) {}
        }

        this.html5QrcodeScanner = new Html5Qrcode('qr-reader');

        const config = { fps: 10, qrbox: { width: 250, height: 250 } };
        await this.html5QrcodeScanner.start(
          this.selectedCameraId,
          config,
          (decodedText) => {
            this.ngZone.run(() => {
              this.onQrScanned(decodedText);
            });
          },
          () => {}
        );
        this.showToast('Cámara activada. Escanee el carnet QR del estudiante.', 'info');
        this.cdr.detectChanges();
      } else {
        this.cameraError = 'No se detectaron cámaras en el dispositivo.';
        this.isCameraActive = false;
        this.cdr.detectChanges();
      }
    } catch (err: any) {
      console.error('Error al iniciar la cámara:', err);
      this.cameraError = 'Permiso de cámara denegado o dispositivo no disponible. Puede probar con la entrada manual de ID.';
      this.isCameraActive = false;
      this.cdr.detectChanges();
    }
  }

  async stopCamera() {
    if (this.html5QrcodeScanner) {
      try {
        await this.html5QrcodeScanner.stop();
        await this.html5QrcodeScanner.clear();
      } catch (e) {
        console.error('Error deteniendo cámara', e);
      }
      this.html5QrcodeScanner = null;
    }
    this.isCameraActive = false;
    this.cdr.detectChanges();
  }

  // ==========================================
  // PROCESAMIENTO DEL ESCANEO QR (POR STUDENT ID)
  // ==========================================

  // Interfaz de Confirmación Única del Estudiante Escaneado por QR
  isSingleStudentConfirming = false;
  scannedConfirmationStudent: any = null;
  scannedConfirmationStatus: 'presente' | 'tarde' | 'ausente' | 'justificado' = 'presente';
  scannedConfirmationTime = '';
  scannedConfirmationReason = '';
  scannedConfirmationParentJust: any = null;

  // Cronómetro de sesión: registra desde cuándo se abrió la confirmación
  sessionStartMs: number | null = null;
  sessionElapsedSeconds = 0;
  private sessionTimerInterval: any = null;

  onQrScanned(rawPayload: any) {
    console.log('[QR SCANNER] Lectura detectada:', rawPayload);

    // Guard 1: Si ya hay un escaneo en proceso o confirmación pendiente, ignorar disparos adicionales de la cámara
    if (this.isQrProcessing || this.isSingleStudentConfirming) return;

    // Guard 2: No procesar si es fin de semana o fecha futura
    if (this.isWeekend || this.isFutureDate) {
      this.isQrProcessing = true;
      this.playAudioFeedback('error');
      this.showToast(this.dateErrorMessage || 'No se puede registrar asistencia en fin de semana ni fecha futura.', 'error');
      setTimeout(() => { this.isQrProcessing = false; }, 2000);
      return;
    }

    // Guard 3: Validar ventana horaria
    if (this.isOutsideScheduleWindow()) {
      this.isQrProcessing = true;
      this.playAudioFeedback('error');
      this.showToast(this.getScheduleWindowErrorMessage(), 'error');
      setTimeout(() => { this.isQrProcessing = false; }, 2000);
      return;
    }

    // Marcar como procesando para bloquear disparos simultáneos
    this.isQrProcessing = true;

    let cleanCode = '';
    if (typeof rawPayload === 'object' && rawPayload !== null) {
      cleanCode = rawPayload.text || rawPayload.decodedText || JSON.stringify(rawPayload);
    } else {
      cleanCode = rawPayload ? String(rawPayload).trim() : '';
    }

    // Limpiar comillas envolventes si las tiene
    if ((cleanCode.startsWith('"') && cleanCode.endsWith('"')) || (cleanCode.startsWith("'") && cleanCode.endsWith("'"))) {
      cleanCode = cleanCode.substring(1, cleanCode.length - 1).trim();
    }
    try {
      if (cleanCode.includes('%7B') || cleanCode.includes('%22') || cleanCode.includes('%20')) {
        cleanCode = decodeURIComponent(cleanCode);
      }
    } catch (_) {}

    // Si viene como URL con parámetro data=
    if (cleanCode.includes('data=')) {
      try {
        const urlParams = cleanCode.split('data=')[1];
        if (urlParams) {
          cleanCode = decodeURIComponent(urlParams.split('&')[0]);
        }
      } catch (_) {}
    }

    let targetStudentId: number | null = null;
    let targetDni: string | null = null;

    // 1. Intentar parsear JSON
    try {
      const parsed = JSON.parse(cleanCode);
      if (parsed.studentId) targetStudentId = Number(parsed.studentId);
      else if (parsed.id) targetStudentId = Number(parsed.id);
      if (parsed.dni) targetDni = String(parsed.dni).trim();
    } catch (_) {}

    // 2. Regex fallback para capturar studentId o dni
    if (!targetStudentId) {
      const idMatch = cleanCode.match(/(?:studentId|id)["':\s=]+(\d+)/i);
      if (idMatch) targetStudentId = Number(idMatch[1]);
    }
    if (!targetDni) {
      const dniMatch = cleanCode.match(/(?:dni)["':\s=]+([0-9A-Za-z]+)/i);
      if (dniMatch) targetDni = dniMatch[1].trim();
    }

    // 3. Fallbacks para formato string
    if (!targetStudentId && !targetDni) {
      if (cleanCode.startsWith('STUDENT-')) {
        targetStudentId = Number(cleanCode.replace('STUDENT-', ''));
      } else if (!isNaN(Number(cleanCode)) && Number(cleanCode) < 1000) {
        targetStudentId = Number(cleanCode);
      } else if (/^\d{8}$/.test(cleanCode)) {
        targetDni = cleanCode;
      }
    }

    console.log('[QR SCANNER] Parseado:', { targetStudentId, targetDni, cleanCode });

    // Buscar estudiante — primero en el aula activa, luego en TODOS los estudiantes del sistema
    let student = this.students.find(
      (s) => (targetStudentId !== null && Number(s.id) === targetStudentId) || (targetDni !== null && String(s.dni).trim() === targetDni)
    );

    if (!student) {
      // Fallback: buscar en todos los estudiantes cargados (otros cursos / turnos)
      const anyStudent = this.allStudents.find(
        (s) => (targetStudentId !== null && Number(s.id) === targetStudentId) || (targetDni !== null && String(s.dni).trim() === targetDni)
      );
      if (anyStudent) {
        student = anyStudent;
        // Incorporar al arreglo local de estudiantes para que aparezca en la planilla visible inmediatamente
        if (!this.students.some(s => Number(s.id) === Number(student.id))) {
          this.students.unshift(student);
        }
        if (!this.attendanceSheet[anyStudent.id]) {
          this.attendanceSheet[anyStudent.id] = { status: 'ausente', checkInTime: null, justificationReason: '' };
        }
      } else {
        this.playAudioFeedback('error');
        this.showToast(`Código QR no coincide con ningún estudiante registrado (ID/DNI: ${targetStudentId || targetDni || cleanCode}).`, 'error');
        setTimeout(() => {
          this.isQrProcessing = false;
        }, 1500);
        return;
      }
    }

    // Calcular estado y hora de llegada
    const now = new Date();
    const currentHours = String(now.getHours()).padStart(2, '0');
    const currentMinutes = String(now.getMinutes()).padStart(2, '0');
    const currentSeconds = String(now.getSeconds()).padStart(2, '0');
    const currentTimeStr = `${currentHours}:${currentMinutes}:${currentSeconds}`;
    const currentFormatted = `${currentHours}:${currentMinutes}`;

    let calculatedStatus: 'presente' | 'tarde' | 'ausente' | 'justificado' = 'presente';
    if (this.limitOnTime && currentFormatted > this.limitOnTime) {
      calculatedStatus = 'tarde';
    }

    // Buscar si existe una justificación enviada por el apoderado en el sistema
    const parentJustification = this.justifications.find(
      (j) => j.student && Number(j.student.id) === Number(student.id) && j.absenceDate === this.attendanceDate
    );

    if (parentJustification) {
      calculatedStatus = 'justificado';
    }

    console.log('[QR SCANNER] Estudiante encontrado:', student.firstName, student.lastName, 'Estado calculado:', calculatedStatus);

    // Detener la cámara de inmediato para que la pestaña de escaneo se cierre
    // y no empuje hacia abajo el recuadro de tardanza / justificación
    this.stopCamera();

    // REGLA: Si llegó puntual (presente) O ya tiene justificación previa del apoderado,
    // SE REGISTRA DIRECTO DE MANERA AUTOMÁTICA (sin hacer esperar ni pedir confirmación innecesaria)
    if (calculatedStatus === 'presente' || (calculatedStatus === 'justificado' && parentJustification)) {
      this.autoSaveStudentAttendance(student, calculatedStatus, currentTimeStr, parentJustification);
      return;
    }

    // Si es TARDANZA sin justificación previa, abrimos el panel ágil para indicar si hay llamada previa o registrar tardanza
    this.openTardinessDecision(student, currentTimeStr);
  }

  autoSaveStudentAttendance(student: any, status: 'presente' | 'justificado', timeStr: string, parentJustification?: any) {
    if (this.isWeekend || this.isFutureDate) {
      this.playAudioFeedback('error');
      this.showToast(this.dateErrorMessage || 'No se puede registrar asistencia en fin de semana ni fecha futura.', 'error');
      this.isQrProcessing = false;
      return;
    }

    const reason = parentJustification ? `Justificación Apoderado: ${parentJustification.reason}` : undefined;

    // Si viene con justificación del apoderado, aprobarla automáticamente
    if (parentJustification && parentJustification.status !== 'aprobado') {
      this.justificationService.updateStatus(parentJustification.id, 'aprobado').subscribe({
        next: () => {
          parentJustification.status = 'aprobado';
          this.loadJustifications();
        }
      });
    }

    const payload = {
      studentId: student.id,
      date: this.attendanceDate,
      shift: student.shift || this.selectedShift,
      checkInTime: timeStr,
      status,
      justificationReason: reason,
      sessionDurationSeconds: 1,
      isAdminOverride: this.isAdmin()
    };

    this.attendanceService.recordAttendance(payload).subscribe({
      next: () => {
        // Asegurar que el estudiante esté en la lista visible
        if (!this.students.some(s => Number(s.id) === Number(student.id))) {
          this.students.unshift(student);
        }

        this.attendanceSheet[student.id] = {
          status,
          checkInTime: timeStr,
          justificationReason: reason || ''
        };

        const scanEntry: ScanResult = {
          student,
          timestamp: timeStr,
          calculatedStatus: status,
          justificationInfo: parentJustification
        };

        this.lastScannedResult = scanEntry;
        this.scannedHistory.unshift(scanEntry);
        this.hasScannedInSession = true; // Mostrar la tabla de asistencia al registrar el primer escaneo

        this.playAudioFeedback('success');
        this.showToast(
          `¡Asistencia registrada con éxito! ${student.firstName} ${student.lastName} (${status.toUpperCase()} - ${timeStr})`,
          'success'
        );

        this.cdr.detectChanges();

        // Pausa de 2 segundos para liberar el lock y permitir el siguiente carnet sin re-escaneos inmediatos
        setTimeout(() => {
          this.isQrProcessing = false;
        }, 2000);
      },
      error: (err) => {
        this.playAudioFeedback('error');
        this.showToast(`Error al guardar en base de datos: ${err?.error?.message || 'Error de servidor'}`, 'error');
        this.isQrProcessing = false;
        this.cdr.detectChanges();
      }
    });
  }

  openTardinessDecision(student: any, timeStr: string) {
    // Asegurar que el estudiante esté en la lista visible
    if (!this.students.some(s => Number(s.id) === Number(student.id))) {
      this.students.unshift(student);
    }

    this.scannedConfirmationStudent = student;
    this.scannedConfirmationStatus = 'tarde';
    this.scannedConfirmationTime = timeStr;
    this.scannedConfirmationReason = '';
    this.isSingleStudentConfirming = true;

    // Iniciar cronómetro de atención
    this.sessionStartMs = Date.now();
    this.sessionElapsedSeconds = 0;
    if (this.sessionTimerInterval) clearInterval(this.sessionTimerInterval);
    this.sessionTimerInterval = setInterval(() => {
      this.sessionElapsedSeconds = Math.floor((Date.now() - this.sessionStartMs!) / 1000);
      this.cdr.detectChanges();
    }, 1000);

    this.playAudioFeedback('warning');
    this.cdr.detectChanges();
  }

  confirmDirectTardiness() {
    this.scannedConfirmationStatus = 'tarde';
    this.scannedConfirmationReason = 'Tardanza en horario escolar';
    this.confirmAndSaveSingleStudentAttendance();
  }

  confirmWithWrittenJustification() {
    this.scannedConfirmationStatus = 'justificado';
    if (!this.scannedConfirmationReason || !this.scannedConfirmationReason.trim()) {
      this.showToast('Por favor ingrese el motivo o sustento de la justificación (ej: llamada previa del apoderado).', 'warning');
      return;
    }
    this.confirmAndSaveSingleStudentAttendance();
  }

  confirmAndSaveSingleStudentAttendance() {
    if (!this.scannedConfirmationStudent) return;

    if (this.isWeekend || this.isFutureDate) {
      this.showToast('No se puede registrar asistencia en fin de semana ni fecha futura.', 'error');
      this.cancelSingleStudentConfirmation();
      return;
    }

    const sessionDurationSeconds = this.sessionStartMs
      ? Math.floor((Date.now() - this.sessionStartMs) / 1000)
      : undefined;

    if (this.sessionTimerInterval) { clearInterval(this.sessionTimerInterval); this.sessionTimerInterval = null; }
    this.sessionStartMs = null;

    const student = this.scannedConfirmationStudent;
    const calculatedStatus = this.scannedConfirmationStatus;
    const checkInTimeToSend = this.scannedConfirmationTime || undefined;

    if (calculatedStatus === 'justificado' && this.scannedConfirmationReason) {
      this.justificationService.createJustification({
        studentId: student.id,
        absenceDate: this.attendanceDate,
        reason: this.scannedConfirmationReason,
        channel: 'presencial',
        status: 'aprobado'
      }).subscribe({
        next: () => this.loadJustifications()
      });
    }

    this.attendanceSheet[student.id] = {
      status: calculatedStatus,
      checkInTime: checkInTimeToSend || null,
      justificationReason: this.scannedConfirmationReason
    };

    const payload = {
      studentId: student.id,
      date: this.attendanceDate,
      shift: student.shift || this.selectedShift,
      checkInTime: checkInTimeToSend,
      status: calculatedStatus,
      justificationReason: this.scannedConfirmationReason,
      sessionDurationSeconds,
      isAdminOverride: this.isAdmin()
    };

    this.attendanceService.recordAttendance(payload).subscribe({
      next: () => {
        const timeLabel = this.scannedConfirmationTime || '--:--';
        const scanEntry: ScanResult = {
          student,
          timestamp: timeLabel,
          calculatedStatus,
          justificationInfo: null
        };

        this.lastScannedResult = scanEntry;
        this.scannedHistory.unshift(scanEntry);
        this.hasScannedInSession = true; // Desplegar la tabla

        this.showToast(
          `¡Asistencia registrada para ${student.firstName} ${student.lastName}! (${calculatedStatus.toUpperCase()} - ${timeLabel})`,
          calculatedStatus === 'tarde' ? 'warning' : 'success'
        );

        this.isSingleStudentConfirming = false;
        this.scannedConfirmationStudent = null;
        this.loadExistingAttendance();
        this.cdr.detectChanges();

        setTimeout(() => {
          this.isQrProcessing = false;
        }, 1500);
      },
      error: (err) => {
        this.showToast(`Error al guardar en base de datos: ${err?.error?.message || 'Error de servidor'}`, 'error');
        this.isQrProcessing = false;
        this.cdr.detectChanges();
      }
    });
  }

  cancelSingleStudentConfirmation() {
    if (this.sessionTimerInterval) { clearInterval(this.sessionTimerInterval); this.sessionTimerInterval = null; }
    this.sessionStartMs = null;
    this.sessionElapsedSeconds = 0;
    this.isSingleStudentConfirming = false;
    this.scannedConfirmationStudent = null;
    this.cdr.detectChanges();
    setTimeout(() => {
      this.isQrProcessing = false;
    }, 500);
  }

  openSingleStudentConfirmation(student: any, forcedStatus?: 'presente' | 'tarde' | 'ausente' | 'justificado') {
    if (this.isWeekend || this.isFutureDate) {
      this.showToast(this.dateErrorMessage || 'No se puede registrar asistencia en fin de semana ni fecha futura.', 'error');
      return;
    }

    const status = forcedStatus || 'presente';
    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    const checkInTime = (status === 'ausente') ? undefined : timeStr;

    // Asegurar presencia en la lista local
    if (!this.students.some(s => Number(s.id) === Number(student.id))) {
      this.students.unshift(student);
    }

    this.attendanceSheet[student.id] = {
      status,
      checkInTime: checkInTime || null,
      justificationReason: status === 'justificado' ? (this.attendanceSheet[student.id]?.justificationReason || 'Justificación aprobada') : ''
    };

    const payload = {
      studentId: student.id,
      date: this.attendanceDate,
      shift: student.shift || this.selectedShift,
      checkInTime,
      status,
      justificationReason: this.attendanceSheet[student.id]?.justificationReason
    };

    this.attendanceService.recordAttendance(payload).subscribe({
      next: () => {
        this.loadExistingAttendance();
        this.cdr.detectChanges();
      }
    });
  }

  // ==========================================
  // ACCIONES MANUALES Y APROBACIÓN DE JUSTIFICACIÓN
  // ==========================================

  approveParentJustificationDirectly(student: any, parentJustification: any) {
    if (!parentJustification) return;
    if (this.isWeekend || this.isFutureDate) {
      this.showToast(this.dateErrorMessage || 'No se puede aprobar justificaciones en fin de semana ni fecha futura.', 'error');
      return;
    }
    this.justificationService.updateStatus(parentJustification.id, 'aprobado').subscribe({
      next: () => {
        parentJustification.status = 'aprobado';
        this.openSingleStudentConfirmation(student, 'justificado');
        this.loadJustifications();
      }
    });
  }

  changeStudentStatus(student: any, newStatus: 'presente' | 'tarde' | 'ausente' | 'justificado') {
    if (this.isWeekend || this.isFutureDate) {
      this.showToast(this.dateErrorMessage || 'No se puede modificar asistencia en fin de semana ni fecha futura.', 'error');
      return;
    }
    if (newStatus === 'justificado') {
      const parentJust = this.justifications.find(
        (j) => j.student && j.student.id === student.id && j.absenceDate === this.attendanceDate
      );
      if (parentJust) {
        this.approveParentJustificationDirectly(student, parentJust);
      } else {
        this.openJustificationModal(student);
      }
    } else {
      this.openSingleStudentConfirmation(student, newStatus);
    }
  }

  openJustificationModal(student: any) {
    if (this.isWeekend || this.isFutureDate) {
      this.showToast(this.dateErrorMessage || 'No se puede justificar en fin de semana ni fecha futura.', 'error');
      return;
    }
    this.selectedStudentForModal = student;
    const existingJust = this.justifications.find(
      (j) => j.student && j.student.id === student.id && j.absenceDate === this.attendanceDate
    );
    this.manualReason = existingJust ? existingJust.reason : '';
    this.showManualJustificationModal = true;
  }

  closeJustificationModal() {
    this.showManualJustificationModal = false;
    this.selectedStudentForModal = null;
    this.manualReason = '';
  }

  saveManualJustification() {
    if (!this.selectedStudentForModal || !this.manualReason.trim()) return;
    if (this.isWeekend || this.isFutureDate) {
      this.showToast(this.dateErrorMessage || 'No se puede justificar en fin de semana ni fecha futura.', 'error');
      return;
    }

    const student = this.selectedStudentForModal;
    this.attendanceSheet[student.id].justificationReason = this.manualReason;

    // Crear la justificación en backend con estado APROBADO directamente
    this.justificationService.createJustification({
      studentId: student.id,
      absenceDate: this.attendanceDate,
      reason: this.manualReason,
      channel: 'presencial',
      status: 'aprobado'
    }).subscribe({
      next: () => {
        this.openSingleStudentConfirmation(student, 'justificado');
        this.closeJustificationModal();
        this.loadJustifications();
      }
    });
  }

  onSimulateManualScan() {
    if (!this.manualIdInput) return;
    this.onQrScanned(this.manualIdInput);
    this.manualIdInput = '';
  }

  openStudentQrModal(student: any) {
    this.selectedStudentForQr = student;
    this.showQrModal = true;
  }

  closeStudentQrModal() {
    this.showQrModal = false;
    this.selectedStudentForQr = null;
  }

  // Genera el payload JSON oficial en base al ID único del estudiante
  getStudentQrPayload(student: any): string {
    return JSON.stringify({ studentId: student.id, dni: student.dni, name: `${student.firstName} ${student.lastName}` });
  }

  // ==========================================
  // INDICADORES KPI Y PORCENTAJES Y JUSTIFICACIONES
  // ==========================================

  get filteredStudents(): any[] {
    if (!this.searchTerm.trim()) return this.students;
    const term = this.searchTerm.toLowerCase().trim();
    return this.students.filter(
      (s) =>
        s.firstName.toLowerCase().includes(term) ||
        s.lastName.toLowerCase().includes(term) ||
        String(s.id).includes(term) ||
        String(s.dni).includes(term)
    );
  }

  downloadStudentQr(student: any) {
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=%7B%22studentId%22%3A${student.id}%2C%22dni%22%3A%22${student.dni}%22%7D`;
    const a = document.createElement('a');
    a.href = qrUrl;
    a.download = `Carnet_QR_${student.firstName.replace(/\s+/g, '_')}_ID_${student.id}.png`;
    a.target = '_blank';
    a.click();
  }

  printAllCarnets() {
    window.print();
  }

  get totalStudentsCount(): number {
    return this.students.length;
  }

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

  get totalJustificationsCount(): number {
    return this.justifications.length;
  }

  get reviewedJustificationsCount(): number {
    return this.justifications.filter((j) => j.status === 'aprobado' || j.status === 'rechazado').length;
  }

  get pendingJustificationsCount(): number {
    return this.justifications.filter((j) => j.status === 'pendiente').length;
  }

  // ==========================================
  // RETROALIMENTACIÓN AUDITIVA Y TOASTS
  // ==========================================

  playAudioFeedback(type: 'success' | 'warning' | 'error') {
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.connect(gain);
      gain.connect(ctx.destination);

      if (type === 'success') {
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        gain.gain.setValueAtTime(0.1, ctx.currentTime);
        osc.start();
        osc.stop(ctx.currentTime + 0.15);
      } else if (type === 'warning') {
        osc.frequency.setValueAtTime(440, ctx.currentTime);
        gain.gain.setValueAtTime(0.15, ctx.currentTime);
        osc.start();
        osc.stop(ctx.currentTime + 0.25);
      } else {
        osc.frequency.setValueAtTime(220, ctx.currentTime);
        gain.gain.setValueAtTime(0.2, ctx.currentTime);
        osc.start();
        osc.stop(ctx.currentTime + 0.3);
      }
    } catch (_) {}
  }

  showToast(message: string, type: 'success' | 'warning' | 'info' | 'error', undoStudentId?: number) {
    if (this.toastTimeout) clearTimeout(this.toastTimeout);
    this.activeToast = { message, type, undoStudentId };
    this.toastTimeout = setTimeout(() => {
      this.activeToast = null;
      this.cdr.detectChanges();
    }, 6000);
  }

  closeToast() {
    this.activeToast = null;
  }

  undoToastRegistration(studentId: number) {
    const student = this.students.find((s) => s.id === studentId);
    if (student) {
      this.openSingleStudentConfirmation(student, 'ausente');
      this.showToast(`Se ha deshecho el registro de ${student.firstName}. Vuelve a estar en Ausente.`, 'info');
    }
  }
}





