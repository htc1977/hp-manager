import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test } from 'node:test';
import { ensureConfigFile } from './ensure-config';

const previousExample = process.env.ONEX_CONFIG_EXAMPLE;
const previousTarget = process.env.ONEX_CONFIG_PATH;
const directories: string[] = [];

afterEach(() => {
  restore('ONEX_CONFIG_EXAMPLE', previousExample);
  restore('ONEX_CONFIG_PATH', previousTarget);
  for (const directory of directories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('fehlendes Volume lässt die Beispielkonfiguration am Platz', () => {
  const root = tempDir();
  const example = join(root, 'config.example.yaml');
  writeFileSync(example, 'app: {}\n');
  process.env.ONEX_CONFIG_EXAMPLE = example;
  process.env.ONEX_CONFIG_PATH = join(root, 'missing', 'config.yaml');

  assert.equal(ensureConfigFile(), example);
});

test('leeres Konfigurationsverzeichnis erhält eine Kopie', () => {
  const root = tempDir();
  const example = join(root, 'config.example.yaml');
  const configDir = join(root, 'config');
  const target = join(configDir, 'config.yaml');
  writeFileSync(example, 'beispiel: true\n');
  mkdir(configDir);
  process.env.ONEX_CONFIG_EXAMPLE = example;
  process.env.ONEX_CONFIG_PATH = target;

  assert.equal(ensureConfigFile(), target);
  assert.equal(readFileSync(target, 'utf8'), 'beispiel: true\n');
});

test('eine vorhandene Konfiguration wird nicht überschrieben', () => {
  const root = tempDir();
  const example = join(root, 'config.example.yaml');
  const configDir = join(root, 'config');
  const target = join(configDir, 'config.yaml');
  writeFileSync(example, 'beispiel: true\n');
  mkdir(configDir);
  writeFileSync(target, 'eigen: true\n');
  process.env.ONEX_CONFIG_EXAMPLE = example;
  process.env.ONEX_CONFIG_PATH = target;

  assert.equal(ensureConfigFile(), target);
  assert.equal(readFileSync(target, 'utf8'), 'eigen: true\n');
});

function tempDir(): string {
  const directory = mkdtempSync(join(tmpdir(), 'onex-config-'));
  directories.push(directory);
  return directory;
}

function mkdir(directory: string): void {
  mkdirSync(directory);
}

function restore(name: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name];
    return;
  }
  process.env[name] = value;
}
