type Label = { label: string; root: string; lemmas?: string[]; literalLemma?: string }
const term = (label: string, root = label, lemmas?: string[], literalLemma?: string): Label =>
  ({ label, root, lemmas, literalLemma })
const pair = (kind: 'opposition' | 'collocation', a: Label, b: Label) => ({ kind, a, b })
type Item = Label | ReturnType<typeof pair>
const faith = term('امن (ایمان)', 'امن', ["'aAmana", 'mu&omin', "<iyma`n", "m~u&omina`t"], "<iyma`n")
const verse = term('ا‌ی‌ی (آیه)', 'ايي', ["'aAyap"])
const people = term('نوس (ناس)', 'نوس', ['n~aAs'])
const book = term('کتاب', 'كتب', ['kita`b'])
export const references: { surah: number; name: string; items: Item[] }[] = [
  { surah: 10, name: 'یونس', items: [
    pair('opposition', term('قسط', 'قسط', ['qisoT']), term('ظلم', 'ظلم', ['Zalama', 'ZaAlim', 'Zulom'])),
    pair('opposition', term('نفع'), term('ضرّ', 'ضرر')), people,
    term('فری (افترا)', 'فري', ['{fotaraY`']), term('خلف (اختلاف)', 'خلف', ['{xotalafa', '{xotila`f']),
    term('حق', 'حقق', ['Haq~']), verse, term('سحر'), term('نجی', 'نجو', ['>anjaY`', 'naj~aY`']), faith,
  ] },
  { surah: 14, name: 'ابراهیم', items: [
    pair('opposition', term('ارض'), term('سمو (سماء)', 'سمو', ["samaA^'"])), term('سکن', 'سكن'), term('خرج'),
    term('قوم', 'قوم', ['qawom']), pair('opposition', term('شکر', 'شكر'), term('کفر', 'كفر')),
    term('ظلم'), pair('collocation', term('ضرب'), term('مثل', 'مثل', ['maval'])), term('دعو'),
    pair('collocation', term('قوم (اقامه)', 'قوم', ['>aqaAma', 'm~uqiym']), term('صلو', 'صلو', ['Salaw`p'])),
    term('رزق'), pair('collocation', term('فأد', 'فاد', ['fu&aAd']), term('هوی', 'هوي', ["hawaY`", "hawaA^'"])),
  ] },
  { surah: 3, name: 'آل‌عمران', items: [
    pair('opposition', faith, term('کفر', 'كفر')), term('قتل'), verse, book, people,
    term('سلم (اسلام)', 'سلم', ['<isola`m', '>asolama', 'musolim']),
    term('وقی (اتقاء)', 'وقي', ['{t~aqaY`', 'mut~aqiyn']), term('نصر'),
    term('حجج (محاجه)', 'حجج', ['HaA^j~a']), term('حبب'), term('موت'),
    term('صوب (اصابة)', 'صوب', ['>aSaAba', 'm~uSiybap']), term('حسب'),
  ] },
  { surah: 57, name: 'حدید', items: [
    term('نفق'), faith, term('نور', 'نور', ['nuwr']), term('رسل'), term('اجر'), term('ارض'), book, term('غرر'),
  ] },
]
export function uniqueTerms(items: Item[]) {
  const unique = new Map<string, { root: string; labels: Label[]; group: number; weight: number }>()
  for (const [group, entry] of items.entries()) {
    for (const label of ('kind' in entry ? [entry.a, entry.b] : [entry])) {
      const current = unique.get(label.root)
      if (current) { current.labels.push(label); continue }
      unique.set(label.root, { root: label.root, labels: [label], group, weight: 1 - 0.25 * group / Math.max(1, items.length - 1) })
    }
  }
  return [...unique.values()]
}
export const referencePairs = (items: Item[]) => items.filter((item): item is ReturnType<typeof pair> => 'kind' in item)
