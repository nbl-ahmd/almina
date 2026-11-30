import {test,expect,checkoutOrigin,productId,customer,reset} from './fixtures';

const complete={id:'shopper',email:'shopper@example.invalid',name:'Shopper',mobile:'0501234567'};

test('a recovered payment recipient never inherits this device’s old building or flat',async({page,request})=>{
 await reset(request);await page.goto(checkoutOrigin+'/cart');
 await page.evaluate(({productId,customer})=>{
  localStorage.setItem('almina.cart.v1',JSON.stringify([{id:productId,quantity:1}]));
  localStorage.setItem('almina.delivery-point.v1',JSON.stringify({latitude:25.79,longitude:55.94,emirate:'Ras al-Khaimah',city:'Old area',address:'Old street',building:'Old building',flat:'99',note:'Old note'}));
  sessionStorage.setItem('almina.checkout.draft.v1',JSON.stringify({...customer,buildingname:'',flatno:'',note:'',maplink:'',payment:'cash'}));
 },{productId,customer});
 await page.goto(checkoutOrigin+'/checkout');
 await expect(page.locator('[name=address]')).toHaveValue(customer.address);
 await expect(page.locator('[name=buildingname]')).toHaveValue('');
 await expect(page.locator('[name=flatno]')).toHaveValue('');
 await page.waitForTimeout(1200); // The old deferred saved-point fill ran for up to one second.
 await expect(page.locator('[name=flatno]')).toHaveValue('');
 await expect(page.locator('[name=note]')).toHaveValue('');
});

test('closed or superseded address responses cannot reveal a previous address list',async({page})=>{
 await page.context().addCookies([{name:'almina_customer',value:'a'.repeat(43),url:checkoutOrigin}]);
 let release:(()=>void)|undefined,count=0;
 await page.route('**/api/customer/addresses',async route=>{
  count++;if(count===1){await new Promise<void>(resolve=>{release=resolve;});await route.fulfill({json:{data:[{id:'previous',label:'Previous shopper',city:'Private area',address:'Previous private address',emirate:'Ras al-Khaimah',coordinates:{latitude:25.79,longitude:55.94}}]}});}else await route.fulfill({status:401,json:{error:{code:'UNAUTHORIZED'}}});
 });
 await page.goto(checkoutOrigin+'/');
 await page.getByRole('button',{name:'Choose delivery area',exact:true}).click();
 const sheet=page.getByRole('dialog',{name:'Where are we delivering?'});
 await expect.poll(()=>Boolean(release)).toBe(true);
 await sheet.getByRole('button',{name:'Close delivery area',exact:true}).click();
 await page.getByRole('button',{name:'Choose delivery area',exact:true}).click();await expect.poll(()=>count).toBe(2);
 release!();await page.waitForTimeout(250);
 await expect(sheet.getByText('Previous private address')).toHaveCount(0);
});

test('checkout sign-in skips purchase history',async({page})=>{
 let orders=0;
 await page.route('**/api/customer/**',route=>{const action=new URL(route.request().url()).pathname.split('/').at(-1);if(action==='orders')orders++;return route.fulfill({status:action==='me'?200:503,json:action==='me'?{data:complete}:{error:{code:'SERVICE_UNAVAILABLE'}}});});
 await page.goto(checkoutOrigin+'/account?checkout=1');await expect(page).toHaveURL(checkoutOrigin+'/checkout');
 expect(orders).toBe(0);
});

test('email login reuses its verified identity instead of reading it twice',async({page})=>{
 let signedIn=false,me=0;
 await page.route('**/api/customer/**',route=>{
  const action=new URL(route.request().url()).pathname.split('/').at(-1);
  if(action==='options')return route.fulfill({json:{data:{googleClientId:null,emailEnabled:true}}});
  if(action==='me'){me++;return route.fulfill({status:signedIn?200:401,json:{data:signedIn?complete:null}});}
  if(action==='email')return route.fulfill({json:{data:{challenge:'a'.repeat(43)}}});
  if(action==='verify'){signedIn=true;return route.fulfill({json:{data:complete}});}
  if(action==='orders')return route.fulfill({json:{data:[]}});
  return route.fulfill({status:503,json:{error:{code:'SERVICE_UNAVAILABLE'}}});
 });
 await page.goto(checkoutOrigin+'/account');await page.getByLabel('Email address',{exact:true}).fill(complete.email);
 await page.getByRole('button',{name:'Continue with email',exact:true}).click();await page.getByLabel('Six-digit code',{exact:true}).fill('123456');
 await page.getByRole('button',{name:'Verify & sign in',exact:true}).click();await expect(page.getByRole('heading',{name:'Your Al Mina account'})).toBeVisible();expect(me).toBe(2);
});

