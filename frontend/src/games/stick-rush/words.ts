const EASY = [
  "the","and","for","are","but","not","you","all","can","had",
  "her","was","one","our","out","day","get","has","him","his",
  "how","its","may","new","now","old","see","way","who","boy",
  "did","let","put","say","she","too","use","big","cat","dog",
  "run","top","red","sun","fun","hat","map","pen","box","cup",
  "key","bus","egg","fly","sky","dry","fly","jam","log","mud",
];

const MEDIUM = [
  "apple","beach","brave","candy","dance","eagle","flame","giant",
  "house","input","jelly","knife","lemon","mouse","night","ocean",
  "piano","queen","river","snake","tiger","under","vivid","water",
  "youth","zero","block","catch","drive","entry","field","grace",
  "heart","image","judge","knock","launch","magic","noble","olive",
  "paint","quiet","rapid","shift","train","unity","voice","whirl",
  "young","blind","climb","drape","excel","frost","globe","haste",
];

const HARD = [
  "abstract","business","calendar","describe","elephant","facility",
  "generate","hospital","identity","journal","keyboard","language",
  "machine","negative","operator","platform","quantity","reaction",
  "strategy","terminal","ultimate","variable","workshop","absolute",
  "boundary","creature","diameter","evidence","fraction","glimpse",
  "heritage","implicit","junction","knowledge","landscape","merchant",
  "nuclear","organize","parallel","quantity","resource","schedule",
  "together","vertical","whenever","accuracy","boundary","complete",
  "december","elegant","fiction","glacier","harvest","illustrate",
];

const EXPERT = [
  "algorithm","benchmark","champion","dimension","elaborate",
  "framework","guideline","hierarchy","indicate","juxtapose",
  "knockout","lightning","magazine","notorious","objective",
  "paradigm","quicksand","rhetoric","selection","temporary",
  "underline","versatile","withdraw","xylophone","yellowed",
  "zealously","acephalous","biosphere","conundrum","deficiency",
  "equivalent","furthermore","gravitate","heliports","imaginary",
  "jurisdiction","kaleidoscope","legitimate","manuscript","navigable",
  "oscillate","parliament","quintuple","revitalize","synchronize",
];

export function getWordForDifficulty(difficulty: number): string {
  const d = Math.min(difficulty, 1);
  const r = Math.random();
  if (d < 0.25) {
    return EASY[Math.floor(Math.random() * EASY.length)];
  } else if (d < 0.5) {
    return r < 0.6 ? MEDIUM[Math.floor(Math.random() * MEDIUM.length)]
                    : EASY[Math.floor(Math.random() * EASY.length)];
  } else if (d < 0.75) {
    return r < 0.5 ? HARD[Math.floor(Math.random() * HARD.length)]
                    : r < 0.8 ? MEDIUM[Math.floor(Math.random() * MEDIUM.length)]
                               : EASY[Math.floor(Math.random() * EASY.length)];
  } else {
    return r < 0.4 ? EXPERT[Math.floor(Math.random() * EXPERT.length)]
                    : r < 0.7 ? HARD[Math.floor(Math.random() * HARD.length)]
                               : MEDIUM[Math.floor(Math.random() * MEDIUM.length)];
  }
}
