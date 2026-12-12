import { randomUUID } from 'node:crypto';
import { test,expect,reset,login,streamSettled,adminOrigin,commerceOrigin,productId,customer } from './fixtures';
test.beforeEach(async({request})=>{await reset(request);});
test('create a branch with login and areas in one step and receive its order without creating staff',async({page,request})=>{
 test.setTimeout(120000);
 await login(page);await page.goto(adminOrigin+'/admin/branches');await streamSettled(page);await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'Create branch',exact:true}).click();
 await page.getByLabel('Branch name',{exact:true}).fill('Synthetic Riverside');await expect(page.getByLabel('Store login',{exact:true})).toHaveValue('synthetic-riverside');await page.getByLabel('Password',{exact:true}).fill('synthetic-test-password');
 await page.getByLabel('Search areas').fill('Adhan');await page.getByRole('checkbox',{name:/Adhan/}).first().check();await expect(page.getByText('1 selected')).toBeVisible();
 for(const width of [360,390,768,1280]){await page.setViewportSize({width,height:900});await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();}
 await page.getByRole('button',{name:'Create branch',exact:true}).click();await expect(page.getByText('Branch and store login created.').first()).toBeVisible();
 const headers={origin:adminOrigin,'x-csrf-protection':'1'};const workspace=await (await page.request.get(adminOrigin+'/api/admin/auth/branches')).json();expect(workspace.routing.branches).toHaveLength(1);expect(workspace.logins).toHaveLength(1);expect(workspace.zones).toHaveLength(0);expect(workspace.routing.branches[0].enabled).toBe(true);expect(workspace.routing.branches[0].areaIds).toHaveLength(1);expect(JSON.stringify(workspace)).not.toContain('synthetic-test-password');
 expect(workspace.settings.active).toBe(false);expect((await page.request.put(adminOrigin+'/api/admin/auth/order-routing',{headers,data:{...workspace.routing,mode:'all',fallbackBranchId:workspace.routing.branches[0].id}})).ok()).toBeTruthy();
 for(const width of [390,1280]){await page.setViewportSize({width,height:900});await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));await page.screenshot({path:`.verification-results/branch-workspace-${width}.png`,fullPage:true});}
 const placed=await request.post(commerceOrigin+'/api/orders',{headers:{origin:commerceOrigin,'x-csrf-protection':'1'},data:{idempotencyKey:randomUUID(),items:[{productId,quantity:1}],customer:{...customer,city:'Any spelling',coordinates:{latitude:25.75,longitude:55.95}}}});expect(placed.ok(),await placed.text()).toBeTruthy();
 expect((await page.request.post(adminOrigin+'/api/admin/auth/logout',{headers})).ok()).toBeTruthy();await login(page,'synthetic-riverside','orders');await page.goto(adminOrigin+'/admin');await expect(page).toHaveURL(/\/admin\/orders\?status=pending/);await streamSettled(page);await expect(page.getByRole('navigation',{name:'Sections'}).getByRole('link',{name:'Email marketing'})).toHaveCount(0);await expect(page.getByRole('table',{name:'Orders',exact:true})).toContainText('Any spelling');expect((await page.request.get(adminOrigin+'/api/admin/auth/branches')).status()).toBe(403);await page.getByRole('link',{name:/^Open order/}).click();await page.getByRole('button',{name:'Confirm order',exact:true}).click();await page.getByRole('dialog').getByRole('textbox',{name:/Your name/}).fill('Test Person');await page.getByRole('dialog').getByRole('button',{name:'Confirm order',exact:true}).click();await expect(page.getByRole('button',{name:'Mark as packed',exact:true})).toBeVisible();
 const independent=await request.post(commerceOrigin+'/api/auth/login',{headers:{origin:commerceOrigin,'x-csrf-protection':'1'},data:{username:'synthetic-riverside',password:'synthetic-test-password'}});expect(independent.ok()).toBeTruthy();expect((await request.get(commerceOrigin+'/api/auth/me')).ok()).toBeTruthy();await page.request.post(adminOrigin+'/api/admin/auth/logout',{headers});await login(page);await page.goto(adminOrigin+'/admin/branches');await streamSettled(page);await page.getByRole('button',{name:'Change store login',exact:true}).click();await page.getByLabel('New password',{exact:true}).fill('synthetic-reset-password');await page.getByRole('button',{name:'Save store login',exact:true}).click();await expect(page.getByText('Store login saved.').first()).toBeVisible();expect((await request.get(commerceOrigin+'/api/auth/me')).status()).toBe(401);expect((await request.post(commerceOrigin+'/api/auth/login',{headers:{origin:commerceOrigin,'x-csrf-protection':'1'},data:{username:'synthetic-riverside',password:'synthetic-reset-password'}})).ok()).toBeTruthy();
});
test('manual login conflicts are caught before submission and a suggested login creates a separate branch',async({page})=>{
 await login(page);await page.goto(adminOrigin+'/admin/branches');await streamSettled(page);
 await page.getByRole('button',{name:'Create branch',exact:true}).click();await page.getByLabel('Branch name',{exact:true}).fill('Synthetic Waiting');await page.getByLabel('Store login',{exact:true}).fill('synthetic-waiting');await page.getByLabel('Password',{exact:true}).fill('synthetic-test-password');await page.getByRole('button',{name:'Create branch',exact:true}).click();await expect(page.getByText('Branch and store login created.').first()).toBeVisible();await expect(page.getByRole('button',{name:'Set location',exact:true})).toBeVisible();await page.getByRole('button',{name:'Set location',exact:true}).click();await expect(page.getByRole('button',{name:'Close map',exact:true})).toHaveAttribute('aria-expanded','true');
 await page.getByRole('button',{name:'Create branch',exact:true}).click();await page.getByLabel('Branch name',{exact:true}).fill('Synthetic Conflict');await page.getByLabel('Store login',{exact:true}).fill('synthetic-waiting');await page.getByLabel('Password',{exact:true}).fill('synthetic-test-password');
 await expect(page.getByText('Reserved by an existing account.',{exact:false})).toBeVisible();await expect(page.getByRole('button',{name:'Create branch',exact:true})).toBeDisabled();
 expect((await(await page.request.get(adminOrigin+'/api/admin/auth/branches')).json()).routing.branches).toHaveLength(1);
 await page.getByRole('button',{name:'Use synthetic-waiting-store',exact:true}).click();await expect(page.getByLabel('Store login',{exact:true})).toBeFocused();await page.getByRole('button',{name:'Create branch',exact:true}).click();await expect(page.getByText('Branch and store login created.').first()).toBeVisible();
 await expect.poll(async()=>(await(await page.request.get(adminOrigin+'/api/admin/auth/branches')).json()).routing.branches.length).toBe(2);const data=await(await page.request.get(adminOrigin+'/api/admin/auth/branches')).json();expect(data.logins).toHaveLength(2);expect(data.zones).toHaveLength(0);
});

