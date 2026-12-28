import {test,expect,reset,state,nextCheckoutPage,commerceOrigin,checkoutOrigin} from './fixtures';
test.beforeEach(async({request})=>{await reset(request);});
for(const width of [360,390,768,1440])test(`card payment and cash on delivery handle cancel at ${width}px`,async({page,request})=>{
  await page.setViewportSize({width,height:900});await nextCheckoutPage(page);
  const select=page.locator('input[name="payment"]');
  expect(await select.evaluateAll(nodes=>nodes.map(node=>(node as HTMLInputElement).value))).toEqual(['cash','stripe']);
  await expect(page.getByRole('radio',{name:/Cash on delivery/})).toBeVisible();
  await expect(page.getByRole('radio',{name:/Credit or debit card/})).toBeVisible();
  await expect(page.locator('main')).not.toContainText('Stripe');
  await page.getByRole('radio',{name:/Credit or debit card/}).check();
  await expect(page.getByText('Have a reward voucher?',{exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Continue to test payment'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  await page.screenshot({path:`outputs/stripe-test-2026-10-27/checkout-${width}.png`,fullPage:true});
  // External provider navigation is intercepted; this suite never contacts Stripe or uses card details.
  await page.route('https://checkout.stripe.com/**',route=>route.fulfill({contentType:'text/html',body:'<h1>Synthetic Stripe Checkout</h1>'}));
  await page.getByRole('button',{name:'Continue to test payment'}).click();
  await expect(page.getByRole('heading',{name:'Synthetic Stripe Checkout'})).toBeVisible();
  expect((await state(request)).stock).toBe(2);
  await page.goto(checkoutOrigin+'/checkout/stripe?result=cancelled');
  await expect(page.getByRole('heading',{name:'Payment not completed'})).toBeVisible();
  await expect(page.locator('main')).toContainText('your order has not been placed');
  await expect(page.locator('main')).not.toContainText('Test reference');
  await expect(page.getByRole('button',{name:'Try payment again'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Pay cash on delivery'})).toBeVisible();
  expect((await state(request)).stock).toBe(4);
  await page.reload();await expect(page.getByRole('heading',{name:'Payment not completed'})).toBeVisible();
  expect((await state(request)).stock).toBe(4);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  await page.screenshot({path:`outputs/stripe-test-2026-10-27/not-completed-${width}.png`,fullPage:true});
  // Trying again opens a new payment for the same saved details, reserving stock once.
  await page.getByRole('button',{name:'Try payment again'}).click();
  await expect(page.getByRole('heading',{name:'Synthetic Stripe Checkout'})).toBeVisible();
  expect((await state(request)).stock).toBe(2);
  await page.goto(checkoutOrigin+'/checkout/stripe?result=cancelled');
  await page.getByRole('button',{name:'Pay cash on delivery'}).click();
  await expect(page).toHaveURL(checkoutOrigin+'/checkout');
  // The details are filled in already; phones show the payment choice on the next step.
  await expect(page.locator('input[name="payment"][value="cash"]')).toBeChecked();
  await expect(page.locator('[name="name"]')).toHaveValue(/\S/);
  await expect(page.locator('[name="address"]')).toHaveValue(/\S/);
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('almina.cart.v1')!).length)).toBe(1);
  expect(await page.evaluate(()=>sessionStorage.getItem('almina.checkout.pending.v1'))).toBeNull();
});
test('Stripe return verifies server payment state and refund, preserves basket, and rejects absent recovery',async({page,request})=>{
  await nextCheckoutPage(page);await page.getByRole('radio',{name:/Credit or debit card/}).check();
  await page.route('https://checkout.stripe.com/**',route=>route.fulfill({contentType:'text/html',body:'<h1>Synthetic Stripe Checkout</h1>'}));
  await page.getByRole('button',{name:'Continue to test payment'}).click();await expect(page.getByRole('heading',{name:'Synthetic Stripe Checkout'})).toBeVisible();
  await page.goto(checkoutOrigin+'/checkout/stripe?result=returned');
  await expect(page.getByRole('heading',{name:'Waiting for payment confirmation'})).toBeVisible();
  await expect(page.getByRole('link',{name:'Return to the payment page'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Pay cash on delivery'})).toHaveCount(0);
  await request.post(commerceOrigin+'/__fixture/stripe-paid');
  await page.getByRole('button',{name:'Check payment status'}).click();
  await expect(page.getByRole('heading',{name:'Test payment successful'})).toBeVisible();
  expect((await state(request)).stock).toBe(2);
  await page.reload();await expect(page.getByRole('heading',{name:'Test payment successful'})).toBeVisible();
  await request.post(commerceOrigin+'/__fixture/stripe-refunded');await page.reload();
  await expect(page.getByRole('heading',{name:'Test payment refunded — stock released'})).toBeVisible();expect((await state(request)).stock).toBe(4);
  await page.evaluate(()=>sessionStorage.clear());await page.reload();await expect(page.locator('main [role="alert"]')).toContainText('could not verify');
});
test('Stripe gateway remains unavailable on the storefront where the feature is disabled',async({request})=>{
  expect((await request.post('http://127.0.0.1:4710/api/checkout/stripe/start',{data:{},headers:{Origin:'http://127.0.0.1:4710','X-CSRF-Protection':'1'}})).status()).toBe(404);
});

test('cash on delivery continues through the existing checkout path',async({page,request})=>{
  await nextCheckoutPage(page);await expect(page.getByRole('radio',{name:/Cash on delivery/})).toBeChecked();
  const submitted=page.waitForRequest(req=>req.method()==='POST'&&new URL(req.url()).pathname==='/api/checkout');
  await page.getByRole('button',{name:'Place order — AED 40.00',exact:true}).click();
  expect((await submitted).postDataJSON().customer.payment).toBe('cash');
  await expect(page.getByRole('heading',{name:'Order received'})).toBeVisible();expect((await state(request)).stock).toBe(2);
});
test('leaving the card page with Back shows an unfinished payment, and trying again reuses the same payment',async({page,request})=>{
  await nextCheckoutPage(page);await page.getByRole('radio',{name:/Credit or debit card/}).check();
  await page.route('https://checkout.stripe.com/**',route=>route.fulfill({contentType:'text/html',body:'<h1>Synthetic Stripe Checkout</h1>'}));
  await page.getByRole('button',{name:'Continue to test payment'}).click();await expect(page.getByRole('heading',{name:'Synthetic Stripe Checkout'})).toBeVisible();
  const originalUrl=page.url();await page.goBack();
  await expect(page).toHaveURL(/\/checkout\/stripe$/);
  await expect(page.getByRole('heading',{name:'Payment not completed'})).toBeVisible();
  await expect(page.getByRole('heading',{name:/Order (received|placed)/})).toHaveCount(0);
  // Opening checkout again leads back to the unfinished payment instead of a pending order.
  await page.goto(checkoutOrigin+'/checkout');await expect(page.getByRole('heading',{name:'Payment not completed'})).toBeVisible();
  // The same screen in Arabic.
  await page.goto(checkoutOrigin+'/checkout/stripe');await page.context().addCookies([{name:'almina_lang',value:'ar',url:checkoutOrigin}]);await page.reload();
  await expect(page.getByRole('heading',{name:'لم يكتمل الدفع'})).toBeVisible();
  await expect(page.getByRole('button',{name:'الدفع نقداً عند الاستلام'})).toBeVisible();
  await page.context().addCookies([{name:'almina_lang',value:'en',url:checkoutOrigin}]);await page.reload();
  await page.getByRole('button',{name:'Try payment again'}).click();await expect(page).toHaveURL(originalUrl);
  const result=await state(request);expect(result.orders).toHaveLength(1);expect(result.stock).toBe(2);expect(result.receipts).toBe(1);
});
test('choosing cash after an open card payment closes it first, then places one cash order',async({page,request})=>{
  await nextCheckoutPage(page);await page.getByRole('radio',{name:/Credit or debit card/}).check();
  await page.route('https://checkout.stripe.com/**',route=>route.fulfill({contentType:'text/html',body:'<h1>Synthetic Stripe Checkout</h1>'}));
  await page.getByRole('button',{name:'Continue to test payment'}).click();await expect(page.getByRole('heading',{name:'Synthetic Stripe Checkout'})).toBeVisible();
  await page.goBack();await expect(page.getByRole('heading',{name:'Payment not completed'})).toBeVisible();expect((await state(request)).stock).toBe(2);
  await page.getByRole('button',{name:'Pay cash on delivery'}).click();
  await expect(page).toHaveURL(checkoutOrigin+'/checkout');await expect(page.locator('input[name="payment"][value="cash"]')).toBeChecked();
  expect((await state(request)).stock).toBe(4);
  await page.getByRole('button',{name:'Review order',exact:true}).or(page.getByRole('button',{name:'Continue to payment',exact:true})).locator('visible=true').first().click();
  await page.getByRole('button',{name:'Place order — AED 40.00',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Order received'})).toBeVisible();
  const result=await state(request);expect(result.stock).toBe(2);expect(result.orders).toHaveLength(2);
});
test('a changed basket closes the old card payment before paying again',async({page,request})=>{
  await nextCheckoutPage(page);await page.getByRole('radio',{name:/Credit or debit card/}).check();
  await page.route('https://checkout.stripe.com/**',route=>route.fulfill({contentType:'text/html',body:'<h1>Synthetic Stripe Checkout</h1>'}));
  await page.getByRole('button',{name:'Continue to test payment'}).click();await expect(page.getByRole('heading',{name:'Synthetic Stripe Checkout'})).toBeVisible();
  await page.goBack();await expect(page.getByRole('heading',{name:'Payment not completed'})).toBeVisible();expect((await state(request)).stock).toBe(2);
  await page.evaluate(()=>localStorage.setItem('almina.cart.v1',JSON.stringify([{id:'bbbbbbbbbbbbbbbbbbbbbbbb',quantity:1}])));
  await page.getByRole('button',{name:'Try payment again'}).click();
  await expect(page).toHaveURL(checkoutOrigin+'/checkout');await expect(page.locator('input[name="payment"][value="stripe"]')).toBeChecked();
  expect((await state(request)).stock).toBe(4);
  expect(await page.evaluate(()=>sessionStorage.getItem('almina.checkout.pending.v1'))).toBeNull();
});
test('a payment that cannot be verified is never shown as failed or offered as cash',async({page})=>{
  await nextCheckoutPage(page);await page.getByRole('radio',{name:/Credit or debit card/}).check();
  await page.route('https://checkout.stripe.com/**',route=>route.fulfill({contentType:'text/html',body:'<h1>Synthetic Stripe Checkout</h1>'}));
  await page.getByRole('button',{name:'Continue to test payment'}).click();await expect(page.getByRole('heading',{name:'Synthetic Stripe Checkout'})).toBeVisible();
  await page.route('**/api/checkout/stripe/status',route=>route.fulfill({status:503,json:{error:{code:'SERVICE_UNAVAILABLE'}}}));
  await page.goto(checkoutOrigin+'/checkout/stripe?result=returned');
  await expect(page.getByRole('heading',{name:'We couldn’t confirm your payment yet'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Pay cash on delivery'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Try payment again'})).toHaveCount(0);
  await page.unroute('**/api/checkout/stripe/status');
  await page.getByRole('button',{name:'Check payment status'}).click();
  await expect(page.getByRole('heading',{name:'Waiting for payment confirmation'})).toBeVisible();
});
test('verified live receipt clears purchased quantities once and preserves later basket additions',async({page,request})=>{
  await nextCheckoutPage(page);await page.getByRole('radio',{name:/Credit or debit card/}).check();
  await page.route('https://checkout.stripe.com/**',route=>route.fulfill({contentType:'text/html',body:'<h1>Synthetic Stripe Checkout</h1>'}));
  await page.getByRole('button',{name:'Continue to test payment'}).click();await expect(page.getByRole('heading',{name:'Synthetic Stripe Checkout'})).toBeVisible();
  await request.post(commerceOrigin+'/__fixture/stripe-paid');
  // Exercise the live receipt branch with a synthetic, verified-server response. No live Stripe API calls.
  await page.route('**/api/checkout/stripe/status',async route=>{const response=await route.fetch();const body=await response.json();await route.fulfill({response,json:{...body,testMode:false}});});
  await page.goto(checkoutOrigin+'/checkout/stripe?result=returned');await expect(page.getByRole('heading',{name:'Payment received',exact:true})).toBeVisible();
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('almina.cart.v1')!))).toEqual([]);
  await page.evaluate(()=>localStorage.setItem('almina.cart.v1',JSON.stringify([{id:'bbbbbbbbbbbbbbbbbbbbbbbb',quantity:1}])));
  await page.reload();await expect(page.getByRole('heading',{name:'Payment received',exact:true})).toBeVisible();
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('almina.cart.v1')!))).toEqual([{id:'bbbbbbbbbbbbbbbbbbbbbbbb',quantity:1}]);
  // A confirmed payment never holds checkout back: the next order starts normally.
  const receiptUrl=page.url();await page.goto(checkoutOrigin+'/checkout?guest=1');
  await expect(page.locator('#checkout-details')).toBeVisible();
  await expect(page).toHaveURL(checkoutOrigin+'/checkout?guest=1');
  await page.goto(receiptUrl);await expect(page.getByRole('heading',{name:'Payment received',exact:true})).toBeVisible();
  await request.post(commerceOrigin+'/__fixture/stripe-refunded');await page.reload();await expect(page.getByRole('heading',{name:'Payment refunded',exact:true})).toBeVisible();
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('almina.cart.v1')!))).toEqual([{id:'bbbbbbbbbbbbbbbbbbbbbbbb',quantity:1}]);
});
test('Stripe authorization or rate-limit errors preserve the original payment key',async({page})=>{
  await nextCheckoutPage(page);await page.getByRole('radio',{name:/Credit or debit card/}).check();
  await page.route('**/api/checkout/stripe/start',route=>route.fulfill({status:403,json:{error:{code:'FORBIDDEN'}}}));
  await page.getByRole('button',{name:'Continue to test payment'}).click();
  await expect(page.locator('main [role="alert"]')).toBeVisible();
  const original=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('almina.checkout.pending.v1')!).idempotencyKey);
  await page.reload();await expect(page.getByRole('heading',{name:'Payment not completed'})).toBeVisible();
  expect(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('almina.checkout.pending.v1')!).idempotencyKey)).toBe(original);
  await page.unroute('**/api/checkout/stripe/start');
  await page.route('https://checkout.stripe.com/**',route=>route.fulfill({contentType:'text/html',body:'<h1>Synthetic Stripe Checkout</h1>'}));
  await page.getByRole('button',{name:'Try payment again'}).click();await expect(page.getByRole('heading',{name:'Synthetic Stripe Checkout'})).toBeVisible();
});

test('Leave at the door is offered with card payment only and is dropped when the shopper goes back to cash',async({page})=>{
  await nextCheckoutPage(page);const door=page.getByRole('button',{name:'Leave at the door',exact:true});
  await expect(page.getByRole('button',{name:'Don’t ring the bell',exact:true})).toBeVisible();await expect(door).toHaveCount(0);
  await page.getByRole('radio',{name:/Credit or debit card/}).check();await door.click();await expect(door).toHaveAttribute('aria-pressed','true');
  await page.getByRole('radio',{name:/Cash on delivery/}).check();await expect(door).toHaveCount(0);
  const submitted=page.waitForRequest(req=>req.method()==='POST'&&new URL(req.url()).pathname==='/api/checkout');
  await page.getByRole('button',{name:'Place order — AED 40.00',exact:true}).click();
  expect((await submitted).postDataJSON().customer.note).not.toContain('Leave at the door');
});
