// RFC6455 帧编解码回归：掩码、分片、控制帧、长度边界。
// 这些是「手写 WS」唯一值得逐字节钉住的地方——出错的表现是协议层断连，
// 业务层完全看不到原因。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeFrame, FrameDecoder, OPCODES, WsProtocolError } from '../../src/core/ws.js';

const decoder = (opts) => new FrameDecoder(opts);

test('文本帧：带掩码编码后能原样解回', () => {
  const d = decoder();
  const evts = d.push(encodeFrame(OPCODES.TEXT, '你好 nx-rh', { mask: true }));
  assert.equal(evts.length, 1);
  assert.equal(evts[0].type, 'text');
  assert.equal(evts[0].text, '你好 nx-rh');
});

test('逐字节推送也能拼回完整帧（网络切片不丢数据）', () => {
  const d = decoder();
  const buf = encodeFrame(OPCODES.TEXT, JSON.stringify({ type: 'key', key: 'up' }), { mask: true });
  const got = [];
  for (const b of buf) got.push(...d.push(Buffer.from([b])));
  assert.equal(got.length, 1);
  assert.deepEqual(JSON.parse(got[0].text), { type: 'key', key: 'up' });
});

test('分片消息：TEXT(fin=0) + CONTINUATION(fin=1)', () => {
  const d = decoder();
  const first = encodeFrame(OPCODES.TEXT, '{"type":', { fin: false, mask: true });
  const second = encodeFrame(OPCODES.CONTINUATION, '"ping"}', { fin: true, mask: true });
  assert.equal(d.push(first).length, 0);
  const evts = d.push(second);
  assert.equal(evts.length, 1);
  assert.equal(evts[0].text, '{"type":"ping"}');
});

test('分片未结束又来新数据帧 → 协议错误', () => {
  const d = decoder();
  d.push(encodeFrame(OPCODES.TEXT, 'a', { fin: false, mask: true }));
  assert.throws(() => d.push(encodeFrame(OPCODES.TEXT, 'b', { mask: true })), (e) => e instanceof WsProtocolError && e.code === 1002);
});

test('ping / pong 控制帧可识别，close 带 code 与 reason', () => {
  const d = decoder();
  const ping = d.push(encodeFrame(OPCODES.PING, 'hb', { mask: true }));
  assert.equal(ping[0].type, 'ping');
  assert.equal(ping[0].payload.toString(), 'hb');

  const pong = d.push(encodeFrame(OPCODES.PONG, '', { mask: true }));
  assert.equal(pong[0].type, 'pong');

  const code = Buffer.alloc(2);
  code.writeUInt16BE(1001, 0);
  const close = d.push(encodeFrame(OPCODES.CLOSE, Buffer.concat([code, Buffer.from('bye')]), { mask: true }));
  assert.equal(close[0].type, 'close');
  assert.equal(close[0].code, 1001);
  assert.equal(close[0].reason, 'bye');
});

test('客户端帧没有掩码 → 1002；超长 → 1009', () => {
  assert.throws(
    () => decoder().push(encodeFrame(OPCODES.TEXT, 'x', { mask: false })),
    (e) => e instanceof WsProtocolError && e.code === 1002
  );
  assert.throws(
    () => decoder({ maxPayload: 4 }).push(encodeFrame(OPCODES.TEXT, '12345', { mask: true })),
    (e) => e instanceof WsProtocolError && e.code === 1009
  );
});

test('发送方向：126 / 127 两种扩展长度编码正确', () => {
  const small = encodeFrame(OPCODES.TEXT, 'x'.repeat(200));
  assert.equal(small[1] & 0x7f, 126);
  assert.equal(small.readUInt16BE(2), 200);

  const big = encodeFrame(OPCODES.TEXT, 'y'.repeat(70000));
  assert.equal(big[1] & 0x7f, 127);
  assert.equal(Number(big.readBigUInt64BE(2)), 70000);
});
