import {expect, test} from '@playwright/test';
import {resolve} from 'node:path';

test('portfolio sequence leads to the missing waves and the source data',async({page})=>{
  const calls:string[]=[];
  page.on('request',r=>{ if(new URL(r.url()).pathname.startsWith('/api/'))calls.push(r.url()) });
  await page.goto('/#galeri');
  await expect(page.locator('.zone-chapters button')).toHaveCount(5);
  await page.locator('.tour-sequence button').nth(1).click();
  const issue=page.getByRole('button',{name:/Periksa #89518/});
  await issue.click();
  await expect(page.locator('dialog[open] .order-issue')).toContainText('120 unit di 5 wave');
  await page.keyboard.press('Escape');
  await expect(issue).toBeFocused();
  await page.goto('/#data');
  await page.getByRole('button',{name:'Data Quality'}).click();
  await expect(page.locator('.inspector')).toContainText('1.616');
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByText('Unduh daftar verifikasi RC-01').click()]);
  expect(download.suggestedFilename()).toEqual('tinjauan-RC-01.csv');
  expect(calls).toEqual([]);
});

test('preflight compares costs, risk and field batches without history writes',async({page,request})=>{
  test.skip(process.env.SKENALOKA_TEST_ENGINEERING!=='1','Requires isolated engine');
  const before=await (await request.get('/api/v1/shifts')).json();
  await page.goto('/#simulasi/shift');
  await page.getByText('Bandingkan tenaga kerja dan biaya').click();
  await page.getByLabel(/Rupiah per picker/).fill('36000');
  await page.getByText('Bandingkan jumlah picker').click();
  await expect(page.locator('.study-row')).toHaveCount(4,{timeout:15000});
  await expect(page.locator('.study-row[data-best=true]')).toContainText('Rp');
  await page.getByText('Uji risiko keterlambatan').click();
  await page.getByText('Hitung risiko').click();
  await expect(page.locator('.risk-strip i')).toHaveCount(12,{timeout:22000});
  await page.getByText('Pakai parameter terlama').click();
  expect(await page.locator('.shift-lab .scenario-form').evaluate(e=>(e as HTMLFormElement).checkValidity())).toBe(true);
  await page.getByText('Impor CSV pilot',{exact:true}).click();
  await page.getByLabel('CSV pilot',{exact:true}).setInputFiles(resolve('public/demo/pilot.csv'));
  await expect(page.locator('.shift-lab')).toContainText('P001');
  await page.getByText('Validasi WMS · hingga staging').click();
  await page.getByLabel('Peristiwa WMS',{exact:true}).setInputFiles(resolve('public/demo/wms-synthetic.csv'));
  await page.getByText('Cocokkan peristiwa').click();
  await expect(page.getByText(/MAE validasi .*menjadi 2 dtk/)).toBeVisible();
  expect(await (await request.get('/api/v1/shifts')).json()).toEqual(before);
});

test('compact overview controls fit and remain keyboard accessible',async({page})=>{
  await page.goto('/#ringkasan');
  await page.emulateMedia({reducedMotion:'reduce'});
  for(const width of [390,1024,1366]){
    await page.setViewportSize({width,height:768});
    const menu=page.getByLabel('Pilih rak aktif');
    await menu.focus();
    await expect(menu).toBeFocused();
    const slider=page.getByRole('slider',{name:'Periksa volume'});
    await slider.press('End');
    await expect(page.locator('.volume-note')).toContainText('unit');
    const overflow=await page.locator('.dash-panel').evaluateAll(panels=>panels.filter(panel=>panel.scrollWidth>panel.clientWidth+2||panel.scrollHeight>panel.clientHeight+3).map(p=>p.querySelector('h2')?.textContent));
    expect(overflow).toEqual([]);
  }
});
