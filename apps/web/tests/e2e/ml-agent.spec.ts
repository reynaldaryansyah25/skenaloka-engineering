import {expect,test} from '@playwright/test';

test('estimate follows compatible inputs and the saved trip, without preflight writes',async({page,request})=>{
  test.skip(process.env.SKENALOKA_TEST_ENGINEERING!=='1','Disposable database required');
  const before=await (await request.get('/api/v1/shifts')).json();
  await page.goto('/#inteligensi/lokal');
  const forecast=page.locator('.shift-estimate');
  await expect(forecast).toContainText('10:16');
  await expect(forecast).toContainText('21 unit');
  const picker=page.getByRole('spinbutton',{name:'Picker',exact:true});
  await picker.fill('2');
  await expect(forecast).not.toContainText('10:16');
  await expect(forecast).toContainText('satu picker');
  await picker.fill('1');
  await expect(forecast).toContainText('10:16');
  expect(await (await request.get('/api/v1/shifts')).json()).toEqual(before);
  await page.getByRole('button',{name:'Jalankan shift',exact:true}).click();
  await expect(page.locator('.ml-timing')).toContainText('10:16');
  await expect(page.locator('.ml-timing')).not.toContainText('selisih');
  await page.getByRole('slider').press('End');
  await expect(page.locator('.ml-timing')).toContainText('Selesai 10:53 · selisih 37,3');
  await page.reload();
  await expect(page.locator('.ml-timing')).toContainText('10:16');
});

