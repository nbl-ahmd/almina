import {test,expect,reset,commerceOrigin} from './fixtures';

for(const width of [360,390,768,1440])test(`filter panel supports responsive keyboard behavior at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:1000});
 await page.goto('/search?q=Daily&minPrice=5&maxPrice=25&sort=price-asc');
 const panel=page.locator('#catalog-filters'),trigger=page.getByRole('button',{name:'Filters',exact:true});
 if(width<900){await expect(trigger).toBeVisible();await trigger.press('Space');await expect(page.getByRole('dialog',{name:'Filters',exact:true})).toBeVisible();}
 else await expect(panel.locator(':scope > summary')).toBeHidden();
 const form=page.getByRole('search',{name:'Filter products',exact:true});await expect(form).toBeVisible();
 const lower=form.getByRole('spinbutton',{name:'From',exact:true}),upper=form.getByRole('spinbutton',{name:'To',exact:true});
 await expect(lower).toHaveValue('5');await expect(upper).toHaveValue('25');
 for(const field of [lower,upper]) await expect(field).toBeEditable();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await form.scrollIntoViewIfNeeded();
 await page.screenshot({path:test.info().outputPath(`filters-${width}.png`)});
 if(width<900){await page.keyboard.press('Escape');await expect(form).toBeHidden();await expect(trigger).toBeFocused();await trigger.press('Space');await expect(form).toBeVisible();}
});

test('price range rejects reversed bounds and applying filters preserves query, sort and hidden refinements',async({page})=>{
 await page.goto('/search?q=Daily&sort=price-asc&brand=Care&literal=true&form=cream');
 const form=page.getByRole('search',{name:'Filter products',exact:true}),lower=form.getByRole('spinbutton',{name:'From',exact:true}),upper=form.getByRole('spinbutton',{name:'To',exact:true});
 await lower.fill('20');await upper.fill('10');await form.getByRole('button',{name:'Apply filters',exact:true}).click();
 await expect(upper).toHaveAttribute('aria-invalid','true');expect(await upper.evaluate((element:HTMLInputElement)=>element.validationMessage)).toContain('maximum price');
 expect(new URL(page.url()).searchParams.has('minPrice')).toBe(false);
 await upper.fill('30');await expect(upper).not.toHaveAttribute('aria-invalid');await upper.press('Enter');
 await expect.poll(()=>new URL(page.url()).searchParams.get('minPrice')).toBe('20');
 const query=new URL(page.url()).searchParams;for(const [key,value]of Object.entries({q:'Daily',sort:'price-asc',brand:'Care',literal:'true',form:'cream',maxPrice:'30'}))expect(query.get(key)).toBe(value);
 await page.reload();await expect(lower).toHaveValue('20');await expect(upper).toHaveValue('30');
 await form.getByRole('link',{name:'Clear filters',exact:true}).click();await expect.poll(()=>new URL(page.url()).searchParams.has('q')).toBe(false);
});

test('Arabic filters keep price labels, decimal entry and inline validation readable',async({page,context})=>{
 await context.addCookies([{name:'almina_lang',value:'ar',url:test.info().project.use.baseURL!}]);
 await page.setViewportSize({width:390,height:1000});await page.goto('/search?q=Daily');
 await page.getByRole('button',{name:'الفلاتر',exact:true}).click();const form=page.getByRole('search',{name:'تصفية المنتجات',exact:true});
 const lower=form.getByRole('spinbutton',{name:'من',exact:true}),upper=form.getByRole('spinbutton',{name:'إلى',exact:true});
 await expect(lower).toHaveAttribute('placeholder','أدنى');await expect(upper).toHaveAttribute('placeholder','أقصى');
 await expect(page.locator('.storefront-shell')).toHaveAttribute('dir','rtl');
 await lower.fill('20');await upper.fill('10');await page.getByRole('dialog').getByRole('button',{name:'تطبيق الفلاتر',exact:true}).click();
 expect(await upper.evaluate((element:HTMLInputElement)=>element.validationMessage)).toContain('السعر');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:test.info().outputPath('filters-ar-390.png')});
});

test('a brand link on its own lists that brand only, not the whole catalogue',async({page,request})=>{
 await reset(request);
 await page.request.post(commerceOrigin+'/__fixture/products',{data:{products:[
  {name:'Calm Gentle Lotion',brand:'Calm',productType:'general',description:'Synthetic'},
  {name:'Calm Night Balm',brand:'Calm',productType:'general',description:'Synthetic'},
  {name:'Bright Day Gel',brand:'Bright',productType:'general',description:'Synthetic'}]}});
 await page.goto('http://127.0.0.1:4750/search?brand=Calm');
 const names=page.locator('.catalog-results a[aria-label^="View "]');
 await expect(names.first()).toBeVisible();
 const labels=[...new Set(await names.evaluateAll(links=>links.map(link=>link.getAttribute('aria-label'))))];
 expect(labels.sort()).toEqual(['View Calm Gentle Lotion','View Calm Night Balm']);
});
