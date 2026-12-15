import { createServer } from 'node:http';
import crypto from 'node:crypto';
import type { Duplex } from 'node:stream';
import { CoopRoomManager, type CoopClientMessage } from './coop-room-manager.ts';

const PORT = Number(process.env['COOP_PORT'] ?? 8787);
const manager = new CoopRoomManager();
let nextPeerSeq = 1;

/** Zero-dependency RFC 6455 text frame encoder */
function encodeWsText(text: string): Buffer {
  const payload = Buffer.from(text, 'utf8');
  const len = payload.length;
  if (len < 126) {
    return Buffer.concat([Buffer.from([0x81, len]), payload]);
  }
  if (len < 65536) {
    const hdr = Buffer.alloc(4);
    hdr[0] = 0x81;
    hdr[1] = 126;
    hdr.writeUInt16BE(len, 2);
    return Buffer.concat([hdr, payload]);
  }
  const hdr = Buffer.alloc(10);
  hdr[0] = 0x81;
  hdr[1] = 127;
  hdr.writeBigUInt64BE(BigInt(len), 2);
  return Buffer.concat([hdr, payload]);
}

/** Minimal RFC 6455 client frame decoder for JSON control/snapshot messages */
function decodeWsFrames(buf: Buffer): { messages: string[]; remaining: Buffer; closed: boolean } {
  const messages: string[] = [];
  let offset = 0;
  let closed = false;

  while (offset + 2 <= buf.length) {
    const b0 = buf[offset]!;
    const b1 = buf[offset + 1]!;
    const opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let payloadLen = b1 & 0x7f;
    let cursor = offset + 2;

    if (payloadLen === 126) {
      if (cursor + 2 > buf.length) break;
      payloadLen = buf.readUInt16BE(cursor);
      cursor += 2;
    } else if (payloadLen === 127) {
      if (cursor + 8 > buf.length) break;
      payloadLen = Number(buf.readBigUInt64BE(cursor));
      cursor += 8;
    }

    const maskLen = masked ? 4 : 0;
    if (cursor + maskLen + payloadLen > buf.length) break;

    const maskKey = masked ? buf.subarray(cursor, cursor + 4) : null;
    cursor += maskLen;
    const data = Buffer.from(buf.subarray(cursor, cursor + payloadLen));
    if (maskKey) {
      for (let i = 0; i < data.length; i++) {
        data[i] = data[i]! ^ maskKey[i & 3]!;
      }
    }
    offset = cursor + payloadLen;

    if (opcode === 0x8) {
      closed = true;
      break;
    }
    if (opcode === 0x1) {
      messages.push(data.toString('utf8'));
    }
  }

  return { messages, remaining: buf.subarray(offset), closed };
}

const server = createServer((_req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ service: 'boss-one-wrap-coop', rooms: manager.getRoomCount() }));
});

server.on('upgrade', (req, socket: Duplex) => {
  const key = req.headers['sec-websocket-key'];
  if (!key) {
    socket.destroy();
    return;
  }
  const accept = crypto
    .createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64');

  socket.write(
    [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      '',
      '',
    ].join('\r\n'),
  );

  const peerId = `peer_${nextPeerSeq++}`;
  const send = (payload: string) => {
    if (!socket.destroyed) socket.write(encodeWsText(payload));
  };

  let carry = Buffer.alloc(0);
  socket.on('data', (chunk: Buffer) => {
    carry = Buffer.concat([carry, chunk]);
    const parsed = decodeWsFrames(carry);
    carry = Buffer.from(parsed.remaining);
    if (parsed.closed) {
      socket.end();
      return;
    }
    for (const rawStr of parsed.messages) {
      try {
        const msg = JSON.parse(rawStr) as CoopClientMessage;
        manager.handleMessage(peerId, send, msg);
      } catch {
        // Ignore invalid JSON frames
      }
    }
  });

  const cleanup = () => manager.leaveRoom(peerId);
  socket.on('close', cleanup);
  socket.on('error', cleanup);
});

server.listen(PORT, () => {
  console.log(`[BossOneWrap 2P Co-op Server] Listening on ws://localhost:${PORT}`);
});
