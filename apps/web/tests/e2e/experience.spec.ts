import {expect,test} from '@playwright/test';

test('home, gallery, stable case URL, back navigation and compact controls',async({page})=>{
  await page.goto('/');
  await expect(page.locator('.facts')).toContainText('32.634');
  await page.getByRole('button',{name:'Jelajahi gudang'}).click();
  await expect(page.getByTestId('warehouse-viewport')).toBeVisible();
  await expect(page.getByRole('heading',{name:'Warehouse Overview',exact:true})).toBeVisible();
  await page.getByRole('link',{name:'Guided Tour',exact:true}).click();
  await page.getByRole('link',{name:'Apakah transfer AGV lebih cepat?'}).click();
  await page.getByRole('button',{name:'Lihat semua langkah'}).click();
  await expect(page.locator('.journey')).toContainText('AGV-01');
  await page.reload();
  await page.getByRole('button',{name:'Lihat semua langkah'}).click();
  await expect(page.locator('.journey')).toContainText('AGV-01');
  await page.getByRole('button',{name:'Ringkas langkah'}).click();
  await page.setViewportSize({width:375,height:812});
  await page.locator('.tour-launch').click();
  await expect(page.locator('.journey')).toBeVisible();
  expect((await page.locator('.journey').boundingBox())!.height).toBeLessThan(412);
  await page.goBack();
  await expect(page.locator('.show-grid')).toBeVisible();
});

test('2D fallback supports picking replay',async({page})=>{
  await page.addInitScript(()=>{HTMLCanvasElement.prototype.getContext=new Proxy(HTMLCanvasElement.prototype.getContext,{
    apply(fn,canvas,args){return args[0]==='webgl2'?null:Reflect.apply(fn,canvas,args)}
  })});
  await page.goto('/#gudang/order');
  await expect(page.locator('.plan')).toBeVisible();
  await page.getByRole('slider').press('End');
  await expect(page.getByTestId('order-status')).toContainText('Dikirim');
});
