import {test,expect} from '@playwright/test';

test('guided playback separates current progress from completion and keeps keyboard focus',async({page})=>{
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await page.goto('/#gudang/order');
  await button('Camera').press('Enter');
  await button('Order').press('Escape');
  await expect(button('Camera')).toBeFocused();
  await button('Lihat semua langkah').click();
  await page.locator('.steps button').filter({hasText:'O-18-22'}).click();
  await expect(page.locator('.journey-progress')).toContainText('0/4');
  await expect(page.locator('.journey')).not.toContainText('4/4');
  await page.getByRole('slider').press('End');
  await button('Lihat hasil simulasi').click();
  await expect(page).toHaveURL(/#ringkasan\/order$/);
  await expect(page.locator('.result-lead')).toContainText('1 dari 1 pesanan dikirim');
  await button('Skenaloka · Home').click();
  await expect(button('Ikuti pesanan #92053')).toBeVisible();
  await expect(page.locator('.global-nav [aria-current]')).toHaveText('Overview');
});

test('exception first, accessible detail and responsive navigation',async({page})=>{
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await page.setViewportSize({width:390,height:844});
  await page.goto('/#ringkasan/automated');
  await expect(page.locator('.result-lead')).toContainText('120 unit di luar shift');
  await expect(page.locator('.order-table tbody tr').first()).toContainText('#89518');
  await button('Telusuri #89518').press('Enter');
  await expect(page.getByRole('dialog')).toContainText('33177');
  await page.keyboard.press('Escape');
  await expect(button('Telusuri #89518')).toBeFocused();
  await button('Lihat semua 6 pesanan').click();
  await expect(page.locator('.order-table tbody tr')).toHaveCount(6);
  await button('Navigation menu').click();
  await page.getByRole('link',{name:'Scenario Analysis'}).click();
  await expect(page.locator('.show-grid')).toHaveCount(0);
  await expect(page.locator('.compare-row')).toHaveCount(6);
  expect(await page.locator('.page-scroll').evaluate(n=>n.scrollHeight/n.clientHeight)).toBeLessThan(3);
});

test('a private replay retains its identity on reload and has a recovery path',async({page})=>{
  test.skip(process.env.SKENALOKA_TEST_ENGINEERING!=='1','Use an isolated database');
  await page.goto('/#eksperimen/shift');
  await page.getByRole('button',{name:'Uji gangguan & dua staging'}).click();
  await page.getByText('Kebijakan & gangguan',{exact:true}).click();
  await page.getByLabel('Bandingkan kebijakan').selectOption('transfer');
  await page.getByRole('button',{name:'Uji dua kebijakan'}).click();
  const trial=page.locator('.trial').first();
  await trial.click();
  await expect(page).toHaveURL(/#gudang\/shift\/.+/);
  const id=page.url().split('/').at(-1)!;
  await expect(page.locator('.run-link')).toContainText(id.slice(0,8));
  await page.goBack();
  await expect(page.locator('.trial')).toHaveCount(2);
  await trial.click();
  await expect(page).toHaveURL(new RegExp(id+'$'));
  await page.reload();
  await expect(page.locator('.run-link')).toContainText(id.slice(0,8));
  await page.getByRole('link',{name:'Overview'}).click();
  await expect(page).toHaveURL(new RegExp('#ringkasan/shift/'+id+'$'));
  await page.goto('/#gudang/shift/absent');
  await page.getByRole('button',{name:'Kembali ke riwayat'}).click();
  await expect(page.getByRole('heading',{name:'Riwayat shift'})).toBeVisible();
});
