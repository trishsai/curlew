import { createApp } from './src/server.mjs';

const port = Number(process.env.CURLEW_PORT) || 8787;
createApp().listen(port, '127.0.0.1', () => {
  console.log(`Curlew simulator: http://127.0.0.1:${port}  (this computer only)`);
});
