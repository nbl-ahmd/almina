import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { MongoClient, ObjectId } from 'mongodb';
import { archiveEntity, replaceCategory, resolveRetainedAsset } from '../apps/api/src/modules/media/retention';
import { replaceCloudinaryImages, cloudinarySignature, commitDirectCloudinaryImages } from '../apps/api/src/modules/media/cloudinary';
import { createBannerWithArtwork, createMediaMetadata, toggleCatalogVisibility } from '../apps/api/src/modules/media/metadata';
import { resolveLegacyMapping } from '../apps/api/src/modules/media/legacy-migration';
import { retainedBannerList } from '../apps/api/src/modules/media/compatibility-reads';
const uri = process.env.COMMERCE_TEST_URI;
assert.ok(uri || process.env.REQUIRE_DATABASE_TESTS !== '1', 'Disposable database is required');
test('media metadata records creation references and atomic visibility changes without altering stock or archived history', { skip: !uri }, async () => {
  assert.match(uri!, /^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=almina_test$/);
  const client = await new MongoClient(uri!).connect();
  const db = client.db('almina_media_metadata_test_' + randomUUID().replaceAll('-', ''));
  const actor = String(new ObjectId());
  try {
    const category = await createMediaMetadata(db, 'categories', { name: 'Care' }, actor);
    assert.equal(category.image, '305dd291-e32e-4d7f-9abb-aae212c434a4.webp');
    const banner = await createMediaMetadata(db, 'banners', { name: 'Care', link: '/products' }, actor, { image: 'synthetic.webp', gdriveFileId: 'synthetic-drive' });
    await createMediaMetadata(db, 'whatsappposters', {}, actor, { image: 'synthetic.jpeg', gdriveFileId: 'synthetic-poster-drive' });
    assert.equal(await db.collection('media_history').countDocuments({ actor }), 3);
    assert.equal((await db.collection('media_history').findOne({ entityId: banner._id }))!.nextAssets.gdriveFileId, 'synthetic-drive');
    const id = new ObjectId();
    await db.collection('products').insertOne({ _id: id, product_id: 'RECOVERED_STABLE', price: 12.5, sale: true, salePrice: 10.01, stock: 0, disabled: true, published: false, category: category._id });
    await Promise.all([toggleCatalogVisibility(db, 'products', String(id), actor), toggleCatalogVisibility(db, 'products', String(id), actor)]);
    const after = (await db.collection('products').findOne({ _id: id }))!;
    assert.equal(after.disabled, true); assert.equal(after.published, false); assert.equal(after.stock, 0);
    assert.equal(await db.collection('catalog_audit').countDocuments({ actor }), 2);
    await db.collection('products').updateOne({ _id: id }, { $set: { salePrice: 10.001 } });
    await assert.rejects(toggleCatalogVisibility(db, 'products', String(id), actor));
    assert.equal(await db.collection('catalog_audit').countDocuments(), 2);
    await archiveEntity(db, 'categories', String(category._id), actor);
    await assert.rejects(toggleCatalogVisibility(db, 'categories', String(category._id), actor), { code: 'PRODUCT_UNAVAILABLE' });
    assert.equal((await db.collection('categories').findOne({ _id: category._id }))!.image, category.image);
    await assert.rejects(createMediaMetadata(db, 'banners', { name: 'Invalid', link: 'javascript:alert(1)' }, actor, { image: 'synthetic.webp', gdriveFileId: 'synthetic-drive' }));
    assert.equal(await db.collection('banners').countDocuments(), 1);
    const idForArtwork = randomUUID();
    const artwork = ['desktop', 'mobile'].map(size => `https://res.cloudinary.com/synthetic/image/upload/v1/almina/banners/${idForArtwork}-${size}.webp`);
    const published = await createBannerWithArtwork(db, { name: 'Care artwork', link: '/products' }, actor, `banner-${idForArtwork}.webp`, artwork, 'synthetic');
    const path = '/cdn/banners/' + published.image;
    assert.deepEqual((await retainedBannerList(db, {})).find(row => row._id.equals(published._id))?.cloudinaryImages, artwork);
    assert.equal(await resolveLegacyMapping(db, path, 'synthetic'), artwork[0]);
    assert.equal(await resolveLegacyMapping(db, path, 'other'), null);
    await archiveEntity(db, 'banners', String(published._id), actor);
    assert.equal((await retainedBannerList(db, {})).length, 1);
    assert.equal(await resolveLegacyMapping(db, path, 'synthetic'), artwork[0]);
    const history = await db.collection('media_history').findOne({ entityId: published._id });
    assert.deepEqual(history?.nextAssets.cloudinaryImages, artwork);
  } finally { await db.dropDatabase(); await client.close(); }
});
test('signed media retries reconcile provider acceptance and preserve old references, revisions, stock and history', { skip: !uri }, async () => {
  const client = await new MongoClient(uri!).connect(); const db = client.db('almina_media_test_' + randomUUID().replaceAll('-', ''));
  const id = new ObjectId(), category = new ObjectId(), actor = String(new ObjectId());
  const config = { cloudName: 'synthetic', apiKey: '1234', apiSecret: 'synthetic-not-a-secret' };
  const files = [new Uint8Array([1, 2, 3])], uploadKey = randomUUID(), input = { uploadKey, expectedMediaRevision: '0' };
  const assets = new Map<string, object>(); let posts = 0, lost = true;
  const transport: typeof fetch = async (url, options) => {
    if (options?.method !== 'POST') { const publicId = decodeURIComponent(String(url).split('/upload/')[1]!); return assets.has(publicId) ? Response.json(assets.get(publicId)) : new Response('{}', { status: 404 }); }
    posts++; const form = options.body as FormData, publicId = String(form.get('public_id'));
    assert.equal(form.get('overwrite'), 'false');
    const asset = { public_id: publicId, version: 1, resource_type: 'image', type: 'upload', format: 'webp', width: 500, height: 500, bytes: 100,
      secure_url: `https://res.cloudinary.com/synthetic/image/upload/v1/${publicId}.webp` };
    assets.set(publicId, asset); if (lost) { lost = false; throw new Error('Synthetic lost response'); }
    return Response.json({ ...asset, signature: cloudinarySignature({ public_id: publicId, version: '1' }, config.apiSecret) });
  };
  try {
    await db.collection('categories').insertOne({ _id: category, name: 'Reviewed', image: 'old-category.webp', gdriveFileId: 'synthetic-category-drive' });
    await db.collection('products').insertOne({ _id: id, product_id: 'PD_ORIGINAL', stock: 5, price: 10, category, images: ['old-product.webp'], gdriveFileIds: ['synthetic-product-drive'] });
    await db.collection('orders').insertOne({ cartItems: [{ _id: id, quantity: 1 }], totalAmount: 10 });
    await assert.rejects(replaceCloudinaryImages(db, String(id), actor, input, files, config, transport));
    assert.equal((await db.collection('products').findOne({ _id: id }))!.mediaRevision, undefined);
    await replaceCloudinaryImages(db, String(id), actor, input, files, config, transport); assert.equal(posts, 1);
    const product = (await db.collection('products').findOne({ _id: id }))!;
    assert.equal(product.stock, 5); assert.equal(product.mediaRevision, 1); assert.equal(product.images[0], 'old-product.webp');
    await db.collection('products').updateOne({ _id: id }, { $set: { stock: 3 } });
    await replaceCloudinaryImages(db, String(id), actor, input, files, config, transport); assert.equal(posts, 1);
    assert.equal((await db.collection('products').findOne({ _id: id }))!.stock, 3);
    await assert.rejects(replaceCloudinaryImages(db, String(id), actor, input, [new Uint8Array([4])], config, transport), { status: 409 });
    await assert.rejects(replaceCloudinaryImages(db, String(id), actor, { ...input, uploadKey: randomUUID() }, files, config, transport), { status: 409 });
    await replaceCategory(db, String(category), { image: 'new-category.webp', gdriveFileId: 'synthetic-new-drive' }, actor);
    assert.equal(await resolveRetainedAsset(db, 'categories', 'old-category.webp'), 'synthetic-category-drive');
    await archiveEntity(db, 'products', String(id), actor); await archiveEntity(db, 'products', String(id), actor);
    await archiveEntity(db, 'categories', String(category), actor);
    assert.equal(await db.collection('products').countDocuments(), 1); assert.equal(await db.collection('orders').countDocuments(), 1);
    const archived = (await db.collection('products').findOne({ _id: id }))!; assert.equal(archived.stock, 3); assert.equal(archived.disabled, true);
    assert.equal(archived.gdriveFileIds[0], 'synthetic-product-drive'); assert.deepEqual(archived.cloudinaryImages, product.cloudinaryImages);
    assert.equal(await db.collection('media_history').countDocuments(), 4); // two replacements, two archives
  } finally { await db.dropDatabase(); await client.close(); }
});

