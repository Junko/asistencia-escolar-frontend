import { Component, OnInit, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { StudentService } from '../../core/services/student.service';
import { CourseService } from '../../core/services/course.service';
import { UserService } from '../../core/services/user.service';
import { AuthService } from '../../core/services/auth.service';
import { ScheduleConfigService, ScheduleConfigDto } from '../../core/services/schedule-config.service';
import { finalize } from 'rxjs';

@Component({
  selector: 'app-academic',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './academic.component.html',
  styleUrls: ['./academic.component.scss']
})
export class AcademicComponent implements OnInit {
  private studentService = inject(StudentService);
  private courseService = inject(CourseService);
  private userService = inject(UserService);
  private scheduleConfigService = inject(ScheduleConfigService);
  public authService = inject(AuthService);
  private route = inject(ActivatedRoute);
  private cdr = inject(ChangeDetectorRef);

  students: any[] = [];
  courses: any[] = [];
  parentUsers: any[] = [];
  teacherUsers: any[] = [];
  loading = false;
  successMessage = '';
  errorMessage = '';

  // Filtros de Aulas y Turnos para la Nómina de Estudiantes
  selectedCourseFilter: number | 'ALL' = 'ALL';
  selectedShiftFilter: string = 'ALL';

  get filteredStudents(): any[] {
    return this.students.filter(s => {
      const courseId = s.course?.id ? Number(s.course.id) : null;
      const matchesCourse = this.selectedCourseFilter === 'ALL' || courseId === Number(this.selectedCourseFilter);
      const studentShift = (s.shift || 'mañana').toLowerCase();
      const matchesShift = this.selectedShiftFilter === 'ALL' || studentShift === this.selectedShiftFilter.toLowerCase();
      return matchesCourse && matchesShift;
    });
  }

  // Configuración de Horarios por Turno
  isEditingSchedules = false;
  isLoadingSchedules = false;
  isSavingSchedules = false;
  scheduleConfigs: { [shift: string]: { entryTime: string; toleranceTime: string; cutoffTime: string; period?: string } } = {
    mañana: { entryTime: '', toleranceTime: '', cutoffTime: '', period: 'AM' },
    tarde: { entryTime: '', toleranceTime: '', cutoffTime: '', period: 'PM' }
  };

  activeTab: 'students' | 'courses' | 'schedules' = 'students';
  showStudentForm = false;
  showCourseForm = false;

  newCourse = {
    name: '',
    level: 'Secundaria',
    teacherUserId: null as number | null
  };

  newStudent: {
    firstName: string;
    lastName: string;
    dni: string;
    guardianName: string;
    guardianPhone: string;
    courseId: number;
    shift: string;
    parentUserId?: number | null;
  } = {
    firstName: '',
    lastName: '',
    dni: '',
    guardianName: '',
    guardianPhone: '',
    courseId: 1,
    shift: 'mañana',
    parentUserId: null
  };

  // Estado de modales CRUD para Cursos y Estudiantes
  showViewCourseModal = false;
  showEditCourseModal = false;
  selectedCourse: any = null;
  editCourse = { id: 0, name: '', level: 'Secundaria', teacherUserId: null as number | null };

  showViewStudentModal = false;
  showEditStudentModal = false;
  showQrBadgeModal = false;
  selectedStudent: any = null;
  selectedStudentQr: any = null;
  editStudent = {
    id: 0,
    firstName: '',
    lastName: '',
    dni: '',
    guardianName: '',
    guardianPhone: '',
    courseId: 1,
    shift: 'mañana',
    parentUserId: null as number | null
  };

  openQrBadgeModal(student: any) {
    this.selectedStudentQr = student;
    this.showQrBadgeModal = true;
  }

  closeQrBadgeModal() {
    this.showQrBadgeModal = false;
    this.selectedStudentQr = null;
  }

  printStudentQrBadge() {
    window.print();
  }

  downloadStudentQrPng(student: any) {
    if (!student) return;
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=%7B%22studentId%22%3A${student.id}%2C%22dni%22%3A%22${student.dni}%22%7D`;
    const a = document.createElement('a');
    a.href = qrUrl;
    a.download = `Carnet_QR_${student.firstName.replace(/\s+/g, '_')}.png`;
    a.target = '_blank';
    a.click();
  }

  ngOnInit() {
    this.loadCourses();
    this.loadStudents();
    this.loadParentUsers();
    this.loadTeacherUsers();
    this.loadSchedules();

    this.route.queryParams.subscribe(params => {
      if (params['registerStudentForParentId']) {
        const parentId = Number(params['registerStudentForParentId']);
        this.activeTab = 'students';
        this.openStudentFormWithParent(parentId);
      }
    });
  }

  openStudentFormWithParent(parentId: number) {
    this.showStudentForm = true;
    this.errorMessage = '';
    this.userService.getAllUsers().subscribe({
      next: (data) => {
        this.parentUsers = data.filter((u: any) => u.rol?.name === 'padre' || u.rol?.id === 3 || u.rol_id === 3);
        const selectedParent = this.parentUsers.find(p => p.id === parentId);
        if (selectedParent) {
          this.newStudent.parentUserId = selectedParent.id;
          this.newStudent.guardianName = `${selectedParent.firstName} ${selectedParent.lastName}`;
        }
        this.cdr.detectChanges();
      },
      error: () => this.cdr.detectChanges()
    });
  }

  loadSchedules() {
    this.isLoadingSchedules = true;
    this.scheduleConfigService.getAllSchedules().subscribe({
      next: (list) => {
        console.log('[FRONTEND HTTP SUCCESS] Datos reales recibidos de MySQL desde el backend:', list);
        this.isLoadingSchedules = false;
        if (list && list.length > 0) {
          list.forEach((item) => {
            const raw = (item.shift || '').toLowerCase();
            const key = raw.includes('tar') ? 'tarde' : 'mañana';
            this.scheduleConfigs[key] = {
              entryTime: item.entryTime || '',
              toleranceTime: item.toleranceTime || '',
              cutoffTime: item.cutoffTime || '',
              period: item.period || (key === 'mañana' ? 'AM' : 'PM')
            };
          });
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isLoadingSchedules = false;
        console.warn('No se pudieron cargar los horarios institucionales:', err);
      }
    });
  }

  enableScheduleEditing() {
    this.isEditingSchedules = true;
  }

  cancelScheduleEditing() {
    this.isEditingSchedules = false;
    this.loadSchedules();
  }

  saveSchedules() {
    this.isSavingSchedules = true;
    this.errorMessage = '';
    this.successMessage = '';

    const mananaPayload = {
      shift: 'mañana',
      entryTime: this.scheduleConfigs['mañana'].entryTime || '08:00',
      toleranceTime: this.scheduleConfigs['mañana'].toleranceTime || '08:30',
      cutoffTime: this.scheduleConfigs['mañana'].cutoffTime || '09:00',
      period: this.scheduleConfigs['mañana'].period || 'AM'
    };

    const tardePayload = {
      shift: 'tarde',
      entryTime: this.scheduleConfigs['tarde'].entryTime || '13:30',
      toleranceTime: this.scheduleConfigs['tarde'].toleranceTime || '14:00',
      cutoffTime: this.scheduleConfigs['tarde'].cutoffTime || '14:30',
      period: this.scheduleConfigs['tarde'].period || 'PM'
    };

    if (mananaPayload.entryTime >= mananaPayload.toleranceTime || mananaPayload.toleranceTime > mananaPayload.cutoffTime) {
      this.isSavingSchedules = false;
      this.errorMessage = 'Horario de la mañana inválido: la hora puntual debe ser menor que la tardanza, y la tardanza menor o igual al cierre final de falta.';
      return;
    }

    if (tardePayload.entryTime >= tardePayload.toleranceTime || tardePayload.toleranceTime > tardePayload.cutoffTime) {
      this.isSavingSchedules = false;
      this.errorMessage = 'Horario de la tarde inválido: la hora puntual debe ser menor que la tardanza, y la tardanza menor o igual al cierre final de falta.';
      return;
    }

    this.scheduleConfigService.updateSchedule(mananaPayload).subscribe({
      next: () => {
        this.scheduleConfigService.updateSchedule(tardePayload).subscribe({
          next: () => {
            this.isSavingSchedules = false;
            this.isEditingSchedules = false;
            this.successMessage = '¡Horarios institucionales guardados correctamente en MySQL!';
            this.loadSchedules();
            setTimeout(() => this.successMessage = '', 4000);
          },
          error: (err: any) => {
            this.isSavingSchedules = false;
            this.errorMessage = err.error?.message || 'Error al guardar horario de la tarde en la BD';
          }
        });
      },
      error: (err: any) => {
        this.isSavingSchedules = false;
        this.errorMessage = err.error?.message || 'Error al guardar horario de la mañana en la BD';
      }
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

  // MODALES CURSOS
  openViewCourse(course: any) {
    this.selectedCourse = course;
    this.showViewCourseModal = true;
  }
  closeViewCourse() {
    this.showViewCourseModal = false;
    this.selectedCourse = null;
  }

  openEditCourse(course: any) {
    this.editCourse = {
      id: course.id,
      name: course.name,
      level: course.level,
      teacherUserId: course.teacherUser?.id || null
    };
    this.showEditCourseModal = true;
  }
  closeEditCourse() {
    this.showEditCourseModal = false;
  }

  private parseId(val: any): number | null {
    if (val === null || val === undefined || val === '' || val === 'null' || val === 'undefined') return null;
    const num = Number(val);
    return isNaN(num) ? null : num;
  }

  saveEditCourse() {
    if (!this.editCourse.name) return;
    const teacherId = this.parseId(this.editCourse.teacherUserId);
    const payload = {
      name: this.editCourse.name,
      level: this.editCourse.level,
      teacherUserId: teacherId
    };
    this.courseService.updateCourse(this.editCourse.id, payload).subscribe({
      next: () => {
        this.successMessage = 'Aula / Curso actualizado exitosamente';
        this.showEditCourseModal = false;
        this.loadCourses();
        this.cdr.detectChanges();
        setTimeout(() => {
          this.successMessage = '';
          this.cdr.detectChanges();
        }, 3000);
      },
      error: (err) => {
        this.errorMessage = err.error?.message || 'Error al actualizar el aula';
        this.cdr.detectChanges();
        setTimeout(() => {
          this.errorMessage = '';
          this.cdr.detectChanges();
        }, 3000);
      }
    });
  }

  // MODALES ESTUDIANTES
  openViewStudent(student: any) {
    this.selectedStudent = student;
    this.showViewStudentModal = true;
  }
  closeViewStudent() {
    this.showViewStudentModal = false;
    this.selectedStudent = null;
  }

  openEditStudent(student: any) {
    this.editStudent = {
      id: student.id,
      firstName: student.firstName,
      lastName: student.lastName,
      dni: student.dni,
      guardianName: student.guardianName,
      guardianPhone: student.guardianPhone,
      courseId: student.course?.id || (this.courses.length > 0 ? this.courses[0].id : 1),
      shift: student.shift || 'mañana',
      parentUserId: student.parentUser?.id || null
    };
    this.showEditStudentModal = true;
  }
  closeEditStudent() {
    this.showEditStudentModal = false;
  }

  saveEditStudent() {
    if (!this.editStudent.firstName || !this.editStudent.lastName || !this.editStudent.dni) return;
    const parentId = this.parseId(this.editStudent.parentUserId);
    const courseId = this.parseId(this.editStudent.courseId) || 1;
    const payload: any = {
      ...this.editStudent,
      courseId,
      parentUserId: parentId
    };

    this.studentService.updateStudent(this.editStudent.id, payload).subscribe({
      next: () => {
        this.successMessage = 'Estudiante actualizado con éxito';
        this.showEditStudentModal = false;
        this.loadStudents();
        this.cdr.detectChanges();
        setTimeout(() => {
          this.successMessage = '';
          this.cdr.detectChanges();
        }, 3000);
      },
      error: (err) => {
        this.errorMessage = err.error?.message || 'Error al actualizar el estudiante';
        this.cdr.detectChanges();
        setTimeout(() => {
          this.errorMessage = '';
          this.cdr.detectChanges();
        }, 3000);
      }
    });
  }

  getStudentsByCourse(courseId: number): any[] {
    return this.students.filter(s => s.course?.id === courseId);
  }

  openStudentForm() {
    this.showStudentForm = true;
    this.errorMessage = '';
    
    // Si el usuario actual es Padre, auto-seleccionarlo por defecto en el combobox
    const currentUser = this.authService.currentUser();
    if (currentUser && (currentUser.rol === 'padre' || currentUser.rol?.name === 'padre')) {
      const matchingParent = this.parentUsers.find(p => p.email === currentUser.email || p.id === currentUser.id);
      if (matchingParent) {
        this.newStudent.parentUserId = matchingParent.id;
        this.onParentSelect(matchingParent.id);
      }
    }
  }

  closeStudentForm() {
    this.showStudentForm = false;
    this.errorMessage = '';
  }

  openCourseForm() {
    this.showCourseForm = true;
    this.errorMessage = '';
  }

  closeCourseForm() {
    this.showCourseForm = false;
    this.errorMessage = '';
  }

  loadCourses() {
    this.courseService.getAllCourses().subscribe({
      next: (data) => {
        this.courses = data || [];
        if (data.length > 0 && !this.newStudent.courseId) {
          this.newStudent.courseId = data[0].id;
        }
        this.cdr.detectChanges();
      },
      error: () => this.cdr.detectChanges()
    });
  }

  loadParentUsers() {
    this.userService.getAllUsers().subscribe({
      next: (data) => {
        this.parentUsers = data.filter((u: any) => u.rol?.name === 'padre' || u.rol?.id === 3 || u.rol_id === 3);
        this.cdr.detectChanges();
      },
      error: () => {
        console.warn('No se pudieron cargar los usuarios apoderados');
        this.cdr.detectChanges();
      }
    });
  }

  loadTeacherUsers() {
    this.userService.getAllUsers().subscribe({
      next: (data) => {
        this.teacherUsers = data.filter((u: any) => u.rol?.name === 'docente' || u.rol?.id === 2 || u.rol_id === 2);
        this.cdr.detectChanges();
      },
      error: () => {
        console.warn('No se pudieron cargar los usuarios docentes');
        this.cdr.detectChanges();
      }
    });
  }

  onParentSelect(parentUserId: any) {
    const parentId = this.parseId(parentUserId);
    if (!parentId) return;
    const selectedParent = this.parentUsers.find(p => p.id === parentId);
    if (selectedParent) {
      this.newStudent.guardianName = `${selectedParent.firstName} ${selectedParent.lastName}`;
    }
  }

  createCourse() {
    if (!this.newCourse.name) {
      this.errorMessage = 'Ingrese el nombre del aula (ej. 3ro de Secundaria)';
      return;
    }

    const teacherId = this.parseId(this.newCourse.teacherUserId);
    const payload = {
      name: this.newCourse.name.trim(),
      level: this.newCourse.level,
      teacherUserId: teacherId
    };

    this.courseService.createCourse(payload).subscribe({
      next: () => {
        this.successMessage = 'Aula / Curso creado exitosamente con Profesor asignado';
        this.newCourse = { name: '', level: 'Secundaria', teacherUserId: null };
        this.showCourseForm = false;
        this.loadCourses();
        this.cdr.detectChanges();
        setTimeout(() => {
          this.successMessage = '';
          this.cdr.detectChanges();
        }, 3000);
      },
      error: (err) => {
        this.errorMessage = err.error?.message || 'Error al crear el aula';
        this.cdr.detectChanges();
        setTimeout(() => {
          this.errorMessage = '';
          this.cdr.detectChanges();
        }, 3000);
      }
    });
  }

  deleteCourse(id: number) {
    if (confirm('¿Está seguro de eliminar esta aula?')) {
      this.courseService.deleteCourse(id).subscribe({
        next: () => {
          this.successMessage = 'Aula eliminada';
          this.loadCourses();
          this.cdr.detectChanges();
          setTimeout(() => {
            this.successMessage = '';
            this.cdr.detectChanges();
          }, 3000);
        },
        error: (err) => {
          this.errorMessage = err.error?.message || 'Error al eliminar el aula';
          this.cdr.detectChanges();
        }
      });
    }
  }

  loadStudents() {
    this.loading = true;
    this.studentService.getAllStudents()
      .pipe(finalize(() => {
        this.loading = false;
        this.cdr.detectChanges();
      }))
      .subscribe({
        next: (data) => {
          this.students = data;
          this.cdr.detectChanges();
        },
        error: () => {
          this.errorMessage = 'Error al obtener la lista de estudiantes';
          this.cdr.detectChanges();
        }
      });
  }

  createStudent() {
    if (!this.newStudent.firstName || !this.newStudent.lastName || !this.newStudent.dni) {
      this.errorMessage = 'Complete los campos obligatorios del estudiante';
      return;
    }

    const parentId = this.parseId(this.newStudent.parentUserId);
    const courseId = this.parseId(this.newStudent.courseId) || (this.courses.length > 0 ? this.courses[0].id : 1);

    const payload: any = {
      ...this.newStudent,
      courseId,
      parentUserId: parentId || undefined
    };

    this.studentService.createStudent(payload).subscribe({
      next: () => {
        this.successMessage = 'Estudiante matriculado con éxito y vinculado al usuario apoderado';
        this.newStudent = {
          firstName: '',
          lastName: '',
          dni: '',
          guardianName: '',
          guardianPhone: '',
          courseId: this.courses.length > 0 ? this.courses[0].id : 1,
          shift: 'mañana',
          parentUserId: null
        };
        this.showStudentForm = false;
        this.loadStudents();
        this.cdr.detectChanges();
        setTimeout(() => {
          this.successMessage = '';
          this.cdr.detectChanges();
        }, 3000);
      },
      error: (err) => {
        this.errorMessage = err.error?.message || 'Error al registrar el estudiante';
        this.cdr.detectChanges();
        setTimeout(() => {
          this.errorMessage = '';
          this.cdr.detectChanges();
        }, 3000);
      }
    });
  }

  deleteStudent(id: number) {
    if (confirm('¿Está seguro de retirar este estudiante de la nómina?')) {
      this.studentService.deleteStudent(id).subscribe({
        next: () => {
          this.successMessage = 'Estudiante retirado de la nómina';
          this.loadStudents();
          this.cdr.detectChanges();
          setTimeout(() => {
            this.successMessage = '';
            this.cdr.detectChanges();
          }, 3000);
        },
        error: (err) => {
          this.errorMessage = err.error?.message || 'Error al retirar el estudiante';
          this.cdr.detectChanges();
        }
      });
    }
  }
}
