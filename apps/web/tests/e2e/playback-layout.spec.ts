import {expect, test} from '@playwright/test';

for (const engineering of [false,true]) {
  test(`location bars stay clear of playback in ${engineering?'Engineering':'public demo'}`,async({page})=>{
    test.skip(engineering&&process.env.SKENALOKA_TEST_ENGINEERING!=='1','Engineering mode required');
    const button=(name:string)=>page.getByRole('button',{name,exact:true});
    await page.goto('/#gudang');
    if(engineering){
      await button('Demo Mode').click();
      await button('Engineering').click();
      await page.getByRole('link',{name:'3D Warehouse'}).click();
    }
    await button('Fokus ke picker').click();
    await page.getByLabel('Kecepatan replay').selectOption('120');
    await page.getByRole('slider',{name:'Posisi waktu replay'}).press('End');
    const bars=page.locator('.unit-chart button');
    await expect(bars).toHaveText(['7','3','8','6']);
    const check=async(width:number,height:number)=>{
      await page.setViewportSize({width,height});
      const chart=await page.locator('.unit-chart').boundingBox();
      const player=await page.locator('.transport').boundingBox();
      const side=await page.locator('.sidebar').boundingBox();
      if(!chart||!player||!side)throw Error('Missing focused controls');
      const separation=Math.max(player.x-chart.x-chart.width,player.y-chart.y-chart.height);
      expect(separation,'chart to player at '+width).toBeGreaterThanOrEqual(10);
      expect(player.x).toBeGreaterThanOrEqual(0);
      expect(player.x+player.width).toBeLessThanOrEqual(side.x-10);
      expect(player.y+player.height).toBeLessThanOrEqual(height);
      expect(await page.locator('.transport').evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
      await bars.last().click({trial:true});
    };
    for(const width of [1920,1536,1366,1280,1181,1180,1024,1001,1000,900,821])await check(width,768);
    await button('Settings').click();
    await expect(page.locator('.sidebar .drawer:visible')).toBeVisible();
    for(const width of [821,1001,1366,1536])await check(width,720);
    await button('Close panel').click();
    await button('Fokus ke rak').click();
    await check(1280,620);
    await button('Perbesar tampilan').click();
    await expect(page.locator('.unit-chart')).toBeHidden();
    await button('Kembalikan ukuran tampilan').click();
    await check(1366,768);
    await page.setViewportSize({width:390,height:844});
    await expect(page.locator('.unit-chart')).toBeHidden();
    await expect(page.locator('.transport')).toBeInViewport({ratio:1});
  });
}
