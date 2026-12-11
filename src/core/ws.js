// RFC6455 服务端子集：握手、帧编解码、掩码、分片、ping/pong、close。
//
// 为什么手写而不是引 ws：本包的分发形态是 `npx nx-rh`，运行时依赖只有 React；
// 交互通道只需要服务端必需的那一小部分协议（不支持压缩扩展），自己实现可以把
// 「帧长度 / 掩码 / 分片」这些容易出错的地方直接写成单测（见 tests/unit/ws.test.mjs）。
//
// 刻意不做的：permessage-deflate、客户端模式、二进制业务消息。
// 二进制帧只接受 ping/pong/close；数据帧统一按 UTF-8 文本处理（上层是 JSON）。
import crypto from 'node:crypto';

export const OPCODES = {
  CONTINUATION: 0x0,
  TEXT: 0x1,
  BINARY: 0x2,
  CLOSE: 0x8,
  PING: 0x9,
  PONG: 0xa,
};

// 单帧上限 64KB：交互帧是「向导画面」，不是文件流；超过即视为协议错误（1009）。
export const MAX_PAYLOAD = 64 * 1024;

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

export class WsProtocolError extends Error {
  constructor(message, code = 1002) {
    super(message);
    this.name = 'WsProtocolError';
    this.code = code;
  }
}

// 编码一个帧。mask=true 时生成随机掩码键——服务端→客户端不掩码，
// 客户端→服务端必须掩码，测试里靠它构造合法输入。
export function encodeFrame(opcode, data = Buffer.alloc(0), { fin = true, mask = false } = {}) {
  const payload = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');
  const len = payload.length;
  const head = [];
  head.push((fin ? 0x80 : 0x00) | (opcode & 0x0f));

  let lenBytes;
  if (len < 126) {
    head.push((mask ? 0x80 : 0) | len);
    lenBytes = Buffer.alloc(0);
  } else if (len < 65536) {
    head.push((mask ? 0x80 : 0) | 126);
    lenBytes = Buffer.alloc(2);
    lenBytes.writeUInt16BE(len, 0);
  } else {
    head.push((mask ? 0x80 : 0) | 127);
    lenBytes = Buffer.alloc(8);
    lenBytes.writeBigUInt64BE(BigInt(len), 0);
  }

  const headBuf = Buffer.concat([Buffer.from(head), lenBytes]);
  if (!mask) return Buffer.concat([headBuf, payload]);

  const key = crypto.randomBytes(4);
  const masked = Buffer.alloc(len);
  for (let i = 0; i < len; i++) masked[i] = payload[i] ^ key[i % 4];
  return Buffer.concat([headBuf, key, masked]);
}

// 增量解码器：push 任意切片，返回已完整的消息事件。
// 事件形状 { type: 'text'|'binary'|'ping'|'pong'|'close', payload, text?, code?, reason? }
export class FrameDecoder {
  constructor({ maxPayload = MAX_PAYLOAD } = {}) {
    this.maxPayload = maxPayload;
    this.buf = Buffer.alloc(0);
    this.fragment = null; // { opcode, chunks, size }
  }

  push(chunk) {
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk;
    const out = [];
    for (;;) {
      const evt = this._readOne();
      if (!evt) break;
      out.push(evt);
    }
    return out;
  }

  _readOne() {
    if (this.buf.length < 2) return null;
    const b0 = this.buf[0];
    const b1 = this.buf[1];
    if (b0 & 0x70) throw new WsProtocolError('不支持 RSV 扩展位');
    const fin = !!(b0 & 0x80);
    const opcode = b0 & 0x0f;
    const masked = !!(b1 & 0x80);
    if (!masked) throw new WsProtocolError('客户端帧必须使用掩码');

    let len = b1 & 0x7f;
    let offset = 2;
    if (len === 126) {
      if (this.buf.length < 4) return null;
      len = this.buf.readUInt16BE(2);
      offset = 4;
    } else if (len === 127) {
      if (this.buf.length < 10) return null;
      const big = this.buf.readBigUInt64BE(2);
      if (big > BigInt(Number.MAX_SAFE_INTEGER)) throw new WsProtocolError('帧长度非法', 1009);
      len = Number(big);
      offset = 10;
    }
    if (len > this.maxPayload) throw new WsProtocolError('帧超过上限', 1009);
    if (this.buf.length < offset + 4 + len) return null;

    const key = this.buf.subarray(offset, offset + 4);
    const payload = Buffer.alloc(len);
    for (let i = 0; i < len; i++) payload[i] = this.buf[offset + 4 + i] ^ key[i % 4];
    this.buf = this.buf.subarray(offset + 4 + len);

    const isControl = (opcode & 0x08) !== 0;
    if (isControl) {
      if (!fin) throw new WsProtocolError('控制帧不得分片');
      if (len > 125) throw new WsProtocolError('控制帧过长');
      if (opcode === OPCODES.CLOSE) {
        const code = len >= 2 ? payload.readUInt16BE(0) : 1005;
        const reason = len > 2 ? payload.subarray(2).toString('utf8') : '';
        return { type: 'close', payload, code, reason };
      }
      if (opcode === OPCODES.PING) return { type: 'ping', payload };
      if (opcode === OPCODES.PONG) return { type: 'pong', payload };
      throw new WsProtocolError('未知控制帧');
    }

    if (opcode === OPCODES.CONTINUATION) {
      if (!this.fragment) throw new WsProtocolError('没有可续接的分片');
      this.fragment.chunks.push(payload);
      this.fragment.size += len;
      if (this.fragment.size > this.maxPayload) throw new WsProtocolError('分片消息超过上限', 1009);
      if (!fin) return null;
      const full = Buffer.concat(this.fragment.chunks);
      const kind = this.fragment.opcode;
      this.fragment = null;
      return this._dataEvent(kind, full);
    }

    if (opcode !== OPCODES.TEXT && opcode !== OPCODES.BINARY) {
      throw new WsProtocolError('未知数据帧');
    }
    if (this.fragment) throw new WsProtocolError('分片未结束又收到新数据帧');
    if (!fin) {
      this.fragment = { opcode, chunks: [payload], size: len };
      return null;
    }
    return this._dataEvent(opcode, payload);
  }

