// To add a provider: export { id, label, needsKey, model(env), ask(options) } and list it here.
import { anthropic } from './anthropic.mjs';
import { mock } from './mock.mjs';
import { openai } from './openai.mjs';

export const providers = { mock, anthropic, openai };
