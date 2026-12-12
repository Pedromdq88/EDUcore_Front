import { Routes } from '@angular/router';
import { Dashboard } from './pages/dashboard/dashboard';
import { StudentList } from './pages/student/student-list/student-list';
import { StudentForm } from './pages/student/student-form/student-form';
import { StudentDetail } from './pages/student/student-detail/student-detail';
import { TeacherList } from './pages/teacher/teacher-list/teacher-list';
import { TeacherForm } from './pages/teacher/teacher-form/teacher-form';
import { TeacherDetail } from './pages/teacher/teacher-detail/teacher-detail';
import { TutorList } from './pages/tutor/tutor-list/tutor-list';
import { TutorForm } from './pages/tutor/tutor-form/tutor-form';
import { TutorDetail } from './pages/tutor/tutor-detail/tutor-detail';
import { TenantDetail } from './pages/tenant/tenant-detail/tenant-detail';
import { TenantForm } from './pages/tenant/tenant-form/tenant-form';
import { YearPromotion } from './pages/year-promotion/year-promotion';

import { FeeDetail } from './pages/fee/fee-detail/fee-detail';
import { ShiftList } from './pages/shift/shift-list/shift-list';
import { authGuard } from './guards/auth-guard';
import { CAPABILITY_ROLES } from './guards/roles';
import { Login } from './pages/login/login';
import { PasswordRecovery } from './pages/password-recovery/password-recovery';
import { Subjects } from './pages/subjects/subjects';
import { Announcements } from './pages/announcements/announcements';
import { Spreadsheet } from './pages/spreadsheet/spreadsheet';
import { StudentRecords } from './pages/student-records/student-records';
import { TutorHome } from './pages/tutor-home/tutor-home';
import { TutorStudentDetail } from './pages/tutor-home/tutor-student-detail';
import { TutorStudentMedical } from './pages/tutor-home/tutor-student-medical';
import { ForcedPassword } from './pages/forced-password/forced-password';
import { MyStaff } from './pages/my-staff/my-staff';
export const routes: Routes = [
  {
    path: 'my-students/:id/account',
    loadComponent: () => import('./campus/student-account').then(module => module.StudentAccount),
    canActivate: [authGuard],
    data: { roles: ['TUTOR'], classroomForum: true }
  },
  {
    path: 'student-account',
    loadComponent: () => import('./campus/student-account').then(module => module.StudentAccount),
    canActivate: [authGuard],
    data: { roles: ['STUDENT'], classroomForum: true }
  },
  {
    path: 'login',
    component: Login
  },
  {
    path: 'forgot-password',
    component: PasswordRecovery
  },
  {
    path: 'change-password',
    component: ForcedPassword,
    canActivate: [authGuard]
  },
  {
    path: '',
    redirectTo: 'dashboard',
    pathMatch: 'full'
  },
  {
    path: 'dashboard',
    component: Dashboard,
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['dashboard']
    }
  },
  {
    path: 'students',
    component: StudentList,
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['students']
    }
  },
  {
    path: 'students/new',
    component: StudentForm,
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['students-edit']
    }
  },
  {
    path: 'students/:id/edit',
    component: StudentForm,
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['students-edit']
    }
  },
  {
    path: 'students/:id',
    component: StudentDetail,
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['students']
    }
  },
  {
    path: 'teachers',
    component: TeacherList,
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['staff']
    }
  },
  {
    path: 'teachers/new',
    component: TeacherForm,
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['staff-edit']
    }
  },
  {
    path: 'teachers/:id/edit',
    component: TeacherForm,
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['staff-edit']
    }
  },
  {
    path: 'teachers/:id',
    component: TeacherDetail,
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['staff']
    }
  },
  {
    path: 'tutors',
    component: TutorList,
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['tutors']
    }
  },
  {
    path: 'tutors/new',
    component: TutorForm,
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['tutors-edit']
    }
  },
  {
    path: 'tutors/:id/edit',
    component: TutorForm,
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['tutors-edit']
    }
  },
  {
    path: 'tutors/:id',
    component: TutorDetail,
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['tutors']
    }
  },
  {
    path: 'school-profile',
    component: TenantDetail,
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['school']
    }
  },
  {
    path: 'school-profile/edit',
    component: TenantForm,
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['school-edit']
    }
  },
  {
    path: 'school-profile/promotion',
    component: YearPromotion,
    canActivate: [authGuard],
    data: {
      roles: ['DIRECTOR', 'ADMINISTRATIVE']
    }
  },
  {
    path: 'fees',
    loadComponent: () => import('./pages/fee/fee-list/fee-list').then(module => module.FeeList),
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['fees']
    }
  },
  {
    path: 'fees/:id',
    component: FeeDetail,
    canActivate: [authGuard],
    data: {
      roles: ['DIRECTOR', 'ADMINISTRATIVE']
    }
  },
  {
    path: 'shifts',
    component: ShiftList,
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['rooms']
    }
  },
  {
    path: 'my-profile',
    component: MyStaff,
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['my-profile']
    }
  },
  {
    path: 'my-students',
    data: {
      roles: CAPABILITY_ROLES['my-students']
    },
    component: TutorHome,
    canActivate: [authGuard]
  },
  {
    path: 'my-students/:id/medical',
    data: {
      roles: CAPABILITY_ROLES['my-students']
    },
    component: TutorStudentMedical,
    canActivate: [authGuard]
  },
  {
    path: 'my-students/:id',
    data: {
      roles: CAPABILITY_ROLES['my-students']
    },
    component: TutorStudentDetail,
    canActivate: [authGuard]
  },
  {
    path: 'publication-history',
    loadComponent: () => import('./campus/publication-history').then(module => module.PublicationHistory),
    canActivate: [authGuard],
    data: { roles: ['DIRECTOR'], classroomForum: true }
  },
  {
    path: 'classroom-spaces',
    loadComponent: () => import('./campus/classroom-forum').then(module => module.ClassroomForum),
    canActivate: [authGuard],
    data: { roles: CAPABILITY_ROLES['classroom-spaces'], classroomForum: true }
  },
  {
    path: 'subjects',
    data: {
      roles: CAPABILITY_ROLES['subjects']
    },
    component: Subjects,
    canActivate: [authGuard]
  },
  {
    path: 'announcements',
    data: {
      roles: CAPABILITY_ROLES['announcements']
    },
    component: Announcements,
    canActivate: [authGuard]
  },
  {
    path: 'spreadsheet',
    data: {
      roles: CAPABILITY_ROLES['spreadsheet']
    },
    component: Spreadsheet,
    canActivate: [authGuard]
  },
  {
    path: 'gradebook',
    data: { roles: CAPABILITY_ROLES.gradebook, classroomForum: true },
    loadComponent: () => import('./pages/gradebook/gradebook').then(module => module.Gradebook),
    canActivate: [authGuard]
  },
  {
    path: 'attendance',
    data: { roles: CAPABILITY_ROLES.attendance, classroomForum: true },
    loadComponent: () => import('./pages/attendance/attendance').then(module => module.Attendance),
    canActivate: [authGuard]
  },
  {
    path: 'calendar',
    data: {
      roles: CAPABILITY_ROLES['calendar']
    },
    loadComponent: () => import('./pages/calendar/calendar').then(module => module.Calendar),
    canActivate: [authGuard]
  },
  {
    path: 'medical',
    component: StudentRecords,
    data: {
      mode: 'medical',
      roles: CAPABILITY_ROLES['medical']
    },
    canActivate: [authGuard]
  },
  {
    path: 'pickups',
    component: StudentRecords,
    data: {
      mode: 'pickups',
      roles: CAPABILITY_ROLES['pickups']
    },
    canActivate: [authGuard]
  },
  {
    path: 'restrictions',
    component: StudentRecords,
    data: {
      mode: 'restrictions',
      roles: CAPABILITY_ROLES['restrictions']
    },
    canActivate: [authGuard]
  },
  {
    path: '**',
    redirectTo: 'dashboard'
  }
];