test('order detail distinguishes absent waves and stock, then focuses the indicated bin',async({page})=>{
  await page.goto('/#ringkasan/automated');
  await page.getByRole('button',{name:'Telusuri #89518'}).click();
  const dialog=page.getByRole('dialog');
  await expect(dialog.locator('.order-issue')).toContainText('120 unit di 5 wave');
  await expect(dialog.locator('.order-issue')).not.toContainText('Stok kurang');
  await page.getByRole('button',{name:'Tutup rincian'}).click();
  await page.getByLabel('Pilih replay').selectOption('wave-lengkap');
  await expect(page.locator('.order-table')).toContainText('119 / 132');
  await page.getByRole('button',{name:'Telusuri #89518'}).click();
  await expect(dialog.locator('.order-issue')).toContainText('13 unit di dalam shift');
  await dialog.getByRole('button',{name:'Sorot rak H-06-13'}).click();
  await expect(page).toHaveURL(/#gudang\/wave-lengkap/);
  await expect(page.locator('.sidebar')).toContainText('H-06-13');
});

test('findings belong to the active run and do not leak to other samples',async({page})=>{
  await page.goto('/#ringkasan/automated');
  const card=page.locator('.findings');
  await expect(card).toContainText('120 unit di 5 wave');
  await expect(card).toContainText('6/6 pesanan terkirim');
  await page.getByLabel('Pilih replay').selectOption('picking-ml');
  await expect(card).toContainText('selisih 37,3 detik');
  await expect(card).toContainText('Pengiriman tidak diuji');
  await expect(card).not.toContainText('#89518');
  await expect(page.locator('.order-results')).toHaveCount(1);
  await expect(page.locator('.order-results')).not.toContainText('#89518');
  await page.getByLabel('Pilih replay').selectOption('baseline');
  await expect(card).toHaveCount(0);
  await expect(page.locator('.order-results')).toHaveCount(0);
});

test('recorded alternatives open the selected order in 3D without an API',async({page})=>{
  const calls:string[]=[];
  page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/api/'))calls.push(r.url())});
  await page.goto('/#ringkasan/automated');
  await page.locator('.findings').getByText('Lihat opsi solusi').click();
  await expect(page).toHaveURL(/#eksperimen\/pesanan$/);
  await page.getByRole('button',{name:'Lihat 12 eksperimen'}).click();
  const trials=page.locator('.ai-group button');
  await expect(trials).toHaveCount(12);
  const result=page.locator('.ai-selected');
  await trials.first().click();
  await result.getByText('Lacak pesanan di 3D').click();
  await expect(page.locator('.journey select')).toHaveValue('89518');
  await page.goBack();
  await expect(trials.first()).toHaveAttribute('aria-pressed','true');
  await trials.nth(4).click();
  await expect(result).toContainText('119 / 132');
  await result.locator('summary').click();
  await expect(result).toContainText('WH1BJI');
  await trials.nth(8).click();
  await result.getByText('Lacak pesanan di 3D').click();
  await expect(page.locator('.journey select')).toHaveValue('89518');
  await page.reload();
  await expect(page.locator('.journey select')).toHaveValue('89518');
  await page.getByRole('slider').press('End');
  await expect(page.getByTestId('order-status')).toContainText('Dikirim');
  await expect(page.locator('.journey')).toContainText('132/132');
  expect(calls).toEqual([]);
});

test('a private order keeps its reference and only runs after explicit action',async({page,request})=>{
  test.skip(process.env.SKENALOKA_TEST_ENGINEERING!=='1','Disposable database required');
  test.setTimeout(60000);
  const created=await request.post('/api/v1/shifts',{data:{
    waves:['33171','33172'],strategy:'two_opt',picker_count:3,cart_capacity_units:8,release_interval_s:0,
    stock_policy:'alternate',outbound_enabled:true,second_staging:true,packing_stop_s:400,transfer_mode:'agv'
  }});
  expect(created.ok()).toBeTruthy();
  const id=(await created.json()).summary.run_id;
  const history=async()=>await (await request.get('/api/v1/library/shifts')).json();
  const before=await history();
  await page.goto('/#ringkasan/shift/'+id);
  await page.locator('.findings').getByText('Uji solusi').click();
  await expect(page).toHaveURL('/#eksperimen/pesanan/'+id);
  await page.reload();
  const study=page.locator('.ai-study');
  await expect(study.getByRole('combobox',{name:'Pesanan',exact:true})).toHaveValue('89518');
  await expect(study).toContainText('120 unit di 5 wave');
  const consent=study.getByRole('checkbox');
  await expect(consent).not.toBeChecked();
  await consent.check();
  const run=study.getByText('Jalankan & simpan eksperimen');
  await expect(run).toBeEnabled();
  expect(await history()).toEqual(before);
  await run.click();
  await expect(page.locator('.ai-group button')).toHaveCount(12,{timeout:20000});
  await expect(page.locator('.ai-selected')).toContainText('132 / 132');
  const after=await history();
  expect(after.total).toBe(before.total+11);
  await study.getByText('Lacak pesanan di 3D').click();
  await expect(page.locator('.journey select')).toHaveValue('89518');
  await page.goBack();
  await expect(page.locator('.ai-group button')).toHaveCount(12);
  await expect(page.locator('.ai-selected')).toContainText('132 / 132');
  await study.getByRole('combobox',{name:'Pesanan',exact:true}).selectOption('89514');
  await expect(consent).not.toBeChecked();
  await expect(page.locator('.ai-group button')).toHaveCount(0);
  expect(await history()).toEqual(after);
});

test('gallery starts from a question and keeps model details outside playback',async({page})=>{
  const calls:string[]=[];
  page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/api/'))calls.push(r.url())});
  await page.goto('/#galeri');
  await expect(page.getByRole('navigation').getByRole('link')).toHaveText(['Overview','3D Warehouse','Guided Tour','Scenario Analysis','Simulation','Data Catalog']);
  await expect(page.getByRole('button',{name:'Asisten AI'})).toHaveCount(0);
  await page.getByRole('link',{name:/Berapa lama picking 24 unit/}).click();
  await expect(page.getByLabel('Scenario type')).toHaveValue('durasi');
  await expect(page.locator('.duration-study')).toContainText('37,3');
  await page.getByRole('button',{name:'Buka replay 3D'}).click();
  await expect(page.locator('.ml-timing')).toContainText('10:16');
  await expect(page.locator('.workspace')).not.toContainText('Ridge');
  await page.goBack();
  await expect(page.locator('.duration-study')).toBeVisible();
  await page.getByRole('link',{name:'Guided Tour',exact:true}).click();
  await page.getByRole('link',{name:/Mengapa pesanan #89518/}).click();
  await expect(page.getByLabel('Scenario type')).toHaveValue('pesanan');
  await expect(page.locator('.ai-study')).toContainText('120 unit di 5 wave');
  await page.goto('/#inteligensi');
  await expect(page).toHaveURL(/#eksperimen\/durasi$/);
  await expect(page.locator('.duration-study')).toContainText('Wave 42857');
  expect(calls).toEqual([]);
});

test('narrow layouts keep the selected result and estimate readable',async({page})=>{
  await page.setViewportSize({width:360,height:780});
  await page.goto('/#eksperimen/pesanan');
  await page.getByRole('button',{name:'Lihat 12 eksperimen'}).click();
  await page.locator('.ai-group button').nth(4).click();
  await expect(page.locator('.ai-selected')).toBeInViewport();
  await expect(page.locator('.ai-selected')).toContainText('119 / 132');
  for(const width of [320,375,820,821,1024,1440]){
    await page.setViewportSize({width,height:780});
    for(const area of ['.page-scroll','.app-header','.ai-results','.ai-selected']){
      expect(await page.locator(area).evaluate(n=>n.scrollWidth-n.clientWidth),area+' at '+width).toBeLessThan(3);
    }
  }
  await page.setViewportSize({width:375,height:812});
  await page.goto('/#gudang/picking-ml');
  await expect(page.locator('.phone-estimate')).toContainText('10:16');
  await page.getByRole('slider').press('End');
  await expect(page.locator('.phone-estimate')).toContainText('37,3');
});
