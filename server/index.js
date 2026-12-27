import { createApp } from './app.js';

const port = Number(process.env.PORT || 3001);
const { app } = createApp();

const server = app.listen(port, '0.0.0.0', () => {
  console.log(`[五色衣橱] API 服务已启动：http://localhost:${port}`);
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
