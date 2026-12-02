import { NgIcon } from '@ng-icons/core';
import { HlmAlertImports } from '@spartan-ng/helm/alert';
import { HlmAvatarImports } from '@spartan-ng/helm/avatar';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmCheckboxImports } from '@spartan-ng/helm/checkbox';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { HlmProgressImports } from '@spartan-ng/helm/progress';
import { HlmSeparatorImports } from '@spartan-ng/helm/separator';
import { HlmSpinnerImports } from '@spartan-ng/helm/spinner';
import { HlmSwitchImports } from '@spartan-ng/helm/switch';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { HlmTabsImports } from '@spartan-ng/helm/tabs';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';

/** Every Spartan helm building block used across pages, plus `ng-icon`. */
export const UI = [
  NgIcon,
  ...HlmAlertImports,
  ...HlmAvatarImports,
  ...HlmBadgeImports,
  ...HlmButtonImports,
  ...HlmCardImports,
  ...HlmCheckboxImports,
  ...HlmDialogImports,
  ...HlmInputImports,
  ...HlmLabelImports,
  ...HlmNativeSelectImports,
  ...HlmProgressImports,
  ...HlmSeparatorImports,
  ...HlmSpinnerImports,
  ...HlmSwitchImports,
  ...HlmTableImports,
  ...HlmTabsImports,
  ...HlmTextareaImports,
] as const;
