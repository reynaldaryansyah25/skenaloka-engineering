import {test,expect} from '@playwright/test';

test('the operations view and zone tour share a single recorded order',async({page})=>{
  test.slow(!!process.env.CI, 'Software WebGL resizes the warehouse at seven viewport sizes before the zone tour');
  const api:string[]=[];
  page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/api/'))api.push(r.url())});
  await page.goto('/#ringkasan');
  await expect(page.locator('.dash-wave')).toContainText('33785');
  await expect(page.locator('.dash-order')).toContainText('92053');
  await expect(page.locator('.dash-events')).toContainText('Dock 02');
  await page.getByLabel('Kelompokkan volume').selectOption('block');
  await expect(page.locator('.volume-note')).toContainText('per blok');
  for(const [width,height] of [[320,740],[390,844],[820,1024],[1024,768],[1280,720],[1366,768],[1920,1080]]){
    await page.setViewportSize({width,height});
    for(const item of ['.app-header','.dashboard','.dash-panel']){
      const overflow=await page.locator(item).evaluateAll(es=>es.some(e=>e.scrollWidth>e.clientWidth+2));
      expect(overflow,item+' at '+width).toBe(false);
    }
    if(width>=1200)expect(await page.locator('.dashboard').evaluate(e=>e.scrollHeight-e.clientHeight)).toBeLessThan(3);
    await expect(page.locator('.dash-start')).toBeInViewport({ratio:1});
  }
  await expect(page.locator('.dash-twin canvas')).toBeVisible();
  await page.getByRole('button',{name:'Denah',exact:true}).click();
  await expect(page.locator('.spatial-hall')).toHaveAttribute('data-camera','top');
  await page.getByRole('button',{name:'Atur ulang kamera'}).click();
  await page.getByRole('button',{name:'Label zona'}).click();
  await expect(page.locator('.site-tag.pack-tag button')).toBeHidden();
  await page.getByRole('button',{name:'Label zona'}).click();
  await page.locator('.site-tag.pack-tag button').click();
  await expect(page.getByTestId('order-status')).toContainText('Kemas pesanan');
  await expect(page.locator('.journey-progress')).toContainText('4/4');
  await page.reload();
  await expect(page.getByTestId('order-status')).toContainText('Packing 1');
  await page.locator('.journey-chapters').getByText('Picking').click();
  await expect(page.getByTestId('order-status')).toContainText('O-18-22');
  await expect(page.locator('.route-inset')).toContainText('Rute picker');
  await page.getByRole('link',{name:'Guided Tour'}).click();
  await page.locator('.zone-card').filter({hasText:'Pengiriman'}).click();
  await expect(page.getByTestId('order-status')).toContainText('Dock 02');
  await page.getByRole('slider').press('End');
  await expect(page.getByTestId('order-status')).toContainText('Dikirim');
  expect(api).toEqual([]);
});

test('changing capacity invalidates ML and keeps the new shift on reload',async({page,request})=>{
  test.skip(process.env.SKENALOKA_TEST_ENGINEERING!=='1','Isolated database required');
  await page.goto('/');
  await page.getByRole('link',{name:'Simulation'}).click();
  await page.getByRole('button',{name:'Durasi picking · 42857'}).click();
  await expect(page.locator('.plan-check')).toContainText('10:16');
  await page.getByLabel('Unit per troli',{exact:true}).fill('12');
  await expect(page.locator('.plan-check')).toContainText('2 perjalanan');
  await expect(page.locator('.shift-estimate')).not.toContainText('10:16');
  await page.getByRole('button',{name:'Jalankan shift'}).click();
  await expect(page).toHaveURL(/#gudang\/shift\/.+/);
  const id=page.url().split('/').at(-1)!;
  const response=await request.get('/api/v1/shifts/'+id);
  const {summary,events}=await response.json();
  expect(summary.scenario.cart_capacity_units).toBe(12);
  expect(events.filter((e:{event_type:string})=>e.event_type==='TRIP_ASSIGNED')).toHaveLength(2);
  await page.reload();
  await expect(page.locator('.dock')).toHaveAttribute('data-run',id);
  await expect(page.getByRole('slider')).toHaveAttribute('max',String(summary.kpis.makespan_s));
  await page.getByRole('link',{name:'Overview'}).click();
  await expect(page.getByRole('slider',{name:'Waktu grafik'})).toHaveAttribute('max',String(summary.kpis.makespan_s));
  await expect(page).toHaveURL(new RegExp('/shift/'+id+'$'));
});

test('one overview follows the selected replay across navigation, report and reload',async({page})=>{
  await page.goto('/');
  await expect(page.locator('.dashboard')).toHaveCount(1);
  await page.getByLabel('Pilih replay').selectOption('shift');
  await expect(page.locator('.dash-count')).toContainText('72');
  await page.getByRole('button',{name:'Analisis lengkap'}).click();
  await expect(page.getByRole('heading',{name:'Picking Performance'})).toBeInViewport();
  await page.getByRole('button',{name:'Skenaloka · Home'}).click();
  await expect(page.locator('.site-heading')).toBeInViewport();
  await page.getByRole('link',{name:'Guided Tour'}).click();
  await page.getByRole('link',{name:'Overview',exact:true}).click();
  await expect(page).toHaveURL(/#ringkasan\/shift$/);
  await page.reload();
  await expect(page.locator('.dashboard')).toHaveCount(1);
  await expect(page.locator('.dash-count')).toContainText('72');
  await expect(page.locator('#run-details')).toHaveCount(1);
});

test('experiment layers and historical block demand reflect the source data',async({page})=>{
  await page.goto('/#eksperimen');
  await expect(page.locator('.map-track')).toHaveCount(3);
  await page.getByRole('button',{name:'Picker 02'}).click();
  await expect(page.locator('.map-track[opacity="1"]')).toHaveCount(1);
  await expect(page.locator('.map-reading')).toContainText('24 unit');
  await page.getByLabel('Strategi pada peta').selectOption('four');
  await expect(page.locator('.map-reading')).toContainText('3 dari 4 picker bergerak');
  await expect(page.locator('.map-track')).toHaveCount(3);
  await expect(page.locator('.map-reading')).toContainText('72 unit');
  await page.getByRole('link',{name:'Data Catalog'}).click();
  await page.locator('.block-index').getByText('A',{exact:true}).click();
  await expect(page.locator('.map-reading')).toContainText('Tanpa catatan picking');
  await page.locator('.block-index').getByText('I',{exact:true}).click();
  await expect(page.locator('.map-reading')).toContainText('24.565 unit');
});

test('the handoff label and playback follow the first scanned cart across two staging areas',async({page})=>{
  await page.goto('/#ringkasan/pesanan-lengkap');
  await expect(page.locator('.handoff-tag button')).toContainText('CC-13');
  const handoff=page.locator('.dash-events button').filter({hasText:'Serah terima'});
  await expect(handoff).toContainText('CC-13');
  await expect(handoff).toContainText('09:02');
  await handoff.click();
  await expect(page.getByRole('slider')).toHaveValue('542.4');
});
