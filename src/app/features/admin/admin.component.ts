import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { StudentService } from '../../core/services/student.service';
import { ChatbotService } from '../../core/services/chatbot.service';

@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './admin.component.html',
  styleUrl: './admin.component.scss',
})
export class AdminComponent implements OnInit {
  private readonly studentService = inject(StudentService);
  private readonly chatbotService = inject(ChatbotService);

  students: any[] = [];
  loadingStudents = false;
  loadingLogs = false;
  logs: any[] = [];

  // Formulario de nuevo estudiante
  newStudent = {
    firstName: '',
    lastName: '',
    dni: '',
    guardianName: '',
    guardianPhone: '',
    courseId: 1, // Por defecto Primero A
  };

  successMessage = '';
  errorMessage = '';

  ngOnInit() {
    this.loadStudents();
    this.loadChatbotLogs();
  }

  loadStudents() {
    this.loadingStudents = true;
    this.studentService.getAllStudents().subscribe({
      next: (data) => (this.students = data),
      error: (err) => console.error('Error al cargar alumnos:', err),
    });
  }

  loadChatbotLogs() {
    this.chatbotService.getInteractionsHistory().subscribe({
      next: (data) => (this.logs = data),
      error: (err) => console.error('Error al cargar logs del chatbot:', err),
    });
  }

  onCreateStudent() {
    this.successMessage = '';
    this.errorMessage = '';

    this.studentService.createStudent(this.newStudent).subscribe({
      next: () => {
        this.successMessage = 'Estudiante registrado correctamente';
        this.newStudent = {
          firstName: '',
          lastName: '',
          dni: '',
          guardianName: '',
          guardianPhone: '',
          courseId: 1,
        };
        this.loadStudents();
      },
      error: (err) => {
        this.errorMessage = err?.error?.message || 'Error al registrar al estudiante';
      },
    });
  }

  onDeleteStudent(id: number) {
    if (confirm('¿Está seguro de eliminar a este estudiante?')) {
      this.studentService.deleteStudent(id).subscribe({
        next: () => {
          this.loadStudents();
        },
        error: (err) => {
          alert(err?.error?.message || 'Error al eliminar estudiante');
        },
      });
    }
  }
}

