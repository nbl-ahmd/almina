import {test,expect,checkoutOrigin,productId,reset} from './fixtures';

for(const width of [360,390,768,1280])test(`product gallery fills its column and sign-in is centered at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto('/products/daily-care--PD0001');
 const gallery=page.locator('.gallery'),stage=page.locator('.gallery-stage');await expect(stage).toBeVisible();
 const frame=(await gallery.boundingBox())!,photo=(await stage.boundingBox())!;
 expect(Math.abs(frame.width-photo.width)).toBeLessThan(2);
 expect(Math.abs(frame.x-photo.x)).toBeLessThan(2);
 await expect(page.getByText('Free delivery in Ras Al Khaimah',{exact:true})).toBeVisible();
 await page.goto('/account');await expect(page.getByRole('heading',{name:'Welcome to Al Mina'})).toBeVisible();
 const card=page.locator('.customer-sign-in'),box=(await card.boundingBox())!;
 expect(Math.abs((box.x+box.width/2)-width/2)).toBeLessThan(2);
 expect(await card.evaluate(node=>parseFloat(getComputedStyle(node).borderTopLeftRadius))).toBeGreaterThan(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:test.info().outputPath(`account-${width}.png`)});
});

test('floating mobile cart leaves a visible gap above navigation',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/');
 await page.evaluate(id=>{localStorage.setItem('almina.cart.v1',JSON.stringify([{id,quantity:1}]));window.dispatchEvent(new Event('almina-cart-change'));},productId);
 const cart=page.locator('.qc-cart-bar');await expect(cart).toBeVisible();
 const box=(await cart.boundingBox())!,nav=(await page.locator('.mobile-nav').boundingBox())!;
 await expect.poll(async()=>{const current=(await cart.boundingBox())!;return nav.y-current.y-current.height;}).toBeGreaterThanOrEqual(12);expect(box.width).toBeLessThanOrEqual(342);
 const whatsapp=page.locator('.qc-whatsapp');expect(await whatsapp.evaluate(node=>getComputedStyle(node).backgroundColor)).toBe('rgb(37, 211, 102)');
 expect((await whatsapp.boundingBox())!.y+(await whatsapp.boundingBox())!.height).toBeLessThan(box.y);
 await page.screenshot({path:test.info().outputPath('floating-cart.png')});
});

test('category directory uses catalogue artwork when the category has no uploaded image',async({page})=>{
 await page.goto('/categories');const tile=page.locator('.category-tile').filter({hasText:'Skin Care'});
 await expect(tile.locator('img')).toBeVisible();await expect(tile.locator('svg')).toHaveCount(0);
});

test('checkout opens straight away for a guest, with sign-in offered and never required',async({page,request})=>{
 await reset(request);await page.goto(checkoutOrigin+'/cart');
 await page.evaluate(id=>localStorage.setItem('almina.cart.v1',JSON.stringify([{id,quantity:1}])),productId);
 await page.goto(checkoutOrigin+'/checkout');
 await expect(page.getByLabel('Name',{exact:true})).toBeVisible();await expect(page).toHaveURL(checkoutOrigin+'/checkout');
 await expect(page.getByLabel('Mobile number',{exact:true})).toBeVisible();await expect(page.getByLabel('Email',{exact:true})).toBeVisible();
 // The optional way to sign in comes back to checkout, and still offers ordering without an account.
 await page.locator('.checkout-signin').getByRole('link',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(/\/account\?checkout=1$/);
 await expect(page.getByRole('link',{name:'Back to checkout'})).toBeVisible();
 await page.getByRole('link',{name:'Checkout as a guest, no account needed'}).click();await expect(page).toHaveURL(checkoutOrigin+'/checkout?guest=1');
 await expect(page.getByLabel('Name',{exact:true})).toBeVisible();
});
