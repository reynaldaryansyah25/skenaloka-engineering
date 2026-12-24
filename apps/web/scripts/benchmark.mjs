import { chromium } from '@playwright/test';

const url = process.argv[2] || 'http://127.0.0.1:4173/';
const outbound = process.env.SKENALOKA_BENCH_OUTBOUND === '1';
const browser = await chromium.launch({
  executablePath: process.env.SKENALOKA_BROWSER_PATH,
  headless: process.env.SKENALOKA_BENCH_HEADED !== '1',
  args: ['--enable-webgl', '--enable-unsafe-swiftshader', '--force-high-performance-gpu'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await page.goto(url);
  const canvas = page.getByTestId('warehouse-viewport').locator('canvas');
  await canvas.waitFor({ state: 'visible' });
  await page.getByRole('button',{name:'Blok M',exact:true}).waitFor();
  if (outbound) {
    await page.getByRole('button', { name: 'Demo terpandu', exact: true }).click();
    await page.locator('.journey').getByRole('button', { name: /Kemas pesanan/ }).click();
    await page.getByTestId('order-status').getByText('Kemas pesanan').waitFor();
  } else if (process.env.SKENALOKA_BENCH_SHIFT === '1') {
    await page.getByRole('button',{name:'Skenario wave'}).click();
    await page.getByRole('button',{name:/Shift multi-zona/}).click();
    await page.getByText('demo-shift-72').waitFor();
    await page.getByRole('button',{name:'Tutup panel'}).click();
  }
  if (!outbound && process.env.SKENALOKA_BENCH_FOLLOW === '1') {
    await page.getByRole('button',{name:'Fokus ke picker',exact:true}).click();
  }
  await page.getByRole('button', { name: 'Putar replay' }).click();
  if (process.env.SKENALOKA_BENCH_FULL_CANVAS === '1') {
    await page.addStyleTag({ content: '[data-testid="warehouse-viewport"] { position:fixed; inset:0; width:100vw; height:100vh; z-index:100; }' });
  }
  const report = await canvas.evaluate(async (element) => {
    const gl = element.getContext('webgl2') ?? element.getContext('webgl');
    if (!gl) throw new Error('WebGL context unavailable');
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    await new Promise(resolve => setTimeout(resolve, 1500));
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
        if (now - start < 6000) requestAnimationFrame(tick);
        else resolve(samples);
      }
      requestAnimationFrame(tick);
    });
    gl.drawElementsInstanced = draw;
    const ordered = [...frames].sort((a, b) => a - b);
    return {
      renderer, viewport: [window.innerWidth, window.innerHeight], canvas: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      frames: frames.length, submitted_frames: draws.size,
      submissions_per_second: 1000 * draws.size / frames.reduce((sum, ms) => sum + ms, 0),
      browser_raf_per_second: 1000 * frames.length / frames.reduce((sum, ms) => sum + ms, 0),
      p95_frame_ms: ordered[Math.floor((ordered.length - 1) * .95)],
    };
  });
  if (outbound) report.end_status = await page.getByTestId('order-status').innerText();
  console.log(JSON.stringify(report, null, 2));
  if (process.env.SKENALOKA_SCREENSHOT) await page.screenshot({ path: process.env.SKENALOKA_SCREENSHOT });
} finally {
  await browser.close();
}
