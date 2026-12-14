import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import type { HealthResponse } from '@onex/shared';
import { createApplication } from '../create-application';

test('GET /api/health antwortet ohne Datenbank', async () => {
  const { app } = await createApplication(false);
  try {
    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address() as AddressInfo | null;
    assert.ok(address && typeof address === 'object');
    const response = await fetch(`http://127.0.0.1:${address.port}/api/health`);
    assert.equal(response.status, 200);
    const body = (await response.json()) as HealthResponse;
    assert.equal(body.status, 'ok');
    assert.equal(body.service, 'onex');
    assert.equal(body.timezone, 'Europe/Berlin');
  } finally {
    await app.close();
  }
});
