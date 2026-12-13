import type { ClientSession, Db, Document, ObjectId } from 'mongodb';

/** Queues one email to the customer in the same transaction as the change it reports. It shares the confirmation queue,
 *  marked done for the staff alert, push and staff email workers so none of them treats it as a new order. */
export async function queueCustomerUpdate(db: Db, session: ClientSession, orderId: ObjectId, type: 'adjustment' | 'dispatch' | 'cancellation', revision?: number) {
  const id = type === 'adjustment' ? `adjustment:${orderId}:${revision}` : `${type}:${orderId}`;
  await db.collection<Document & { _id: string }>('order_outbox').updateOne({ _id: id }, { $setOnInsert: { orderId, type, ...(revision ? { revision } : {}),
    state: 'pending', attempts: 0, createdAt: new Date(), pushState: 'done', inAppState: 'done', staffEmailState: 'skipped' } }, { upsert: true, session });
}
