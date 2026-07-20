const WS = require('ws');
const ws = new WS('ws://localhost:8787/flux');
const collected = [];
const clientId = 'e2e_' + Date.now();
ws.on('open', () => {
  // 发送 open+prompt（demo-agent 会流式回复）
  ws.send(JSON.stringify({
    v: 1,
    session: clientId,
    msg: {
      protocol: 'flux-ui-stream.v1',
      stream: true,
      event: { kind: 'agent.event', name: 'user.message', payload: { text: '给我看销售看板' }, seq: 0, ts: new Date().toISOString() },
    },
  }));
});
ws.on('message', (raw) => {
  const frame = JSON.parse(raw.toString());
  const ev = frame?.msg?.event ?? frame?.event;
  if (ev) {
    collected.push(ev.kind + (ev.component ? '/' + ev.component : ''));
  }
});
setTimeout(() => {
  console.log('collected:', JSON.stringify(collected));
  ws.close();
  process.exit(collected.length > 0 ? 0 : 1);
}, 4000);
