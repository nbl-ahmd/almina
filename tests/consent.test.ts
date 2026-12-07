import test from 'node:test';
import assert from 'node:assert/strict';
import { whatsappAddress } from '@almina/contracts';

test('WhatsApp addresses are international digits without a plus', () => {
  for (const value of ['0501234567', '501234567', '+971501234567', '00971501234567', '971501234567', '+971 50 123 4567', '٠٥٠١٢٣٤٥٦٧'])
    assert.equal(whatsappAddress(value), '971501234567', value);
  assert.equal(whatsappAddress('+447700900123'), '447700900123');
  for (const value of ['', '12345', 'not a number', '+0501234567']) assert.equal(whatsappAddress(value), null, value);
});
