import { Routes } from '@angular/router';
import { authGuard } from './guards/auth-guard';
import { CAPABILITY_ROLES } from './guards/roles';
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
    loadComponent: () => import('./pages/login/login').then(module => module.Login)
  },
  {
    path: 'forgot-password',
    loadComponent: () => import('./pages/password-recovery/password-recovery').then(module => module.PasswordRecovery)
  },
  {
    path: 'change-password',
    loadComponent: () => import('./pages/forced-password/forced-password').then(module => module.ForcedPassword),
    canActivate: [authGuard]
  },
  {
    path: '',
    redirectTo: 'dashboard',
    pathMatch: 'full'
  },
  {
    path: 'dashboard',
    loadComponent: () => import('./pages/dashboard/dashboard').then(module => module.Dashboard),
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['dashboard']
    }
  },
  {
    path: 'students',
    loadComponent: () => import('./pages/student/student-list/student-list').then(module => module.StudentList),
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['students']
    }
  },
  {
    path: 'students/new',
    loadComponent: () => import('./pages/student/student-form/student-form').then(module => module.StudentForm),
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['students-edit']
    }
  },
  {
    path: 'students/:id/edit',
    loadComponent: () => import('./pages/student/student-form/student-form').then(module => module.StudentForm),
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['students-edit']
    }
  },
  {
    path: 'students/:id',
    loadComponent: () => import('./pages/student/student-detail/student-detail').then(module => module.StudentDetail),
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['students']
    }
  },
  {
    path: 'teachers',
    loadComponent: () => import('./pages/teacher/teacher-list/teacher-list').then(module => module.TeacherList),
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['staff']
    }
  },
  {
    path: 'teachers/new',
    loadComponent: () => import('./pages/teacher/teacher-form/teacher-form').then(module => module.TeacherForm),
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['staff-edit']
    }
  },
  {
    path: 'teachers/:id/edit',
    loadComponent: () => import('./pages/teacher/teacher-form/teacher-form').then(module => module.TeacherForm),
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['staff-edit']
    }
  },
  {
    path: 'teachers/:id',
    loadComponent: () => import('./pages/teacher/teacher-detail/teacher-detail').then(module => module.TeacherDetail),
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['staff']
    }
  },
  {
    path: 'tutors',
    loadComponent: () => import('./pages/tutor/tutor-list/tutor-list').then(module => module.TutorList),
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['tutors']
    }
  },
  {
    path: 'tutors/new',
    loadComponent: () => import('./pages/tutor/tutor-form/tutor-form').then(module => module.TutorForm),
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['tutors-edit']
    }
  },
  {
    path: 'tutors/:id/edit',
    loadComponent: () => import('./pages/tutor/tutor-form/tutor-form').then(module => module.TutorForm),
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['tutors-edit']
    }
  },
  {
    path: 'tutors/:id',
    loadComponent: () => import('./pages/tutor/tutor-detail/tutor-detail').then(module => module.TutorDetail),
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['tutors']
    }
  },
  {
    path: 'school-profile',
    loadComponent: () => import('./pages/tenant/tenant-detail/tenant-detail').then(module => module.TenantDetail),
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['school']
    }
  },
  {
    path: 'school-profile/edit',
    loadComponent: () => import('./pages/tenant/tenant-form/tenant-form').then(module => module.TenantForm),
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['school-edit']
    }
  },
  {
    path: 'school-profile/promotion',
    loadComponent: () => import('./pages/year-promotion/year-promotion').then(module => module.YearPromotion),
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
    loadComponent: () => import('./pages/fee/fee-detail/fee-detail').then(module => module.FeeDetail),
    canActivate: [authGuard],
    data: {
      roles: ['DIRECTOR', 'ADMINISTRATIVE']
    }
  },
  {
    path: 'shifts',
    loadComponent: () => import('./pages/shift/shift-list/shift-list').then(module => module.ShiftList),
    canActivate: [authGuard],
    data: {
      roles: CAPABILITY_ROLES['rooms']
    }
  },
  {
    path: 'my-profile',
    loadComponent: () => import('./pages/my-staff/my-staff').then(module => module.MyStaff),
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
    loadComponent: () => import('./pages/tutor-home/tutor-home').then(module => module.TutorHome),
    canActivate: [authGuard]
  },
  {
    path: 'my-students/:id/medical',
    data: {
      roles: CAPABILITY_ROLES['my-students']
    },
    loadComponent: () => import('./pages/tutor-home/tutor-student-medical').then(module => module.TutorStudentMedical),
    canActivate: [authGuard]
  },
  {
    path: 'my-students/:id',
    data: {
      roles: CAPABILITY_ROLES['my-students']
    },
    loadComponent: () => import('./pages/tutor-home/tutor-student-detail').then(module => module.TutorStudentDetail),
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
    loadComponent: () => import('./pages/subjects/subjects').then(module => module.Subjects),
    canActivate: [authGuard]
  },
  {
    path: 'announcements',
    data: {
      roles: CAPABILITY_ROLES['announcements']
    },
    loadComponent: () => import('./pages/announcements/announcements').then(module => module.Announcements),
    canActivate: [authGuard]
  },
  {
    path: 'spreadsheet',
    data: {
      roles: CAPABILITY_ROLES['spreadsheet']
    },
    loadComponent: () => import('./pages/spreadsheet/spreadsheet').then(module => module.Spreadsheet),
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
    loadComponent: () => import('./pages/student-records/student-records').then(module => module.StudentRecords),
    data: {
      mode: 'medical',
      roles: CAPABILITY_ROLES['medical']
    },
    canActivate: [authGuard]
  },
  {
    path: 'pickups',
    loadComponent: () => import('./pages/student-records/student-records').then(module => module.StudentRecords),
    data: {
      mode: 'pickups',
      roles: CAPABILITY_ROLES['pickups']
    },
    canActivate: [authGuard]
  },
  {
    path: 'restrictions',
    loadComponent: () => import('./pages/student-records/student-records').then(module => module.StudentRecords),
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