test('closing search before the debounce avoids a suggestion request',async({page})=>{
 let calls=0;await page.route('**/api/search/suggest?**',route=>{calls++;return route.fulfill({json:{products:[],categories:[]}});});
 await page.goto('/');const input=page.getByRole('combobox',{name:'Search products'});await input.fill('cream');await input.press('Escape');
 await page.waitForTimeout(400);expect(calls).toBe(0);
 await input.press('ArrowDown');await expect.poll(()=>calls).toBe(1);
});

test('the legacy generic category icon does not override a real product photo',async({page,request})=>{
 const categories=await (await request.get('http://127.0.0.1:4711/api/category')).json();expect(categories[0].image).toBe('305dd291-e32e-4d7f-9abb-aae212c434a4.webp');
 await page.goto('/categories');const tile=page.locator('.category-tile').filter({hasText:'Skin Care'});await expect(tile.locator('img')).toBeVisible();await expect(tile.locator('img')).not.toHaveAttribute('src',/305dd291/);
});

test('unreadable pending checkout blocks a new order and preserves recovery data',async({page,request})=>{
 await reset(request);await page.goto(checkoutOrigin+'/cart');await page.evaluate(id=>{localStorage.setItem('almina.cart.v1',JSON.stringify([{id,quantity:1}]));sessionStorage.setItem('almina.checkout.pending.v1','unreadable previous checkout');},productId);
 await page.goto(checkoutOrigin+'/checkout');await expect(page.getByRole('heading',{name:'Check your previous order'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Review order',exact:true})).toHaveCount(0);
 await page.reload();await expect(page.getByRole('heading',{name:'Check your previous order'})).toBeVisible();
 expect(await page.evaluate(()=>sessionStorage.getItem('almina.checkout.pending.v1'))).toBe('unreadable previous checkout');
});

test('contact validation identifies and focuses the missing field without losing input',async({page})=>{
 let saved:unknown;
 await page.route('**/api/customer/**',route=>{const action=new URL(route.request().url()).pathname.split('/').at(-1);if(action==='me')return route.fulfill({json:{data:{...complete,name:'',mobile:''}}});if(action==='profile'){saved=route.request().postDataJSON();return route.fulfill({json:{data:saved}});}return route.fulfill({status:503,json:{error:{code:'SERVICE_UNAVAILABLE'}}});});
 await page.goto(checkoutOrigin+'/account');await page.getByLabel('Full name',{exact:true}).fill('   ');await page.getByLabel('Mobile number',{exact:true}).fill('bad');
 await page.getByRole('button',{name:'Save and continue',exact:true}).click();await expect(page.getByLabel('Full name',{exact:true})).toBeFocused();await expect(page.getByText('Enter your full name.',{exact:true})).toBeVisible();
 await page.getByLabel('Full name',{exact:true}).fill('Shopper');await page.getByRole('button',{name:'Save and continue',exact:true}).click();await expect(page.getByLabel('Mobile number',{exact:true})).toBeFocused();
 await page.getByLabel('Mobile number',{exact:true}).fill('050 123 4567');await page.getByRole('button',{name:'Save and continue',exact:true}).click();await expect(page.getByRole('heading',{name:'Your Al Mina account'})).toBeVisible();expect(saved).toEqual({name:'Shopper',mobile:'0501234567'});
});

test('a slow account read does not drop saved building and flat details before the form mounts',async({page,request})=>{
 await reset(request);await page.context().addCookies([{name:'almina_customer',value:'a'.repeat(43),url:checkoutOrigin}]);
 await page.route('**/api/customer/me',async route=>{await new Promise(resolve=>setTimeout(resolve,1500));await route.fulfill({json:{data:complete}});});
 await page.route('**/api/customer/addresses',route=>route.fulfill({json:{data:[]}}));
 await page.goto(checkoutOrigin+'/cart');await page.evaluate(id=>{localStorage.setItem('almina.cart.v1',JSON.stringify([{id,quantity:1}]));localStorage.setItem('almina.delivery-point.v1',JSON.stringify({latitude:25.79,longitude:55.94,emirate:'Ras al-Khaimah',city:'Al Ghubb',address:'Saved street',building:'Villa Slow',flat:'42',note:'Side entrance'}));},productId);
 await page.goto(checkoutOrigin+'/checkout');await expect(page.locator('[name=buildingname]')).toHaveValue('Villa Slow');await expect(page.locator('[name=flatno]')).toHaveValue('42');await expect(page.locator('[name=note]')).toHaveValue('Side entrance');
});
