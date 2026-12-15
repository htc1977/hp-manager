import { readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';

const target = process.argv[2];
if (!target) {
  process.stderr.write('Konfigurationspfad fehlt.\n');
  process.exit(1);
}

function required(name) {
  const value = process.env[name];
  if (value === undefined || value.length === 0) {
    process.stderr.write(`${name} fehlt.\n`);
    process.exit(1);
  }
  if (/[\n\r\0]/.test(value)) {
    process.stderr.write(`${name} enthält einen Zeilenumbruch.\n`);
    process.exit(1);
  }
  return value;
}

const host = required('HP_DATABASE_HOST');
const user = required('HP_DATABASE_USER');
const password = required('HP_DATABASE_PASSWORD');
const database = required('HP_DATABASE_NAME');
const port = process.env.HP_DATABASE_PORT || '3306';
if (!/^[1-9][0-9]{0,4}$/.test(port) || Number(port) > 65535) {
  process.stderr.write('HP_DATABASE_PORT ist kein Port.\n');
  process.exit(1);
}

function quoted(value) {
  return `'${value.replaceAll("'", "''")}'`;
}

const replacements = {
  host: quoted(host),
  port,
  user: quoted(user),
  password: quoted(password),
  database: quoted(database),
};

const original = readFileSync(target, 'utf8');
const lines = original.split('\n');
let inDatabase = false;
const replaced = new Set();
const next = lines.map((line) => {
  if (/^database:\s*(#.*)?$/.test(line)) {
    inDatabase = true;
    return line;
  }
  if (inDatabase && /^[A-Za-z]/.test(line)) {
    inDatabase = false;
  }
  if (!inDatabase) return line;
  const match = line.match(/^(\s+)(host|port|user|password|database):\s*(.*?)\s*$/);
  if (!match) return line;
  replaced.add(match[2]);
  return `${match[1]}${match[2]}: ${replacements[match[2]]}`;
});

for (const key of Object.keys(replacements)) {
  if (!replaced.has(key)) {
    process.stderr.write(`database.${key} fehlt in ${target}.\n`);
    process.exit(1);
  }
}

const updated = next.join('\n');
if (updated !== original) {
  writeFileSync(target, updated);
}
process.stdout.write('Datenbankzugang in der neuen Konfiguration gesetzt.\n');
