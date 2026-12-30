import { Controller, Get, Inject } from '@nestjs/common';
import type { AppConfig, EditorConfig } from '@hp/shared';
import { APP_CONFIG } from './app-config';

/** Nur die Editor-Formate. Die Anmeldung verlangt der globale SessionAuthGuard. */
@Controller()
export class EditorConfigController {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  @Get('editor-config')
  editorConfig(): EditorConfig {
    return this.config.editor;
  }
}
