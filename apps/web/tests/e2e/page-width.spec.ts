import {expect, test, type Page} from '@playwright/test';

async function checkWidth(page:Page, route:string, ready:string, content:string) {
  await page.goto('/#'+route);
  await expect(page.locator(ready)).toBeVisible();
  await expect(page.locator('.page-title')).toBeVisible();
  for (const width of [1920, 2560, 1366, 1024, 768, 390, 320]) {
    await page.setViewportSize({width,height:900});
    const bounds=await page.locator('.page-scroll').evaluate((page,selector)=>{
      const region=page.getBoundingClientRect();
      const title=page.querySelector('.page-title')!.getBoundingClientRect();
      const cards=Array.from(document.querySelectorAll(selector),el=>el.getBoundingClientRect());
      const scroller=page.closest('.studio')??page;
      return {
        left:title.left-region.left,
        right:region.left+page.clientWidth-title.right,
        deltaLeft:Math.abs(title.left-Math.min(...cards.map(c=>c.left))),
        deltaRight:Math.abs(title.right-Math.max(...cards.map(c=>c.right))),
        overflow:scroller.scrollWidth-scroller.clientWidth,
      };
    },content);
    const info=route+' at '+width;
    expect(bounds.left,info).toBeGreaterThanOrEqual(8);
    expect(bounds.left,info).toBeLessThanOrEqual(16);
    expect(Math.abs(bounds.left-bounds.right),info).toBeLessThan(1);
    expect(Math.max(bounds.deltaLeft,bounds.deltaRight,bounds.overflow),info).toBeLessThan(1);
  }
}

test('details, gallery, experiments and data use the available width',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await checkWidth(page,'ringkasan/source','#run-details .detailed-grid','#run-details .kpis, .dashboard .spatial-hall, .dashboard .operations-rail');
  await checkWidth(page,'galeri','.zone-grid','.zone-grid');
  await checkWidth(page,'eksperimen','.case-grid','.case-grid');
  await checkWidth(page,'data','.demand','.demand, .page-body > .kpis');
});

test('both simulation forms align with the page title',async({page})=>{
  test.skip(process.env.SKENALOKA_TEST_ENGINEERING!=='1','Requires the engineering UI');
  await page.emulateMedia({reducedMotion:'reduce'});
  await checkWidth(page,'simulasi/shift','.plan-layout','.studio .lab:not([hidden]) .drawer');
  await checkWidth(page,'simulasi/wave','.engineering-panel .scenario-form','.studio .lab:not([hidden]) .drawer');
});
