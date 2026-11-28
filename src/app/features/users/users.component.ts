import { Component, OnInit, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { UserService } from '../../core/services/user.service';
import { finalize } from 'rxjs';

@Component({
  selector: 'app-users',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './users.component.html',
  styleUrls: ['./users.component.scss']
})
export class UsersComponent implements OnInit {
  private userService = inject(UserService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);

  users: any[] = [];
  loading = false;
  message = '';
  error = '';
  showForm = false;

  showViewModal = false;
  showEditModal = false;

  selectedUser: any = null;

  newUser = {
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    rolId: 2
  };

  editUser = {
    id: 0,
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    rolId: 2,
    isActive: true
  };

  ngOnInit() {
    this.loadUsers();
  }

  openForm() {
    this.showForm = true;
    this.error = '';
  }

  closeForm() {
    this.showForm = false;
    this.error = '';
  }

  loadUsers() {
    this.loading = true;
    this.userService.getAllUsers()
      .pipe(finalize(() => {
        this.loading = false;
        this.cdr.detectChanges();
      }))
      .subscribe({
        next: (data) => {
          this.users = data || [];
          this.cdr.detectChanges();
        },
        error: () => {
          this.error = 'Error al cargar los usuarios del sistema';
          this.cdr.detectChanges();
        }
      });
  }

  openViewModal(user: any) {
    this.selectedUser = user;
    this.showViewModal = true;
  }

  closeViewModal() {
    this.showViewModal = false;
    this.selectedUser = null;
  }

  openEditModal(user: any) {
    this.editUser = {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      password: '',
      rolId: user.rol?.id || user.rol_id || 2,
      isActive: user.isActive !== undefined ? user.isActive : true
    };
    this.showEditModal = true;
    this.error = '';
  }

  closeEditModal() {
    this.showEditModal = false;
    this.error = '';
  }

  createUser() {
    if (!this.newUser.firstName || !this.newUser.email || !this.newUser.password) {
      this.error = 'Complete todos los campos requeridos para crear el usuario';
      this.cdr.detectChanges();
      return;
    }

    const targetRolId = Number(this.newUser.rolId);

    this.userService.createUser(this.newUser).subscribe({
      next: (createdUser: any) => {
        this.message = 'Usuario registrado exitosamente';
        const createdParentId = createdUser?.id;
        this.newUser = { firstName: '', lastName: '', email: '', password: '', rolId: 2 };
        this.showForm = false;
        this.loadUsers();
        this.cdr.detectChanges();

        if (targetRolId === 3 && createdParentId) {
          // Si el usuario creado es un Padre/Apoderado, redirigir automáticamente al formulario de registro de hijo
          this.router.navigate(['/academic'], { queryParams: { registerStudentForParentId: createdParentId } });
        } else {
          setTimeout(() => {
            this.message = '';
            this.cdr.detectChanges();
          }, 3000);
        }
      },
      error: (err) => {
        this.error = err.error?.message || 'Error al registrar el usuario';
        this.cdr.detectChanges();
        setTimeout(() => {
          this.error = '';
          this.cdr.detectChanges();
        }, 3000);
      }
    });
  }

  registerStudentForParent(user: any) {
    if (user?.id) {
      this.router.navigate(['/academic'], { queryParams: { registerStudentForParentId: user.id } });
    }
  }

  saveEditUser() {
    if (!this.editUser.firstName || !this.editUser.email) {
      this.error = 'El nombre y correo son requeridos';
      this.cdr.detectChanges();
      return;
    }

    const payload: any = {
      firstName: this.editUser.firstName,
      lastName: this.editUser.lastName,
      email: this.editUser.email,
      rolId: Number(this.editUser.rolId),
      isActive: this.editUser.isActive
    };

    if (this.editUser.password && this.editUser.password.trim() !== '') {
      payload.password = this.editUser.password;
    }

    this.userService.updateUser(this.editUser.id, payload).subscribe({
      next: () => {
        this.message = 'Usuario actualizado exitosamente';
        this.showEditModal = false;
        this.loadUsers();
        this.cdr.detectChanges();
        setTimeout(() => {
          this.message = '';
          this.cdr.detectChanges();
        }, 3000);
      },
      error: (err) => {
        this.error = err.error?.message || 'Error al actualizar usuario';
        this.cdr.detectChanges();
        setTimeout(() => {
          this.error = '';
          this.cdr.detectChanges();
        }, 3000);
      }
    });
  }

  deleteUser(id: number) {
    if (confirm('¿Está seguro de eliminar este usuario del sistema?')) {
      this.userService.deleteUser(id).subscribe({
        next: () => {
          this.message = 'Usuario eliminado correctamente';
          this.loadUsers();
          this.cdr.detectChanges();
          setTimeout(() => {
            this.message = '';
            this.cdr.detectChanges();
          }, 3000);
        },
        error: (err) => {
          this.error = err.error?.message || 'Error al eliminar usuario';
          this.cdr.detectChanges();
        }
      });
    }
  }
}

