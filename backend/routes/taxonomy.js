// Main categories, sections and subcategories. Access is set by the retained route policy: reading is public, every change
// needs an administrator. All rules live in the maintained domain.
const router = require('express').Router();
const { fail } = require('../security/boundary.cjs');

const domain = () => require('../commerce/dist/service.cjs');
const database = req => {
  if (Object.keys(req.query).length) throw fail(400, 'INVALID_REQUEST');
  return req.app.locals.getCommerceDb();
};
const staffRead = req => ['admin', 'user'].includes(req.identity?.role);

// The one accepted read option: staff screens that show product numbers ask for them with `counts=1`.
router.get('/', async (req, res) => {
  const keys = Object.keys(req.query);
  if (keys.some(key => key !== 'counts') || (keys.length && req.query.counts !== '1')) throw fail(400, 'INVALID_REQUEST');
  res.json(await domain().readTaxonomy(await req.app.locals.getCommerceDb(), staffRead(req), keys.length > 0));
});
// The suggested starting hierarchy: what it would add, then one step of adding it.
router.get('/starter', async (req, res) => res.json(await domain().previewStarterTree(await database(req))));
router.post('/starter', async (req, res) => res.json(await domain().runStarterStep(await database(req), req.body, req.identity.id)));
router.post('/main-categories', async (req, res) => res.status(201).json(await domain().createMainCategory(await database(req), req.body, req.identity.id)));
router.put('/main-categories/:id', async (req, res) => res.json(await domain().updateMainCategory(await database(req), req.params.id, req.body, req.identity.id)));
router.delete('/main-categories/:id', async (req, res) => res.json(await domain().archiveMainCategory(await database(req), req.params.id, req.identity.id)));
router.post('/sections', async (req, res) => res.status(201).json(await domain().createSection(await database(req), req.body, req.identity.id)));
router.put('/sections/:id', async (req, res) => res.json(await domain().updateSection(await database(req), req.params.id, req.body, req.identity.id)));
router.post('/subcategories', async (req, res) => res.status(201).json(await domain().createSubcategory(await database(req), req.body, req.identity.id)));
router.put('/subcategories/:id', async (req, res) => res.json(await domain().updateSubcategory(await database(req), req.params.id, req.body, req.identity.id)));
router.delete('/subcategories/:id', async (req, res) => res.json(await domain().archiveSubcategory(await database(req), req.params.id, req.identity.id)));
router.put('/order', async (req, res) => res.json(await domain().orderTaxonomy(await database(req), req.body, req.identity.id)));
router.post('/images/remove', async (req, res) => res.json(await domain().removeTaxonomyImage(await database(req), req.body, req.identity.id)));
router.post('/products', async (req, res) => res.json(await domain().assignSubcategory(await database(req), req.body, req.identity.id)));
router.put('/seo', async (req, res) => res.json(await domain().updateTaxonomySeo(await database(req), req.body, req.identity.id)));
router.post('/move', async (req, res) => res.json(await domain().moveProducts(await database(req), req.body, req.identity.id)));
router.post('/move/undo', async (req, res) => res.json(await domain().undoProductMove(await database(req), req.body, req.identity.id)));
router.post('/placements', async (req, res) => res.json(await domain().editPlacements(await database(req), req.body, req.identity.id)));

module.exports = router;
