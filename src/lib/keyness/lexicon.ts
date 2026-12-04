/** Concordance of explicitly juxtaposed meanings in the Quran.
 * Addresses are source citations. They are never used as scoring triggers.
 */
type Kind = 'lexical' | 'conceptual' | 'complementary'
const sense = (root: string, lemmas: string, withLemmas?: string, withoutLemmas?: string) =>
  ({ root, lemmas: lemmas.split(' '), withLemmas: withLemmas?.split(' '), withoutLemmas: withoutLemmas?.split(' ') })
export type Sense = ReturnType<typeof sense>
const relation = (id: string, kind: Kind, a: Sense, b: Sense, citations: string) =>
  ({ id, kind, a, b, citations: citations.split(' ') })
export const relations = [
  relation('justice-injustice', 'conceptual', sense('قسط', 'qisoT muqosiTiyn'), sense('ظلم', 'Zulom Zalama ZaAlim'), '21:47'),
  relation('benefit-harm', 'lexical', sense('نفع', 'nafoE nafaEa mana`fiE'), sense('ضرر', 'Dar~ Dur~ yaDur~a DaA^r~'), '5:76 2:102'),
  relation('belief-disbelief', 'conceptual', sense('امن', "'aAmana mu&omin <iyma`n m~u&omina`t"), sense('كفر', 'kafara kufor kaAfir ka`firuwn', undefined, '$akara $ukor'), '2:6 64:2'),
  relation('gratitude-ingratitude', 'conceptual', sense('شكر', '$akara $aAkir $akuwr $ukor'), sense('كفر', 'kafara kufor kaf~aAr', '$akara $aAkir $akuwr $ukor'), '27:40 39:7'),
  relation('earth-heaven', 'complementary', sense('ارض', '>aroD'), sense('سمو', "samaA^'"), '2:29'),
  relation('light-darkness', 'lexical', sense('نور', 'nuwr'), sense('ظلم', 'Zuluma`t'), '2:257'),
  relation('life-death', 'lexical', sense('حيي', 'Hayaw`p >aHoyaA Hay~'), sense('موت', 'mawot m~aAta m~ay~it >amaAta mamaAt'), '2:28'),
  relation('night-day', 'complementary', sense('ليل', 'layol'), sense('نهر', 'nahaAr'), '2:164'),
  relation('east-west', 'complementary', sense('شرق', 'ma$oriq $aroqiy~ $aroqiy~ap'), sense('غرب', 'magorib garobiy~ap'), '2:115 24:35'),
  relation('secret-public', 'lexical', sense('سرر', 'sir~ >asar~a'), sense('علن', 'EalaAniyap >aEolan'), '2:274 11:5'),
  relation('unseen-witnessed', 'conceptual', sense('غيب', 'gayob'), sense('شهد', '$aha`dap', 'gayob'), '59:22'),
  relation('near-far', 'lexical', sense('قرب', 'qariyb >aqorab'), sense('بعد', 'baEiyd buEod'), '21:109'),
  relation('ease-hardship', 'lexical', sense('يسر', 'yusor yas~ara yusoraY`'), sense('عسر', 'Eusor Eusorap EusoraY`'), '94:5 2:185'),
  relation('truth-lie', 'lexical', sense('صدق', 'Sidoq Sadaqa SaAdiq'), sense('كذب', 'ka*aba ka`*ib ka*ib'), '39:32 12:26 12:27'),
  relation('guidance-error', 'conceptual', sense('هدي', 'hudFY hadaY m~uhotaduwn {hotadaY`'), sense('ضلل', 'Dala`l Dala`lap Dal~a >aDal~a'), '2:16'),
  relation('expansion-contraction', 'lexical', sense('بسط', 'basaTa'), sense('قبض', 'qabaDo'), '2:245'),
  relation('sight-blindness', 'lexical', sense('بصر', 'baSiyr baSar >aboSara'), sense('عمي', '>aEomaY` EamiYa'), '6:50'),
  relation('hearing-deafness', 'lexical', sense('سمع', 'samiyE samoE samiEa'), sense('صمم', '>aSam~ Sam~u'), '11:24 2:171'),
  relation('affluence-need', 'conceptual', sense('غني', 'ganiY~'), sense('فقر', 'faqiyr faqor'), '35:15'),
  relation('pardon-punishment', 'conceptual', sense('غفر', 'gafara gafuwr m~agofirap'), sense('عذب', 'Ea*~aba Ea*aAb'), '2:284'),
  relation('first-last', 'complementary', sense('اول', '>aw~al'), sense('اخر', 'A^xir'), '28:70'),
  relation('manifest-hidden', 'lexical', sense('ظهر', 'Za`hir Zahara'), sense('بطن', 'baATin baTana'), '6:120'),
  relation('remember-forget', 'lexical', sense('ذكر', '*akara *ikor ta*ak~ara'), sense('نسي', 'nasiYa >ansaY`'), '18:63'),
  relation('laugh-cry', 'lexical', sense('ضحك', '>aDoHaka DaHikato'), sense('بكي', '>abokaY` bakato'), '53:43 9:82'),
] as const