  _dataEvent(opcode, payload) {
    if (opcode === OPCODES.TEXT) return { type: 'text', payload, text: payload.toString('utf8') };
    return { type: 'binary', payload };
  }
}

function closePayload(code, reason) {
  const r = Buffer.from(String(reason || ''), 'utf8').subarray(0, 123);
  const b = Buffer.alloc(2);
  b.writeUInt16BE(code, 0);
  return Buffer.concat([b, r]);
}

// 一条已升级的连接：发送、心跳、关闭。收到 ping 自动回 pong（协议要求）。
export class WsConnection {
  constructor(socket, { maxPayload = MAX_PAYLOAD } = {}) {
    this.socket = socket;
    this.decoder = new FrameDecoder({ maxPayload });
    this.closed = false;
    this.onmessage = null;
    this.onclose = null;
    this.onpong = null;
    this._closeSent = false;
    this._notified = false;

    socket.setNoDelay?.(true);
    socket.on('data', (chunk) => this._onData(chunk));
    socket.on('error', () => this._closed());
    socket.on('close', () => this._closed());
  }

  _onData(chunk) {
    let events;
    try {
      events = this.decoder.push(chunk);
    } catch (err) {
      this.close(err?.code || 1002, err?.message || '协议错误');
      return;
    }
    for (const evt of events) {
      if (this.closed) return;
      if (evt.type === 'text') this.onmessage?.(evt.text);
      else if (evt.type === 'ping') this._send(OPCODES.PONG, evt.payload);
      else if (evt.type === 'pong') this.onpong?.(evt.payload);
      else if (evt.type === 'close') this.close(evt.code === 1005 ? 1000 : evt.code, '');
      // 二进制业务消息：通道只承载 JSON 文本，忽略
    }
  }

  _send(opcode, payload) {
    if (this.socket.destroyed) return false;
    try {
      this.socket.write(encodeFrame(opcode, payload));
      return true;
    } catch {
      this._closed();
      return false;
    }
  }

  send(text) {
    return this._send(OPCODES.TEXT, Buffer.from(String(text), 'utf8'));
  }

  ping(payload = Buffer.alloc(0)) {
    return this._send(OPCODES.PING, payload);
  }

  close(code = 1000, reason = '') {
    if (this.closed) return;
    this.closed = true;
    if (!this._closeSent) {
      this._closeSent = true;
      this._send(OPCODES.CLOSE, closePayload(code, reason));
    }
    try {
      this.socket.end();
      const t = setTimeout(() => this.socket.destroy(), 200);
      t.unref?.();
    } catch {
      /* 已经断开 */
    }
    this._closed();
  }

  _closed() {
    if (this._notified) return;
    this._notified = true;
    this.closed = true;
    try { this.socket.destroy(); } catch { /* noop */ }
    this.onclose?.();
  }
}

function handshakeKey(req) {
  const key = req.headers['sec-websocket-key'];
  if (!key) return '';
  return crypto.createHash('sha1').update(key + GUID).digest('base64');
}

function writeHttp(socket, status, body) {
  const text = body || '';
  socket.write(
    `HTTP/1.1 ${status} ${status === 400 ? 'Bad Request' : 'Forbidden'}\r\n` +
      'connection: close\r\ncontent-type: text/plain; charset=utf-8\r\n' +
      `content-length: ${Buffer.byteLength(text)}\r\n\r\n${text}`
  );
  socket.destroy();
}

// 完成握手并返回连接。失败抛 WsProtocolError（调用方负责回 HTTP 错误并断开）。
export function acceptUpgrade(req, socket, head, opts) {
  if (String(req.headers.upgrade || '').toLowerCase() !== 'websocket') {
    throw new WsProtocolError('不是 websocket 升级请求', 400);
  }
  const accept = handshakeKey(req);
  if (!accept) throw new WsProtocolError('缺少 Sec-WebSocket-Key', 400);

  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );
  const conn = new WsConnection(socket, opts);
  if (head && head.length) conn._onData(head);
  return conn;
}

export { writeHttp as rejectUpgrade };
