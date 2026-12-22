// To add a provider: export { id, needsKey, models(env), defaultModel(env), ask(options), test(options) } and list it here.
import { anthropic } from './anthropic.mjs';
import { mock } from './mock.mjs';
import { ollama } from './ollama.mjs';
import { openai } from './openai.mjs';

export const providers = { mock, ollama, openai, anthropic };