test('a reserved legacy login gets a free generated name without changing branch name or account history',async({page})=>{
 await login(page);const headers={origin:adminOrigin,'x-csrf-protection':'1'};
 expect((await page.request.post(adminOrigin+'/api/admin/auth/signup',{headers,data:{name:'Synthetic legacy administrator',username:'almina',password:'synthetic-test-password',role:'admin',cities:[]}})).ok()).toBeTruthy();
 const users=await(await page.request.get(adminOrigin+'/api/admin/auth/users')).json(),legacy=users.find((user:{username:string})=>user.username==='almina');
 expect((await page.request.delete(adminOrigin+'/api/admin/auth/users/'+legacy._id,{headers})).ok()).toBeTruthy();
 await page.goto(adminOrigin+'/admin/branches');await streamSettled(page);await page.getByRole('button',{name:'Create branch',exact:true}).click();await page.getByLabel('Branch name',{exact:true}).fill('almina');await page.getByLabel('Password',{exact:true}).fill('synthetic-test-password');
 await expect(page.getByLabel('Store login',{exact:true})).toHaveValue('almina-store');await expect(page.getByText('Available for this store.',{exact:true})).toBeVisible();await expect(page.getByLabel('Branch name',{exact:true})).toHaveValue('almina');
 for(const width of [360,390,768,1280]){await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();if(width===390||width===1280)await page.screenshot({path:`.verification-results/branch-login-available-${width}.png`,fullPage:true});}
 await page.getByRole('button',{name:'Create branch',exact:true}).click();await expect(page.getByText('Branch and store login created.').first()).toBeVisible();
 expect((await(await page.request.get(adminOrigin+'/api/admin/auth/branches')).json()).logins[0].username).toBe('almina-store');
});

