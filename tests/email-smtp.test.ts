import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer, createConnection, type Socket } from 'node:net';
import { createRequire } from 'node:module';
import { confirmationMessage, deliverEmail } from '../apps/api/src/modules/notifications/email';
const require = createRequire(new URL('../backend/package.json', import.meta.url));
const { createSmtpTransport } = require('./integrations/smtp.cjs');
const mailer = require('nodemailer');
const credentials = { user: 'synthetic@example.invalid', password: 'synthetic-not-a-secret' };
const message = confirmationMessage({ orderId: 'OD5001', customer: { email: credentials.user } }, credentials.user);
test('real Nodemailer stalled greeting is cancelled by closing its owned loopback socket', async () => {
  const sockets = new Set<Socket>();
  const server = createServer(socket => { sockets.add(socket); socket.once('close', () => sockets.delete(socket)); });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const endpoint = server.address(); assert.ok(endpoint && typeof endpoint !== 'string');
  let opened: Socket | undefined;
  try {
    await assert.rejects(deliverEmail(message, credentials, options => createSmtpTransport(options, mailer, (target: { host: string; port: number }) => {
      assert.equal(target.host, 'smtp.office365.com'); assert.equal(target.port, 587);
      opened = createConnection({ host: '127.0.0.1', port: endpoint.port }); return opened;
    }), undefined, 100), { code: 'SERVICE_UNAVAILABLE' });
    assert.ok(opened?.destroyed);
  } finally {
    for (const socket of sockets) socket.destroy();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

// Recipient text from GHSA-8c8m-p3m8-cjg8, GHSA-m943-m63m-w62w and GHSA-85x2-q946-cp5h.
const misreadRecipients = [
  { to: 'Victim (x(y) <evil@evil.invalid>) <v@victim.invalid>', recipient: /^v@victim\.invalid$/ },
  { to: 'G: (a; <evil@evil.invalid>) <v@victim.invalid>;', recipient: /^v@victim\.invalid$/ },
  { to: '<"a@evil.invalid>"@good.invalid>', // Only the domain matters here: the mailer rewrites ">" inside the quoted local part.
    recipient: /^"[^"]+"@good\.invalid$/ },
];
test('installed Nodemailer addresses the envelope to the mailbox the header names', async () => {
  // streamTransport composes the message in memory and opens no connection.
  const transport = mailer.createTransport({ streamTransport: true, buffer: true });
  for (const { to, recipient } of misreadRecipients) {
    const info = await transport.sendMail({ from: credentials.user, to, subject: 'Synthetic', text: 'Synthetic' });
    assert.equal(info.envelope.to.length, 1);
    assert.match(info.envelope.to[0], recipient);
  }
});
test('order confirmations reject those recipients before reaching the mailer', () => {
  for (const { to } of misreadRecipients) {
    assert.throws(() => confirmationMessage({ orderId: 'OD5001', customer: { email: to } }, credentials.user), { code: 'INVALID_REQUEST' });
  }
});
