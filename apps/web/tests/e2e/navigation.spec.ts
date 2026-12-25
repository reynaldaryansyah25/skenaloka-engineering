import {expect, test} from '@playwright/test';

const sections = [
  ['ringkasan', 'Overview', 'Main Warehouse'],
  ['gudang', '3D Warehouse', '3D Warehouse'],
  ['galeri', 'Guided Tour', 'Warehouse Operations'],
  ['eksperimen', 'Scenario Analysis', 'Case Studies'],
  ['simulasi', 'Simulation', 'Shift Simulation'],
  ['data', 'Data Catalog', 'Data Catalog'],
] as const;

test('English navigation and page titles preserve existing bookmarks',async({page})=>{
  const header=page.locator('.app-header');
  const nav=header.getByRole('navigation',{name:'Main navigation'});
  for (const [path,label,title] of sections) {
    await page.goto('/#'+path);
    await expect(nav.locator('[aria-current=page]')).toHaveText(label);
    await expect(page).toHaveTitle(label+' · Skenaloka');
    const heading=path==='simulasi' ? /^(Shift Simulation|Simulation Demo)$/ : title;
    await expect(page.locator('h1:lang(en)')).toHaveText(heading);
    if (path==='ringkasan') await expect(page.locator('#run-details .page-title h2')).toHaveText('Picking Performance');
    if (path==='simulasi' && await page.locator('.studio').count()) {
      await page.getByRole('button',{name:'Single-Wave Simulation'}).click();
      await expect(page.locator('h1')).toHaveText('Single-Wave Simulation');
    }
  }
  await expect(header.locator('select')).toHaveCount(0);
  await expect(nav.getByRole('link')).toHaveText(sections.map(([,label])=>label));
  await page.evaluate(()=>document.fonts.ready);
  for (const width of [1920,1366,1321,1251,1241,1101,1024,821,390,320]) {
    await page.setViewportSize({width,height:780});
    expect(await header.evaluate(el=>el.scrollWidth-el.clientWidth),String(width)).toBeLessThanOrEqual(1);
  }
  await header.getByRole('button',{name:'Navigation menu'}).click();
  await nav.getByRole('link',{name:'Guided Tour'}).click();
  await expect(page).toHaveURL(/#galeri$/);
  await expect(nav).toBeHidden();
});
