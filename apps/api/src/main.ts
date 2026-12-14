import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { sessionSecretIsPlaceholder } from './config/load-config';
import { createApplication } from './create-application';
import { prepareDatabase } from './prisma/prepare-database';

async function bootstrap(): Promise<void> {
  await prepareDatabase();
  const { app, config, configPath } = await createApplication();
  if (sessionSecretIsPlaceholder(config.auth.sessionSecret)) {
    Logger.warn(
      'Anmeldung bleibt deaktiviert, solange auth.sessionSecret den Platzhalter CHANGE_ME enthält.',
      'Bootstrap',
    );
  }

  await app.listen(config.app.port, '0.0.0.0');
  Logger.log(
    `listening on ${config.app.port}, timezone ${config.app.timezone}, config ${configPath}`,
    'Bootstrap',
  );
}

bootstrap().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Start fehlgeschlagen';
  process.stderr.write(`${message}\n`);
  process.exit(1);
});
