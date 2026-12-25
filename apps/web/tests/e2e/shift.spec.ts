import { expect, test } from '@playwright/test';

test('public multi-zone replay and analytics need no API', async ({page})=>{
  const requests:string[]=[];
  page.on('request', r=>{if (new URL(r.url()).pathname.startsWith('/api/')) requests.push(r.url());});
  await page.goto('/#gudang');
  await page.getByRole('button',{name:'Tools',exact:true}).click();
  await page.getByRole('button',{name:'Wave Scenario'}).click();
  await page.getByRole('button',{name:/Shift multi-zona/}).click();
  await expect(page.getByText('demo-shift-72')).toBeVisible();
  await page.getByRole('button',{name:'Close panel'}).click();
  await page.getByRole('slider').press('End');
  await expect(page.getByTestId('replay-delivered')).toHaveText('72/72 unit diserahkan');
  await page.getByRole('button',{name:'Tools',exact:true}).click();
  await page.getByRole('button',{name:'Analytics'}).click();
  for(const name of ['Picking','Lalu lintas','Antrean']){
    const tool=page.getByRole('button',{name,exact:true});
    await tool.click();
    await expect(tool).toHaveAttribute('aria-pressed','true');
  }
  expect(requests).toEqual([]);
});

test('catalog, shift trials, assistant and WMS sample',async({page})=>{
  test.skip(process.env.SKENALOKA_TEST_ENGINEERING!=='1','Local engineering API required');
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/#gudang');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await button('Tools').click();
  await button('Shift Simulation').click();
  await button('Catalog').click();
  await expect(page.getByText('9.784 wave pesanan')).toBeVisible();
  await page.getByLabel('Cari wave').fill('33171');
  await expect(page.getByText('Kurang 3 unit')).toBeVisible();
  await button('Scenario').click();
  await button('Bandingkan strategi').click();
  await expect(page.getByText('Rekomendasi simulasi')).toBeVisible({timeout:15000});
  await page.locator('.trial[aria-pressed="true"]').first().click();
  await expect(page.getByRole('heading',{name:'Shift · 3 wave'})).toBeVisible();
  await button('Analisis shift').click();
  await button('Baca kondisi').click();
  await expect(page.getByText(/72\/72 unit diserahkan/)).toBeVisible();
  await button('Tools').click();
  await button('Shift Simulation').click();
  await button('Scenario').click();
  await page.getByText('Impor CSV pilot').click();
  await page.getByLabel('CSV pilot',{exact:true}).setInputFiles('public/demo/pilot.csv');
  await expect(page.getByText(/Ekspor WMS · 3 wave/)).toBeVisible();
  await button('Jalankan shift').click();
  await expect(page.getByRole('heading',{name:'Shift · 3 wave'})).toBeVisible();
  await page.getByRole('slider').press('End');
  await expect(page.getByTestId('replay-delivered')).toHaveText('28/28 unit diserahkan');
  expect(errors).toEqual([]);
});
