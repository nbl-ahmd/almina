const { orderOutbox } = require('./dist/service.cjs');
const { sendOrderConfirmation } = require('../integrations/order-email.cjs');
// Retained provider adapter; maintained worker owns leases, retries and draining.
function startOrderOutbox(getDb, options = {}) {
  return orderOutbox(getDb, { send: async (order, signal, job) => sendOrderConfirmation(order, signal, await getDb(), job),
    onFailure: () => console.error('Order notification delivery failed'), ...options });
}
module.exports = { startOrderOutbox };
