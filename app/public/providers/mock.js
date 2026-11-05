// Offline stand-in. No AI, no network, no cost. It holds a small set of written answers and can do simple sums, so the
// whole path can be tried without a key. Answers depend only on the input, so tests can rely on them.
import { CurlewError } from '../core/errors.js';

const ANSWERS = [
  [/orange.*moon|moon.*orange/i, 'A low moon’s light crosses more air. Blue scatters away, leaving orange.'],
  [/curlew/i, 'A curlew is a shorebird with a long, down-curved bill. It probes mud for food.'],
  [/orangr/i, 'I read “orangr”. Did you mean orange? Fix the word and send it again.'],
  [/why.*sky.*blue|blue.*sky/i, 'Air scatters blue light more than red, so blue reaches you from every direction.'],
  [/boil.*egg|egg.*boil/i, 'From boiling: about 6 to 7 minutes for a soft yolk, 10 to 12 for a firm one.'],
  [/(rice.*water|water.*rice|cook.*rice)/i, 'For most white rice, use about one and a half to two cups of water per cup of rice.'],
  [/(steep|brew).*tea|green tea/i, 'Green tea: 2 to 3 minutes in water just off the boil. Black tea: 3 to 5 minutes.'],
  [/water.*boil|boiling point/i, 'Water boils at 100 °C, or 212 °F, at sea level. Higher up, it boils cooler.'],
  [/speed of light/i, 'Light travels 299,792,458 meters a second in a vacuum.'],
  [/speed of sound/i, 'About 343 meters a second in air at 20 °C, or around 767 miles an hour.'],
  [/(far|distance).*moon|moon.*(far|distance)/i, 'The moon is about 384,400 kilometers away on average, or 239,000 miles.'],
  [/(far|distance).*sun\b|sun\b.*(far|distance)/i, 'The sun is about 150 million kilometers away. Its light takes just over 8 minutes.'],
  [/how many planets|planets.*solar system/i, 'Eight: Mercury, Venus, Earth, Mars, Jupiter, Saturn, Uranus and Neptune.'],
  [/(tall|high|height).*everest|everest.*(tall|high|height)/i, 'Everest is 8,849 meters tall, or 29,032 feet.'],
  [/capital of france/i, 'Paris.'], [/capital of japan/i, 'Tokyo.'], [/capital of india/i, 'New Delhi.'],
  [/capital of canada/i, 'Ottawa.'], [/capital of australia/i, 'Canberra.'], [/capital of (north carolina|nc)\b/i, 'Raleigh.'],
  [/leap year/i, 'Years divisible by 4 are leap years, except centuries that aren’t divisible by 400.'],
  [/affect.*effect|effect.*affect/i, 'Affect is usually the verb, effect the noun: rain affects traffic, and delay is the effect.'],
  [/\bits\b.*it[’']s|it[’']s.*\bits\b/i, 'It’s means “it is” or “it has”. Its shows belonging, like his or her.'],
  [/fahrenheit.*celsius|celsius.*fahrenheit|convert temperature/i, 'Fahrenheit to Celsius: subtract 32, then multiply by 5/9.'],
  [/(who|what) are you|what can you (do|answer)|^\s*help\s*\??$/i, 'I’m the built-in simulator, not AI. I know a few facts, sums and unit conversions.'],
];

const show = (n) => Number(n.toPrecision(10)).toLocaleString('en-US', { maximumFractionDigits: 2 });
const UNITS = {
  mile: ['kilometer', 1.609344], kilometer: ['mile', 1 / 1.609344], foot: ['meter', 0.3048], meter: ['foot', 1 / 0.3048], inch: ['centimeter', 2.54], centimeter: ['inch', 1 / 2.54],
  pound: ['kilogram', 0.45359237], kilogram: ['pound', 1 / 0.45359237], ounce: ['gram', 28.349523125], gram: ['ounce', 1 / 28.349523125],
};
const NAMES = { mi: 'mile', miles: 'mile', km: 'kilometer', kms: 'kilometer', kilometers: 'kilometer', kilometres: 'kilometer', ft: 'foot', feet: 'foot', m: 'meter', meters: 'meter', metres: 'meter', inches: 'inch', cm: 'centimeter', centimeters: 'centimeter', lb: 'pound', lbs: 'pound', pounds: 'pound', kg: 'kilogram', kgs: 'kilogram', kilos: 'kilogram', kilograms: 'kilogram', oz: 'ounce', ounces: 'ounce', g: 'gram', grams: 'gram' };
const unit = (word = '') => (Object.hasOwn(UNITS, word) ? word : Object.hasOwn(NAMES, word) ? NAMES[word] : null);
const many = (n, name) => `${show(n)} ${n === 1 ? name : { foot: 'feet', inch: 'inches' }[name] ?? `${name}s`}`;

/** Sums, percentages and everyday unit conversions. Returns null when the question isn't one of those. */
function work(text) {
  const q = text.toLowerCase().replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/^\s*(what('|’)?s|what is|how much is|calculate|convert)\s+/, '').replace(/[?=\s]+$/, '').trim(), num = '(-?\\d+(?:\\.\\d+)?)';
  let m = q.match(new RegExp(`^${num}\\s*(?:%|percent) of \\$?${num}$`)); if (m) return `${show(m[1] * m[2] / 100)}.`;
  m = q.match(new RegExp(`^${num}\\s*(\\+|plus|-|−|minus|\\*|x|×|times|/|÷|divided by|over)\\s*${num}$`));
  if (m) {
    const a = +m[1], b = +m[3];
    if (/^(\/|÷|divided by|over)$/.test(m[2])) return b ? `${show(a / b)}.` : 'Nothing can be divided by zero.';
    return `${show(/^(\+|plus)$/.test(m[2]) ? a + b : /^(-|−|minus)$/.test(m[2]) ? a - b : a * b)}.`;
  }
  m = q.match(new RegExp(`^${num}\\s*(?:°|degrees?)?\\s*(f|c|fahrenheit|celsius)\\s+(?:to|in)\\s+(?:°|degrees?)?\\s*(f|c|fahrenheit|celsius)$`));
  if (m && m[2][0] !== m[3][0]) return m[2][0] === 'f' ? `${show((m[1] - 32) * 5 / 9)} °C.` : `${show(m[1] * 9 / 5 + 32)} °F.`;
  m = q.match(new RegExp(`^${num}\\s*([a-z]+)\\s+(?:to|in|into)\\s+([a-z]+)$`));
  const from = m && unit(m[2]), to = m && unit(m[3]); if (from && UNITS[from][0] === to) return `${many(+m[1], from)} is about ${many(m[1] * UNITS[from][1], to)}.`;
  return null;
}

export function reply(text, history = []) {
  const known = ANSWERS.find(([pattern]) => pattern.test(text));
  const body = known ? known[1] : work(text) ?? `The simulator doesn’t know “${text}”. It only holds a few facts and sums. Choose a real provider to ask anything.`;
  return history.length ? `Following up: ${body}` : body;
}

export const mock = {
  id: 'mock',
  needsKey: false,
  models: () => ['simulator'],
  defaultModel: () => 'simulator',
  async ask({ text, history = [], signal, delayMs = 700 }) {
    await new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(signal.reason);
      const timer = setTimeout(resolve, delayMs);
      signal?.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
    });
    if (/^simulate (an )?error/i.test(text)) throw new CurlewError('provider', 'This is a simulated failure. Retry, or edit the question.');
    return { answer: reply(text, history), model: 'simulator', truncated: false };
  },
};
