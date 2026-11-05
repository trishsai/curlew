import { createChatGPT } from './src/chatgpt/auth.mjs';
import { createChatGPTProvider } from './src/providers/chatgpt.mjs';
import { providers as base } from './src/providers/index.mjs';
import { createRelay } from './src/relay/relay.mjs';
import { createApp } from './src/server.mjs';
import { configDir, createStore } from './src/store.mjs';

const store = createStore(configDir());
const chatgpt = createChatGPT({ store });
const { mock, ollama, openai, anthropic } = base;
const providers = { mock, ollama, chatgpt: createChatGPTProvider(chatgpt), openai, anthropic };

let relay = null;
if (process.env.CURLEW_RELAY === '1') {
  relay = createRelay({ store, providers });
  const port = Number(process.env.CURLEW_RELAY_PORT) || 8788;
  relay.server.listen(port, '127.0.0.1', () => {
    console.log(`Glasses relay: http://127.0.0.1:${port}  (providers: ${relay.providers.join(', ')})`);
    if (!process.env.CURLEW_PUBLIC_URL) console.log('Set CURLEW_PUBLIC_URL to your HTTPS tunnel address before pairing from another device.');
  });
}

const port = Number(process.env.CURLEW_PORT) || 8787;
createApp({ providers, chatgpt, relay }).listen(port, '127.0.0.1', () => {
  console.log(`Curlew: http://127.0.0.1:${port}  (this computer only)`);
});
