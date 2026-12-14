import assert from 'node:assert/strict';
import { test } from 'node:test';
import { databaseUrl, redactSecrets } from './database-url';

test('Benutzer und Passwort werden in der URL kodiert', () => {
  assert.equal(
    databaseUrl({
      host: 'db.example.test',
      port: 3306,
      user: 'a@b',
      password: 'p/w',
      database: 'onex',
    }),
    'mysql://a%40b:p%2Fw@db.example.test:3306/onex',
  );
});

test('Geheimnisse verschwinden aus Fehlermeldungen', () => {
  const message = redactSecrets('login failed for p/w and p%2Fw', ['p/w']);
  assert.equal(message.includes('p/w'), false);
  assert.equal(message.includes('p%2Fw'), false);
  assert.match(message, /login failed for \*\*\* and \*\*\*/);
});
