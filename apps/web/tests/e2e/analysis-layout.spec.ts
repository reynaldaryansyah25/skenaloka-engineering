import { expect, test } from '@playwright/test';

test('analysis separates results, tools and chat while keeping the title inset',async({page,request})=>{
  test.skip(process.env.SKENALOKA_TEST_ENGINEERING!=='1','Requires the engineering UI');
  const id='00000000000000000000000000000001';
  const sample=await (await request.get('/demo/source.json')).json();
  sample.summary.run_id=id;
  await page.route('**/api/v1/shifts/'+id,route=>route.fulfill({json:sample}));
  await page.route('**/api/v1/status',route=>route.fulfill({json:{assistant_mode:'llm',assistant_provider:'Gemini'}}));
  await page.route('**/api/v1/runs',route=>route.fulfill({json:[]}));
  await page.route('**/api/v1/assistant',route=>route.fulfill({json:{
    mode:'llm',answer:'Jawaban uji',run_ids:[],evidence:[],
  }}));

  await page.goto('/#ringkasan/shift/'+id);
  await page.getByRole('button',{name:'Tanya hasil'}).click();
  const panel=page.locator('.analysis-drawer');
  const sidebar=page.locator('.sidebar');
  const button=(name:string)=>panel.getByRole('button',{name,exact:true});
  await expect(button('Hasil')).toHaveAttribute('aria-pressed','true');
  await expect(panel.locator('.analysis-metrics dd')).toHaveText(['72 / 72','743,2 dtk']);
  await expect(panel).toContainText('3 wave · 3 picker');
  await expect(panel).not.toContainText('Wave 3 wave');
  await expect(panel).toContainText('60 unit');
  await expect(panel.getByText(/80,6 detik/)).toHaveCount(1);
  await expect(button('Tinjau 00:48')).toBeVisible();
  await expect(panel.locator('textarea')).toBeHidden();
  await expect(button('Skenario')).toBeHidden();

  for(const [width,height] of [[1366,768],[1024,720],[390,844],[320,610]]) {
    await page.setViewportSize({width,height});
    await sidebar.evaluate(el=>el.scrollTo(0,0));
    const inset=await panel.locator('.drawer-title h2').evaluate(el=>{
      const heading=el.getBoundingClientRect();
      const title=el.closest('.drawer-title')!.getBoundingClientRect();
      return Math.min(heading.top-title.top,heading.left-title.left);
    });
    expect(inset).toBeGreaterThanOrEqual(16);
    expect(await sidebar.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
    await sidebar.evaluate(el=>el.scrollTo(0,el.scrollHeight));
    await expect(button('Close panel')).toBeInViewport({ratio:1});
  }
  await sidebar.evaluate(el=>el.scrollTo(0,0));
  await button('Tanya Gemini').click();
  await expect(panel.locator('.analysis-metrics')).toBeHidden();
  await expect(button('Investigasi shift')).toBeHidden();
  await panel.getByLabel('Pertanyaan',{exact:true}).fill('Berapa unit?');
  await button('Kirim pertanyaan').click();
  await expect(panel.locator('.assistant-answer')).toContainText('Jawaban uji');
  await button('Hasil').click();
  await expect(panel.locator('.assistant-answer')).toBeHidden();
  await expect(button('Investigasi shift')).toBeVisible();
  await button('Tanya Gemini').click();
  await expect(panel.locator('.assistant-answer')).toContainText('Jawaban uji');
  await button('Hasil').click();
  await panel.locator('.analysis-tools summary').click();
  await button('Skenario').click();
  await expect(page).toHaveURL(/#simulasi\/wave$/);
  await expect(page.getByRole('heading',{name:'1 · Pilih data'})).toBeInViewport();
});
