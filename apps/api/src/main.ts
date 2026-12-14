import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { loginEnabled } from './auth/authenticate';
import { createApplication } from './create-application';
import { prepareDatabase } from './prisma/prepare-database';

async function bootstrap(): Promise<void> {
  await prepareDatabase();
  const { app, config, configPath } = await createApplication();
  if (!loginEnabled(config)) {
    Logger.warn(
      'Anmeldung ist deaktiviert, solange auth.sessionSecret den Platzhalter CHANGE_ME enthält.',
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
