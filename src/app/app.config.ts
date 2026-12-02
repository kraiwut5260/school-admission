import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
  provideZonelessChangeDetection,
} from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { provideIcons } from '@ng-icons/core';
import { provideSpartanHlm } from '@spartan-ng/helm/utils';

import { routes } from './app.routes';
import { AdmissionApi } from './core/api/admission-api';
import { LocalStorageAdmissionApi } from './core/api/local-storage-admission-api';
import { AdmissionStore } from './core/admission-store';
import { AcademicApi, IndexedDbAcademicApi } from './core/academic/api';
import { AcademicStore } from './core/academic/store';
import { FinanceApi, IndexedDbFinanceApi } from './core/finance/api';
import { FinanceStore } from './core/finance/store';
import { APP_ICONS } from './shared/icons';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZonelessChangeDetection(),
    provideRouter(routes, withComponentInputBinding(), withInMemoryScrolling({ scrollPositionRestoration: 'top' })),
    provideHttpClient(),
    provideSpartanHlm(),
    provideIcons(APP_ICONS),
    { provide: AdmissionApi, useClass: LocalStorageAdmissionApi },
    { provide: AcademicApi, useClass: IndexedDbAcademicApi },
    { provide: FinanceApi, useClass: IndexedDbFinanceApi },
    provideAppInitializer(() => {
      const admission = inject(AdmissionStore);
      const academic = inject(AcademicStore);
      const finance = inject(FinanceStore);
      // The academic and finance tables are large (IndexedDB); load them without blocking the first render.
      return admission.init().then(() => {
        void academic.init();
        void finance.init();
      });
    }),
  ],
};
