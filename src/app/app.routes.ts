import { Routes } from '@angular/router';
import { LoginComponent } from './features/auth/login/login.component';
import { AdminComponent } from './features/admin/admin.component';
import { AttendanceComponent } from './features/attendance/attendance.component';
import { ChatbotComponent } from './features/chatbot/chatbot.component';
import { VerificationComponent } from './features/verification/verification.component';
import { JustificationsComponent } from './features/justifications/justifications.component';
import { ReportsComponent } from './features/reports/reports.component';
import { UsersComponent } from './features/users/users.component';
import { AcademicComponent } from './features/academic/academic.component';
import { QrAttendanceComponent } from './features/qr-attendance/qr-attendance.component';
import { authGuard } from './core/guards/auth.guard';
import { LayoutComponent } from './components/layout/layout.component';

export const routes: Routes = [
  { path: 'login', component: LoginComponent },
  {
    path: '',
    component: LayoutComponent,
    canActivate: [authGuard],
    children: [
      { path: '', redirectTo: 'attendance', pathMatch: 'full' },
      { path: 'users', component: UsersComponent },
      { path: 'academic', component: AcademicComponent },
      { path: 'attendance', component: AttendanceComponent },
      { path: 'registro-qr', component: QrAttendanceComponent },
      { path: 'verification', component: VerificationComponent },
      { path: 'justifications', component: JustificationsComponent },
      { path: 'reports', component: ReportsComponent },
      { path: 'admin', component: AdminComponent },
      { path: 'chatbot', component: ChatbotComponent },
    ],
  },
  { path: '**', redirectTo: 'login' },
];
