/**
 * Seed text generation.
 *
 * Mirrors the client's `generateWords` in `frontend/src/lib/wordlists.ts` so a
 * room's text looks identical whether it was made here or offline. Deliberately
 * dependency-free: the server ships no word-list file, and the client sends the
 * text it wants to race, so generation here is only the fallback path for the
 * rare case where the host generated nothing locally.
 */

/** Common English words, enough for a 75-word race with variety. */
const EN = `the of and a to in is you that it he was for on are as with his they
at be this have from or one had by word but not what all were we when your can
said there use an each which she do how their if will up other about out many
then them these so some her would make like him into time has look two more
write go see number no way could people my than first water been call who its
now find long down day did get come made may part over new sound take only
little work know place year live me back give most very after thing our just
name good sentence man think say great where help through much before line
right too mean old any same tell boy follow came want show also around form
small set put end does another well large must even such because turn here why
ask went men read need land different home us move try kind hand picture
change off play spell air away animal house point page letter mother answer
found study still learn should world high every near add food between own
below plant last earth school keep never start city eye light thought head
under story saw left few while along might close something seem next hard
open example begin life always those both paper group often run important
until children side feet mile night walk white sea grow took river carry
state once book hear stop without second later miss idea enough eat watch face
wood main question real teacher`;

const EN_LIST = EN.split(/\s+/).filter(Boolean);

/** Everyday Urdu words for Urdu rooms. */
const UR = `کتاب قلم دفتر کھڑکی دروازہ گھر کمرہ باورچی ہسپتال اسکول استاد طالب علم لکھائی پڑھائی
وقت کام محبت دوست دشمن گھر آنے جانا رکھنا بولنا دیکھنا سننا چلنا بھاگنا کھانا پینا سو جانا
صبح شام رات دن مہینہ سال گرم ٹھنڈا بڑا چھوٹا نیا پرانا اچھا برا خوش غصے سکون
پانی دودھ روٹی گرمی سالن میٹھا نمکین چائے پان روزانہ کام کیا ہوا ہے ہوں ہو کرنا پڑھنا
مالد اپنا تمہارا ان کا لیکن مگر اگر کیونکہ اس لیے بعد پہلے ابھی کل`;

const UR_LIST = UR.split(/\s+/).filter(Boolean);

/** Deterministic PRNG so a seed reproduces its text exactly. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const EN_PUNCT = [".", ",", "!", "?", ";", ":"];
const UR_PUNCT = ["۔", "،", "؟", "؛"];
const UR_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

/**
 * Generates race text.
 *
 * @param {object} opts
 * @param {"en"|"ur"} [opts.language]
 * @param {number} [opts.count] Word count.
 * @param {number} [opts.seconds] Used to size the text when count is absent.
 * @param {boolean} [opts.punctuation]
 * @param {boolean} [opts.numbers]
 * @param {number} [opts.seed]
 * @returns {string}
 */
export function generateRaceText(opts = {}) {
  const language = opts.language === "ur" ? "ur" : "en";
  const pool = language === "ur" ? UR_LIST : EN_LIST;
  const rng = mulberry32(opts.seed ?? Math.floor(Math.random() * 2 ** 31));

  // Mirrors `wordsNeededForDuration`: 4 words/second, floor of 40, so a fast
  // typist cannot outrun the text inside a short race.
  const count =
    opts.count ??
    Math.max(Math.ceil((opts.seconds ?? 60) * 4), 40);

  const punctuation = language === "ur" ? UR_PUNCT : EN_PUNCT;
  const out = [];

  for (let i = 0; i < count; i += 1) {
    let word = pool[Math.floor(rng() * pool.length)];

    if (opts.numbers && rng() < 0.06) {
      const value = String(Math.floor(rng() * 999) + 1);
      word =
        language === "ur"
          ? Array.from(value).map((d) => UR_DIGITS[Number(d)]).join("")
          : value;
    } else if (opts.punctuation && rng() < 0.12) {
      word += punctuation[Math.floor(rng() * punctuation.length)];
    }

    out.push(word);
  }

  return out.join(" ");
}
