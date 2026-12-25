import {expect,test} from '@playwright/test';

test('order 92053 keeps its animated crew and exact event across a reverse seek',async({page})=>{
  test.slow(!!process.env.CI, 'Software WebGL renders the animated crew at each of twelve seek positions');
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/api/'))errors.push(r.url())});
  const rig=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/picker.glb'));
  await page.goto('/#ringkasan/order');
  await page.locator('.pick-tag button').click();
  expect((await rig).ok()).toBe(true);
  const slider=page.getByRole('slider');
  const status=page.getByTestId('order-status');
  const steps=[
    [72.7,'Ambil barang'],[73.42,'Pindai barcode'],[131.9,'L-18-12'],
    [185,'Serah terima'],[191,'Transfer troli'],[217,'Konsolidasi'],[225,'Periksa isi'],
    [233,'Kemas pesanan'],[250,'Siap dimuat'],[257,'Muat ke truk'],
    [73.42,'Pindai barcode'],[185,'Serah terima'],
  ] as const;
  for(const [time,event] of steps){
    await slider.evaluate((node,t)=>{
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(node,String(t));
      node.dispatchEvent(new Event('input',{bubbles:true}));
    },time);
    await expect(status).toContainText(event);
    await expect(page.getByTestId('warehouse-viewport').locator('canvas')).toBeVisible();
  }
  await slider.press('End');
  await expect(status).toContainText('Dikirim');
  await expect(status).toContainText('4 unit');
  expect(errors).toEqual([]);
});
