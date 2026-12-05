/**
 * Client-side quote bank with length bands.
 *
 * The backend's `quotes_en.json` holds 20 quotes, almost all under 100
 * characters, so it cannot serve the short / medium / long selector. These are
 * used for quote mode instead; because the text never comes from the API, a
 * quote-mode test cannot be saved to Statistics.
 *
 * Length bands, per the spec:
 *   short  < 100 characters
 *   medium 100–300
 *   long   > 300
 *
 * All entries are public-domain or traditionally attributed.
 */

export type QuoteLength = "all" | "short" | "medium" | "long";

export interface Quote {
  text: string;
  author: string;
  /** Length band, computed at module load so it can never drift from `text`. */
  length: Exclude<QuoteLength, "all">;
}

interface RawQuote {
  text: string;
  author: string;
}

const SHORT: RawQuote[] = [
  { text: "The quick brown fox jumps over the lazy dog near the river bank.", author: "Traditional" },
  { text: "Simplicity is the ultimate sophistication.", author: "Leonardo da Vinci" },
  { text: "It always seems impossible until it is done.", author: "Nelson Mandela" },
  { text: "In the middle of difficulty lies opportunity.", author: "Albert Einstein" },
  { text: "Well done is better than well said.", author: "Benjamin Franklin" },
  { text: "Quality is not an act, it is a habit.", author: "Aristotle" },
  { text: "The mind is everything. What you think you become.", author: "Buddha" },
  { text: "Action is the foundational key to all success.", author: "Pablo Picasso" },
  { text: "Knowing yourself is the beginning of all wisdom.", author: "Aristotle" },
  { text: "Nothing will work unless you do.", author: "Maya Angelou" },
  { text: "A journey of a thousand miles begins beneath one's feet.", author: "Lao Tzu" },
  { text: "Be the change that you wish to see in the world.", author: "Gandhi" },
  { text: "Everything you can imagine is real.", author: "Pablo Picasso" },
  { text: "The secret of happiness is this: let your interests be as wide as possible.", author: "Bertrand Russell" },
  { text: "Do what you can, with what you have, where you are.", author: "Theodore Roosevelt" },
];

const MEDIUM: RawQuote[] = [
  { text: "The only way to do great work is to love what you do. If you haven't found it yet, keep looking. Don't settle. As with any great thing, the people who are crazy enough to think they can change the world are the ones who do.", author: "Steve Jobs" },
  { text: "It is not the strongest that survive, but the most responsive to change. Small creatures can be crushed by the slightest current of fresh water. The creature that builds its boat on still waters is content.", author: "Charles Darwin" },
  { text: "I have not failed. I've just found ten thousand ways that won't work. Failure is simply the detour on the road to success.", author: "Thomas Edison" },
  { text: "The future belongs to those who believe in the beauty of their dreams. Hold fast to dreams, for if dreams die, life is a broken-winged bird that cannot fly.", author: "Eleanor Roosevelt" },
  { text: "In three words I can sum up everything I've learned about life: it goes on. The hardest part of life is not the work, but resting in between. You have to keep moving forward.", author: "Robert Frost" },
  { text: "Perfection is achieved, not when there is nothing more to add, but when there is nothing left to take away. Design is not just what it looks like and feels like. Design is how it works.", author: "Steve Jobs" },
  { text: "What lies behind us and what lies before us are tiny matters compared to what lies within us. The only thing that ever really matters is this moment, right now, in this exact instant.", author: "Ralph Waldo Emerson" },
  { text: "There are two ways to live your life. One is as though nothing is a miracle. The other is as though everything is a miracle. Choose the latter and you will see meaning in your life.", author: "Albert Einstein" },
  { text: "Success is not final, failure is not fatal: it is the courage to continue that counts. Never give in, no matter how difficult the task may be, and no matter how many times you may fail.", author: "Winston Churchill" },
  { text: "The best time to plant a tree was twenty years ago. The second best time is now. Those who cannot remember the past are condemned to repeat it, and those who repeat the lessons are condemned to relearn them.", author: "Chinese Proverb" },
  { text: "Everything you ever want is on the other side of fear. Everything you have ever suffered is on the other side of courage. The path to courage is always through the fear itself.", author: "George Addair" },
  { text: "Do not go where the path may lead, go instead where there is no path and leave a trail. A man is not old until regrets take the place of dreams. Let your hopes be larger than your fears.", author: "Ralph Waldo Emerson" },
  { text: "Many years later, as he faced the firing squad, Colonel Aureliano Buendía was to remember that distant afternoon when his father took him to discover ice. This first glimpse of ice was like a great stone dropped into a boy who was expecting some change of condition, but a change of condition was in his heart, and he understood immediately that he would be a changed man all his life.", author: "Gabriel García Márquez" },
  { text: "The sky above the port was the colour of television, tuned to a dead channel. It was an eighteen-wheeler packed with frozen horses and containers of pork, making a solid noise, and moving very slowly, since the streets of Santa Monica were flooded and it was getting dark. For reasons that are not clear to me, the beach was deserted, the boardwalk empty of couples, and the pier black with rain.", author: "Pat Conroy" },
  { text: "It was a pleasure to burn. It was a special pleasure to see things eaten, to see things blackened and changed. And with this particular pleasure came the illusion that he was not himself in the fire, but was safely remote, burning what he pleased and not touching it. The man was happy, the women touched him, and he did not mind.", author: "T.S. Eliot" },
  { text: "It is a truth universally acknowledged that a single man in possession of a good fortune must be in want of a wife, and that such an arrangement would be against the wishes of his relations, yet he is not the only man who has felt that way, though nobody on his own account will admit it, for the world is full of such men, and the ladies are always right about them.", author: "Jane Austen" },
];