test('a login taken after the check keeps form details and can recover using the refreshed suggestion',async({page})=>{
 await login(page);const headers={origin:adminOrigin,'x-csrf-protection':'1'};await page.goto(adminOrigin+'/admin/branches');await streamSettled(page);await page.getByRole('button',{name:'Create branch',exact:true}).click();await page.getByLabel('Branch name',{exact:true}).fill('Synthetic Race Store');await page.getByLabel('Store login',{exact:true}).fill('synthetic-race');await page.getByLabel('Password',{exact:true}).fill('synthetic-test-password');await expect(page.getByText('Available for this store.',{exact:true})).toBeVisible();
 expect((await page.request.post(adminOrigin+'/api/admin/auth/signup',{headers,data:{name:'Synthetic competing account',username:'synthetic-race',password:'synthetic-other-password',role:'admin',cities:[]}})).ok()).toBeTruthy();
 await page.getByRole('button',{name:'Create branch',exact:true}).click();await expect(page.getByRole('alert').filter({hasText:'That login became unavailable.'})).toBeVisible();await expect(page.getByLabel('Password',{exact:true})).toHaveValue('synthetic-test-password');await expect(page.getByLabel('Branch name',{exact:true})).toHaveValue('Synthetic Race Store');
 await page.getByRole('button',{name:'Use synthetic-race-store',exact:true}).click();await page.getByRole('button',{name:'Create branch',exact:true}).click();await expect(page.getByText('Branch and store login created.').first()).toBeVisible();
});
test('public store listings select an existing branch and save through the protected gateway',async({page})=>{
 await login(page);const id=randomUUID(),headers={origin:adminOrigin,'x-csrf-protection':'1'};
 expect((await page.request.post(adminOrigin+'/api/admin/auth/branches',{headers,data:{revision:0,branch:{id,name:'Synthetic Public Store',enabled:false,areaIds:[]},login:{username:'synthetic-public-store',password:'synthetic-test-password'}}})).ok()).toBeTruthy();
 await page.goto(adminOrigin+'/admin/branches');await streamSettled(page);
 await page.getByText('Public store finder & storewide delivery switches',{exact:true}).click();
 await page.getByRole('button',{name:'Load store finder settings',exact:true}).click();
 await page.getByRole('button',{name:'Add public listing',exact:true}).click();
 await page.getByRole('combobox',{name:'Store',exact:true}).selectOption(id);await page.getByLabel('Phone',{exact:true}).fill('+971500000000');
 await page.getByLabel('I have verified this branch’s details',{exact:true}).check();await page.getByLabel('Publish this directory publicly',{exact:true}).check();
 await page.getByRole('button',{name:'Save branch directory',exact:true}).click();await expect(page.getByText('Branch directory saved.').first()).toBeVisible();
 const directory=await(await page.request.get(adminOrigin+'/api/growth/admin/branches')).json();expect(directory.data.items[0].branchId).toBe(id);
 for(const width of [360,390,768,1280]){await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();}
 await page.goto(adminOrigin+'/admin/users');await streamSettled(page);await expect(page.getByRole('table',{name:'Branch store accounts',exact:true})).toContainText('Synthetic Public Store');
 for(const width of [390,1280]){await page.setViewportSize({width,height:900});await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));await page.screenshot({path:`.verification-results/operations-access-${width}.png`,fullPage:true});}
 await expect(page.getByRole('table',{name:'Legacy staff accounts',exact:true})).toContainText('broad access');
 await page.goto(adminOrigin+'/admin/notifications');await streamSettled(page);
 await expect(page.getByText('Background push is not configured on the order service.',{exact:false})).toBeVisible();
 await expect(page.getByRole('button',{name:'Enable on this device',exact:true})).toBeDisabled();await expect(page.getByRole('button',{name:'Disable on this device',exact:true})).toBeDisabled();
 for(const width of [390,1280]){await page.setViewportSize({width,height:900});await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();await page.screenshot({path:`.verification-results/operations-alerts-${width}.png`,fullPage:true});}
 await page.route('**/api/admin/orders/notification-settings',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Synthetic unavailable'})}));await page.reload();await streamSettled(page);await expect(page.getByRole('alert').filter({hasText:'Could not check notification delivery.'})).toHaveClass(/bg-bad-soft/);await page.setViewportSize({width:390,height:900});await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));await page.screenshot({path:'.verification-results/operations-alerts-390.png',fullPage:true});
});

