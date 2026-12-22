// What a person needs to know before choosing a provider. No secrets, no logic.
export const PROVIDERS = {
  mock: {
    label: 'Simulated reply', short: 'Simulated', local: true, paid: false,
    billing: 'Free. Runs in this page. No AI, no network.',
    goes: 'Nowhere. The reply is made on this device.',
  },
  ollama: {
    label: 'Ollama (local model)', short: 'Ollama', local: true, paid: false,
    billing: 'Free. Runs a model you installed, on your computer.',
    goes: 'To Ollama on your computer. It does not leave it.',
  },
  chatgpt: {
    label: 'ChatGPT plan', short: 'ChatGPT', local: false, paid: true,
    billing: 'Uses your ChatGPT Plus or Pro plan limits. Preview feature from OpenAI.',
    goes: 'To OpenAI, under your ChatGPT account.',
  },
  openai: {
    label: 'OpenAI API key', short: 'OpenAI', local: false, paid: true,
    billing: 'Billed per use to your OpenAI API account. A ChatGPT plan does not cover it.',
    goes: 'To OpenAI. Requests ask OpenAI not to store the response.',
  },
  anthropic: {
    label: 'Claude API key', short: 'Claude', local: false, paid: true,
    billing: 'Billed per use to your Claude Console account. A claude.ai plan does not cover it.',
    goes: 'To Anthropic, under your Console organization.',
  },
};

export const MODEL_NOTES = {
  'claude-haiku-5-5': 'Cheapest. From $0.10 in, $0.50 out per million tokens',
  'claude-sonnet-5-6': '$2 in, $10 out per million tokens',
  'claude-opus-5-5': '$4 in, $20 out per million tokens',
  'claude-opus-5-6': '$4 in, $20 out per million tokens',
  'gpt-6-luna': 'Cheapest. $0.10 in, $0.50 out per million tokens',
  'gpt-6.1-terra': '$1 in, $5 out per million tokens',
  'gpt-6.2-sol': '$2 in, $10 out per million tokens',
};