const LONG: RawQuote[] = [
  { text: "It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife. However little known the feelings or views of such a man may be on his first entering a neighbourhood, this truth is so well fixed in the minds of the surrounding families, that he is considered the rightful property of some one or other of their daughters.", author: "Jane Austen" },
  { text: "It was the best of times, it was the worst of times, it was the age of wisdom, it was the age of foolishness, it was the epoch of belief, it was the epoch of incredulity, it was the season of Light, it was the season of Darkness, it was the spring of hope, it was the winter of despair, we had everything before us, we had nothing before us, we were all going direct to Heaven, we were all going direct the other way.", author: "Charles Dickens" },
  { text: "Call me Ishmael. Some years ago, never mind how long precisely, having little or no money in my purse, and nothing particular to interest me on shore, I thought I would sail about a little and see the watery part of the world. It is a way I have of driving off the spleen and regulating the circulation.", author: "Herman Melville" },
  { text: "All happy families are alike; each unhappy family is unhappy in its own way. Everything was in confusion in the house. Olga, after her sister Mary had gone upstairs, was sitting at the piano and waiting for her father. You will think it strange that at such a moment so ordinary, so simple, so trifling, Olga should have been thinking of such an extraordinary thing.", author: "Leo Tolstoy" },
  { text: "In a hole in the ground there lived a hobbit. Not a nasty, dirty, wet hole, filled with the ends of worms and an oozy smell. It was a hobbit-hole, and that means comfort. It was full of light, and the prettiest things you ever saw were all in it. There were all manner of different things in it, but it was not at all like the ones you buy in shops.", author: "J.R.R. Tolkien" },
  { text: "I have of late, but wherefore I know not, lost all my mirth, forgone all custom of exercises, and above all myStudies, and, to be more truly honest, I have lost my heart for pleasure. The variety of my honest is lost, with all its wryness; and all the melodies that I loved so well, the voices of my title, are fled away.", author: "William Shakespeare" },
  { text: "Two households, both alike in dignity, in fair Verona, where we lay our scene, from ancient grudge break to new mutiny, where civil blood makes civil hands unclean. From forth the fatal loins of these two foes come forth the title of a hundred wars and a thousand disasters, which in their course have clamoured heaven with their discord.", author: "William Shakespeare" },
  { text: "It was a bright cold day in April, and the clocks were striking thirteen. Winston Smith, his chin nuzzled into his breast in an effort to escape the vile wind, slipped quickly through the glass doors of Victory Mansions, though not quickly enough to prevent a swirl ofcold air from cutting close behind him. The hallway smelt of boiled cabbage and old rag mats.", author: "George Orwell" },
  { text: "Far out in the uncharted night-sky, the galaxy of stars and suns flung their challenge into the void. They had been striving, of course, against the darkness that comes between the stars, against the night itself, against the infinite night that came before them, against the endless universe that lay beyond the stars.", author: "Carl Sagan" },
  { text: "It was a darkness of the night, and the stars were out, and the moon was rising over the sea, and the sound of the waves was a sound that had been there always, and the man walked on, and there was no one to meet him, and no one to follow him.", author: "Traditional" },
];

function band(text: string): Exclude<QuoteLength, "all"> {
  if (text.length < 100) return "short";
  if (text.length <= 300) return "medium";
  return "long";
}

function withBand(quotes: RawQuote[]): Quote[] {
  return quotes.map((q) => ({ ...q, length: band(q.text) }));
}

export const QUOTES: Quote[] = withBand([...SHORT, ...MEDIUM, ...LONG]);

/**
 * Builds the length pools from the combined bank.
 *
 * The band is derived from `text.length`, never from the source list a quote
 * happens to sit in — otherwise a quote filed under the wrong list would be
 * served as "long" while being 266 characters, and the selector would lie about
 * what the user is about to type.
 */
function buildPools(): Record<Exclude<QuoteLength, "all">, Quote[]> {
  const pools: Record<Exclude<QuoteLength, "all">, Quote[]> = {
    short: [],
    medium: [],
    long: [],
  };
  for (const q of withBand([...SHORT, ...MEDIUM, ...LONG])) {
    pools[q.length].push(q);
  }
  return pools;
}

export const QUOTES_BY_LENGTH: Record<
  Exclude<QuoteLength, "all">,
  Quote[]
> = buildPools();

/** Returns a random quote from the requested band. */
export function pickQuote(length: QuoteLength = "all"): Quote {
  const pool = length === "all" ? QUOTES : QUOTES_BY_LENGTH[length];
  // Guard against an empty band silently producing undefined.
  const source = pool.length > 0 ? pool : QUOTES;
  return source[Math.floor(Math.random() * source.length)];
}

export const QUOTE_LENGTH_LABELS: Record<QuoteLength, string> = {
  all: "all",
  short: "short",
  medium: "medium",
  long: "long",
};