test('staff notifications support personal reads, settings, tests and responsive layouts',async({page})=>{
 await login(page);await page.goto(adminOrigin+'/admin/notifications');await streamSettled(page);
 await expect(page.getByRole('heading',{name:'Activity inbox',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Send test notification',exact:true}).click();
 await expect(page.getByRole('link',{name:'Test notification',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Mark read: Test notification',exact:true}).click();
 await expect(page.getByRole('button',{name:'Mark unread: Test notification',exact:true})).toBeVisible();
 await page.reload();await streamSettled(page);await expect(page.getByRole('button',{name:'Mark unread: Test notification',exact:true})).toBeVisible();
 await page.getByRole('checkbox',{name:'Low and out-of-stock products',exact:true}).uncheck();await page.getByRole('button',{name:'Save preferences',exact:true}).click();await expect(page.getByText('Alert preferences saved.').first()).toBeVisible();
 await page.getByLabel('Low-stock threshold',{exact:true}).fill('7');await page.getByRole('button',{name:'Save threshold',exact:true}).click();await expect(page.getByText('Stock threshold saved.').first()).toBeVisible();
 await page.reload();await streamSettled(page);await expect(page.getByLabel('Low-stock threshold',{exact:true})).toHaveValue('7');await expect(page.getByRole('checkbox',{name:'Low and out-of-stock products',exact:true})).not.toBeChecked();
 for(const width of [320,390,768,1280]){await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();await page.screenshot({path:`.verification-results/notifications-${width}.png`,fullPage:true});}
 await expect(page.locator('link[rel=manifest]')).toHaveAttribute('href','/admin/manifest.webmanifest');
 const manifest=await page.request.get(adminOrigin+'/admin/manifest.webmanifest');expect(manifest.ok()).toBeTruthy();expect((await manifest.json()).scope).toBe('/admin');
});
test('notification sound is one-shot and never loops for old pending orders',async({page})=>{
 let fresh=false;
 await page.clock.install();
 await page.addInitScript(()=>{const violations:string[]=[];Object.assign(window,{__notificationCsp:violations});document.addEventListener('securitypolicyviolation',event=>{if(event.violatedDirective.startsWith('style-src'))violations.push(event.violatedDirective);});const state={count:0};Object.assign(window,{__notificationAudio:state});class AudioMock{state='running';currentTime=0;destination={};resume(){return Promise.resolve();}close(){return Promise.resolve();}createOscillator(){return {frequency:{value:0},connect(){},disconnect(){},type:'',start(){state.count++;},stop(){},onended:null};}createGain(){return {connect(){},disconnect(){},gain:{setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}}};}}Object.defineProperty(window,'AudioContext',{value:AudioMock});});
 await page.route('**/api/admin/orders/notifications',route=>{const now=new Date();return route.fulfill({json:{items:fresh?[{id:'aaaaaaaaaaaaaaaaaaaaaaab',kind:'order',title:'Order received',description:'Synthetic event',href:'/admin/orders',createdAt:now.toISOString(),resolved:false,read:false,announce:true}]:[],nextCursor:null,unread:fresh?1:0,hasMoreUnread:false,observedAt:now.toISOString()}});});
 await login(page);await page.getByRole('button',{name:'Turn order alarm on',exact:true}).click();await expect(page.getByRole('button',{name:'Turn order alarm off',exact:true})).toBeVisible();
 const sounds=()=>page.evaluate(()=>Reflect.get(window,'__notificationAudio').count);
 // Turning the alarm on plays one short confirmation chime (two beeps); old pending orders add nothing after that.
 await expect.poll(sounds).toBe(2);
 await page.clock.runFor(125000);
 expect(await sounds()).toBe(2);
 // A genuinely new order chimes exactly once when the live stream announces it (there is no alert timer any more), and never loops.
 fresh=true;await page.evaluate(()=>window.dispatchEvent(new Event('almina:notifications-changed')));await page.clock.runFor(1000);await expect.poll(sounds).toBe(4);
 await page.clock.runFor(125000);expect(await sounds()).toBe(4);expect(await page.evaluate(()=>Reflect.get(window,'__notificationCsp'))).toEqual([]);
});
