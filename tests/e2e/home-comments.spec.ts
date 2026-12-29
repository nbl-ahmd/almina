import {test,expect} from './fixtures';
for(const width of [390,495,1508])test(`homepage review changes preserve shopping at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:795});await page.goto('/');
 const search=page.getByRole('search',{name:'Product search',exact:true});const submit=search.getByRole('button',{name:'Search',exact:true});
 await expect(submit).toBeVisible();
 // Drawn at 40px inside the field; a press 21px from its middle, up or down, still reaches it.
 expect(await submit.evaluate(button=>{const box=button.getBoundingClientRect(),x=box.left+box.width/2,y=box.top+box.height/2;return [-21,21].every(offset=>button.contains(document.elementFromPoint(x,y+offset)));})).toBe(true);
 const hero=page.locator('.home-hero');await expect(hero.getByRole('group',{name:'1 of 3',exact:true})).toBeVisible();
 const second=hero.getByRole('button',{name:'Show promotion 2',exact:true});await second.click();await expect(second).toHaveAttribute('aria-pressed','true');
 await expect(hero.getByRole('heading',{name:'Skincare essentials',exact:true})).toBeInViewport();
 const track=hero.locator('.campaign-track');await track.focus();await page.keyboard.press('End');await expect(hero.getByRole('button',{name:'Show promotion 3',exact:true})).toHaveAttribute('aria-pressed','true');
 // Choosing a slide stops the slides for good, so there is no separate pause button.
 await expect(hero.getByRole('button',{name:/pause|play/i})).toHaveCount(0);
 await expect(page.locator('.home-benefits')).toHaveCount(0);
 await expect(page.locator('.product-card .dirham-symbol').first()).toBeVisible();
 expect(await page.locator('.home-categories').evaluate(e=>getComputedStyle(e).scrollbarWidth)).toBe('none');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('Arabic hero uses native RTL scrolling and named controls',async({page})=>{
 await page.context().addCookies([{name:'almina_lang',value:'ar',url:'http://127.0.0.1:4710'}]);await page.setViewportSize({width:390,height:844});await page.goto('/');
 await expect(page.locator('.storefront-shell')).toHaveAttribute('dir','rtl');const hero=page.locator('.home-hero');
 await hero.locator('.campaign-track').focus();await page.keyboard.press('ArrowLeft');await expect(hero.locator('[data-slot=carousel-indicator]').nth(1)).toHaveAttribute('aria-pressed','true');
 await expect(hero.getByRole('heading',{name:'أساسيات العناية بالبشرة',exact:true})).toBeInViewport();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
