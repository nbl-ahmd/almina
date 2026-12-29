import type { Db, Document, ObjectId } from 'mongodb';

/** The categories shoppers can see. Matching products against this short list is far cheaper for the database than looking the category
 *  up again for every product. */
export async function visibleCategoryIds(db: Db, extra: Document = {}): Promise<ObjectId[]> {
  const rows = await db.collection('categories').find({ $and: [{ archivedAt: { $exists: false }, disabled: { $ne: true } }, extra] }, { projection: { _id: 1 }, maxTimeMS: 3000 }).toArray();
  return rows.map(row => row._id);
}
