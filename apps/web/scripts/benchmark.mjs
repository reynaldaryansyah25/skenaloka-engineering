import { chromium } from '@playwright/test';

const url = process.argv[2] || 'http://127.0.0.1:4173/';
const duration=Number(process.env.SKENALOKA_BENCH_MS||6000);
if(!Number.isFinite(duration)||duration<1000||duration>120000)throw Error('SKENALOKA_BENCH_MS must be 1000–120000');
const eco=process.env.SKENALOKA_BENCH_ECO==='1';
const order = process.env.SKENALOKA_BENCH_ORDER === '1';
const outbound = process.env.SKENALOKA_BENCH_OUTBOUND === '1';
const browser = await chromium.launch({
  executablePath: process.env.SKENALOKA_BROWSER_PATH,
  headless: process.env.SKENALOKA_BENCH_HEADED !== '1',
  args: ['--enable-webgl', '--enable-unsafe-swiftshader', '--force-high-performance-gpu'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await page.addInitScript(eco=>localStorage.setItem('skenaloka.eco',String(eco)),eco);
  await page.addInitScript(()=>{
    window.lostContexts=0;
    document.addEventListener('webglcontextlost',()=>window.lostContexts++,true);
  });
  await page.goto(url.includes('#')?url:url+'#gudang');
  const canvas = page.getByTestId('warehouse-viewport').locator('canvas');
  await canvas.waitFor({ state: 'visible' });
  await page.getByRole('button',{name:'Blok M',exact:true}).waitFor();
  const readyMs=await page.evaluate(()=>performance.now());
  const initialHeap=await page.evaluate(()=>performance.memory?.usedJSHeapSize);
  if (order) {
    await page.getByRole('button',{name:'Demo terpandu',exact:true}).click();
    await page.getByTestId('order-status').waitFor();
    await page.getByRole('button',{name:'Jeda replay',exact:true}).waitFor();
  } else if (outbound) {
    await page.getByRole('button', { name: 'Demo terpandu', exact: true }).click();
    await page.locator('.journey-chapters').getByRole('button', { name: 'Kemas' }).click();
    await page.getByTestId('order-status').getByText('Kemas pesanan').waitFor();
  } else if (process.env.SKENALOKA_BENCH_SHIFT === '1') {
    await page.getByRole('button',{name:'Tools',exact:true}).click();
    await page.getByRole('button',{name:'Wave Scenario'}).click();
    await page.getByRole('button',{name:/Shift multi-zona/}).click();
    await page.getByText('demo-shift-72').waitFor();
    await page.getByRole('button',{name:'Close panel'}).click();
  }
  if (!order && !outbound && process.env.SKENALOKA_BENCH_FOLLOW === '1') {
    await page.getByRole('button',{name:'Fokus ke picker',exact:true}).click();
  }
  if(!order)await page.getByRole('button', { name: 'Putar replay' }).click();
  if (process.env.SKENALOKA_BENCH_FULL_CANVAS === '1') {
    await page.addStyleTag({ content: '[data-testid="warehouse-viewport"] { position:fixed; inset:0; width:100vw; height:100vh; z-index:100; }' });
  }
  const report = await canvas.evaluate(async (element,duration) => {
    const gl = element.getContext('webgl2') ?? element.getContext('webgl');
    if (!gl) throw new Error('WebGL context unavailable');
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    await new Promise(resolve => setTimeout(resolve, 1500));
    const startTime=Number(document.querySelector('input[type=range]')?.value);
    // Count distinct browser frames with actual instanced warehouse submissions.
    // This does not measure scan-out or GPU completion.
    const draws = new Set();
    const draw = gl.drawElementsInstanced;
    gl.drawElementsInstanced = function(...args) {
      draws.add(document.timeline.currentTime);
      return draw.apply(this,args);
    };
    const frames = await new Promise(resolve => {
      const samples = [];
      let start;
      let previous;
      function tick(now) {
        start ??= now;
        if (previous !== undefined) samples.push(now - previous);
        previous = now;
        if (now - start < duration) requestAnimationFrame(tick);
        else resolve(samples);
      }
      requestAnimationFrame(tick);
    });
    gl.drawElementsInstanced = draw;
    const ordered = [...frames].sort((a, b) => a - b);
    const stamps=[...draws];
    const intervals=stamps.slice(1).map((t,i)=>t-stamps[i]).sort((a,b)=>a-b);
    const endTime=Number(document.querySelector('input[type=range]')?.value);
    if(draws.size<2||endTime<=startTime)throw Error('No active replay submissions');
    return {
      duration_ms:frames.reduce((sum,ms)=>sum+ms,0),startTime,endTime,
      p95_submission_gap_ms: intervals[Math.floor((intervals.length-1)*.95)],
      renderer, viewport: [window.innerWidth, window.innerHeight], canvas: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      frames: frames.length, submitted_frames: draws.size,
      submissions_per_second: 1000 * draws.size / frames.reduce((sum, ms) => sum + ms, 0),
      browser_raf_per_second: 1000 * frames.length / frames.reduce((sum, ms) => sum + ms, 0),
      p95_frame_ms: ordered[Math.floor((ordered.length - 1) * .95)],
    };
  },duration);
  report.ready_ms=Math.round(readyMs);
  report.context_losses=await page.evaluate(()=>window.lostContexts);
  const endHeap=await page.evaluate(()=>performance.memory?.usedJSHeapSize);
  report.heap_delta_bytes=initialHeap&&endHeap ? endHeap-initialHeap : null;
  if(report.context_losses)throw Error('WebGL context lost during replay');
  report.eco=eco;
  report.scene=order?'order':outbound?'outbound':process.env.SKENALOKA_BENCH_FOLLOW==='1'?'follow':process.env.SKENALOKA_BENCH_SHIFT==='1'?'shift':'overview';
  if (order||outbound) report.end_status = await page.getByTestId('order-status').innerText();
  console.log(JSON.stringify(report, null, 2));
  if (process.env.SKENALOKA_SCREENSHOT) await page.screenshot({ path: process.env.SKENALOKA_SCREENSHOT });
} finally {
  await browser.close();
}