test('a gallery edit keeps chosen photos in order, adds new ones, and refuses addresses the product does not own', { skip: !uri }, async () => {
  const client = await new MongoClient(uri!).connect();
  const db = client.db('almina_media_keep_test_' + randomUUID().replaceAll('-', ''));
  const actor = String(new ObjectId()), id = new ObjectId();
  const config = { cloudName: 'synthetic', apiKey: '123456', apiSecret: 'synthetic-not-a-secret' };
  const url = (name: string) => `https://res.cloudinary.com/synthetic/image/upload/v1/almina/products/${name}.webp`;
  const stored = new Map<string, object>();
  const transport: typeof fetch = async target => { const publicId = decodeURIComponent(String(target).split('/upload/')[1]!); return stored.has(publicId) ? Response.json(stored.get(publicId)) : new Response('{}', { status: 404 }); };
  const asset = (publicId: string) => ({ public_id: publicId, version: 1, resource_type: 'image', type: 'upload', format: 'webp', width: 500, height: 500, bytes: 100, secure_url: `https://res.cloudinary.com/synthetic/image/upload/v1/${publicId}.webp` });
  try {
    await db.collection('products').insertOne({ _id: id, product_id: 'PD_KEEP', stock: 5, price: 10, cloudinaryImages: [url('one'), url('two'), url('three')], mediaRevision: 4 });
    // Removing a photo: no upload, the others stay in order, the revision moves on and the change is recorded.
    const trimmed = await commitDirectCloudinaryImages(db, String(id), actor, { uploadKey: randomUUID(), expectedMediaRevision: 4, count: 0, keep: [url('one'), url('three')] }, config, transport) as { cloudinaryImages: string[]; mediaRevision: number };
    assert.deepEqual(trimmed.cloudinaryImages, [url('one'), url('three')]); assert.equal(trimmed.mediaRevision, 5);
    assert.equal(await db.collection('media_history').countDocuments(), 1);
    // Adding to what is kept: the new photo follows the kept ones.
    const key = randomUUID(); stored.set(`almina/products/${key}-0`, asset(`almina/products/${key}-0`));
    const extended = await commitDirectCloudinaryImages(db, String(id), actor, { uploadKey: key, expectedMediaRevision: 5, count: 1, keep: [url('three')] }, config, transport) as { cloudinaryImages: string[] };
    assert.deepEqual(extended.cloudinaryImages, [url('three'), `https://res.cloudinary.com/synthetic/image/upload/v1/almina/products/${key}-0.webp`]);
    // A removed photo cannot be kept again, a stranger's address is refused, and nothing changes.
    for (const keep of [[url('two')], ['https://res.cloudinary.com/synthetic/image/upload/v1/other.webp']])
      await assert.rejects(commitDirectCloudinaryImages(db, String(id), actor, { uploadKey: randomUUID(), expectedMediaRevision: 6, count: 0, keep }, config, transport), { status: 409 });
    assert.equal((await db.collection('products').findOne({ _id: id }))!.mediaRevision, 6);
    // Without `keep` the old behaviour holds: an upload replaces the gallery.
    const replaceKey = randomUUID(); stored.set(`almina/products/${replaceKey}-0`, asset(`almina/products/${replaceKey}-0`));
    const replaced = await commitDirectCloudinaryImages(db, String(id), actor, { uploadKey: replaceKey, expectedMediaRevision: 6, count: 1 }, config, transport) as { cloudinaryImages: string[] };
    assert.equal(replaced.cloudinaryImages.length, 1);
  } finally { await db.dropDatabase(); await client.close(); }
});

