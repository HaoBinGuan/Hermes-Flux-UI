const { chromium } = require('/root/.openclaw/workspace/create/hermes-flux-ui/node_modules/@playwright/test');
(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/cloakbrowser/chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage();
  const wsFrames = [];
  page.on('websocket', (ws) => {
    console.log('WS opened:', ws.url());
    ws.on('framesent', (f) => wsFrames.push('SENT: ' + String(f.payload).slice(0, 100)));
    ws.on('framereceived', (f) => wsFrames.push('RECV: ' + String(f.payload).slice(0, 100)));
    ws.on('close', () => console.log('WS closed:', ws.url()));
  });
  page.on('console', (msg) => console.log('BROWSER:', msg.type(), msg.text()));
  page.on('pageerror', (e) => console.log('PAGE ERROR:', e.message));
  await page.goto('http://localhost:5173/');
  await page.fill('[data-testid="chat-input"]', '给我看销售看板');
  await page.click('[data-testid="chat-send"]');
  await page.waitForTimeout(5000);
  console.log('\n--- WS frames ---');
  wsFrames.slice(0, 20).forEach((f) => console.log(f));
  console.log('\n--- HTML ---');
  const html = await page.locator('body').innerHTML();
  console.log(html.slice(0, 800));
  await browser.close();
})();
