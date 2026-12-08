const { Duplex } = require('node:stream');

// Exercise the Node HTTP parser and Express without binding a host port.
function request(server, path, { method = 'GET', headers = {}, body = '' } = {}) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const socket = new Duplex({
      read() {},
      write(chunk, _encoding, done) { chunks.push(Buffer.from(chunk)); done(); }
    });
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error(`No HTTP response for ${path}`));
    }, 5000);
    socket.remoteAddress = '127.0.0.1';
    socket.setTimeout = () => socket;
    socket.destroySoon = () => socket.end();
    socket.on('error', (error) => { clearTimeout(timer); reject(error); });
    socket.on('finish', () => {
      clearTimeout(timer);
      const message = Buffer.concat(chunks).toString();
      const boundary = message.indexOf('\r\n\r\n');
      const [status, ...fields] = message.slice(0, boundary).split('\r\n');
      const responseHeaders = new Headers(fields.map((field) => {
        const colon = field.indexOf(':');
        return [field.slice(0, colon), field.slice(colon + 1).trim()];
      }));
      resolve({ status: Number(status.split(' ')[1]), headers: responseHeaders, body: message.slice(boundary + 4) });
    });
    const fields = Object.entries(headers).map(([key, value]) => `${key}: ${value}\r\n`).join('');
    server.emit('connection', socket);
    socket.push(`${method} ${path} HTTP/1.0\r\nHost: localhost\r\nConnection: close\r\nContent-Length: ${Buffer.byteLength(body)}\r\n${fields}\r\n${body}`);
  });
}

module.exports = { request };