test('a direct upload is attached only after Cloudinary confirms every photo, once, and a stale revision is refused', { skip: !uri }, async () => {
  const client = await new MongoClient(uri!).connect();
  const db = client.db('almina_media_direct_test_' + randomUUID().replaceAll('-', ''));
  const actor = String(new ObjectId()), id = new ObjectId(), uploadKey = randomUUID();
  const config = { cloudName: 'synthetic', apiKey: '123456', apiSecret: 'synthetic-not-a-secret' };
  const stored = new Map<string, object>(); let lookups = 0;
  const transport: typeof fetch = async url => {
    lookups++; const publicId = decodeURIComponent(String(url).split('/upload/')[1]!);
    return stored.has(publicId) ? Response.json(stored.get(publicId)) : new Response('{}', { status: 404 });
  };
  const asset = (publicId: string, over: object = {}) => ({ public_id: publicId, version: 1, resource_type: 'image', type: 'upload', format: 'webp', width: 500, height: 500, bytes: 100,
    secure_url: `https://res.cloudinary.com/synthetic/image/upload/v1/${publicId}.webp`, ...over });
  const input = { uploadKey, expectedMediaRevision: 0, count: 2 };
  try {
    await db.collection('products').insertOne({ _id: id, product_id: 'PD_DIRECT', stock: 5, price: 10 });
    // Nothing uploaded yet: refused, and the product is untouched.
    await assert.rejects(commitDirectCloudinaryImages(db, String(id), actor, input, config, transport), { status: 400 });
    stored.set(`almina/products/${uploadKey}-0`, asset(`almina/products/${uploadKey}-0`));
    await assert.rejects(commitDirectCloudinaryImages(db, String(id), actor, input, config, transport), { status: 400 });
    assert.equal((await db.collection('products').findOne({ _id: id }))!.mediaRevision, undefined);
    // A photo that is not WebP or is oversized is refused.
    stored.set(`almina/products/${uploadKey}-1`, asset(`almina/products/${uploadKey}-1`, { format: 'png' }));
    await assert.rejects(commitDirectCloudinaryImages(db, String(id), actor, input, config, transport), { status: 503 });
    stored.set(`almina/products/${uploadKey}-1`, asset(`almina/products/${uploadKey}-1`, { bytes: 6 * 1024 * 1024 }));
    await assert.rejects(commitDirectCloudinaryImages(db, String(id), actor, input, config, transport), { status: 503 });
    stored.set(`almina/products/${uploadKey}-1`, asset(`almina/products/${uploadKey}-1`));
    const result = await commitDirectCloudinaryImages(db, String(id), actor, input, config, transport) as { cloudinaryImages: string[]; mediaRevision: number };
    assert.equal(result.mediaRevision, 1); assert.equal(result.cloudinaryImages.length, 2);
    const before = lookups;
    // Repeating the same confirmation returns the same result without a second change.
    assert.deepEqual(await commitDirectCloudinaryImages(db, String(id), actor, input, config, transport), result);
    assert.equal(lookups, before); assert.equal((await db.collection('products').findOne({ _id: id }))!.mediaRevision, 1);
    assert.equal(await db.collection('media_history').countDocuments(), 1);
    // The same key cannot be reused for a different request, and a stale revision is refused.
    await assert.rejects(commitDirectCloudinaryImages(db, String(id), actor, { ...input, count: 1 }, config, transport), { status: 409 });
    await assert.rejects(commitDirectCloudinaryImages(db, String(id), actor, { uploadKey: randomUUID(), expectedMediaRevision: 0, count: 1 }, config, transport), { status: 409 });
  } finally { await db.dropDatabase(); await client.close(); }
});
