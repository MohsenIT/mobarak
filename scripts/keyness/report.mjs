import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const folder = resolve(process.argv[2] ?? 'docs/keyness')
const read = name => JSON.parse(readFileSync(resolve(folder, name), 'utf8'))
const study = read('experiment.json')
const details = read('reference-results.json')
const corpus = read('corpus-comparison.json')
const baseline = JSON.parse(readFileSync(new URL('../../docs/keyness/baseline.json', import.meta.url), 'utf8'))
const families = { additive: 'جمعی', multiplicative: 'ضربی', hybrid: 'ترکیبی', lexical: 'فقط واژگانی' }
const labels = { opposition: 'تقابل', collocation: 'هم‌نشینی', dispersion: 'پراکندگی', lemma: 'همگونی', position: 'موقعیت' }
const n = (value, digits = 4) => value == null ? '—' : Number(value).toFixed(digits)
const pc = value => value == null ? '—' : (100 * value).toFixed(1) + '٪'
const average = values => values.reduce((a,b) => a+b, 0) / values.length
const md = (headers, rows) => [
  '| ' + headers.join(' | ') + ' |',
  '| ' + headers.map(() => '---').join(' | ') + ' |',
  ...rows.map(values => '| ' + values.join(' | ') + ' |'),
].join('\n')
const metric = (name, m) => [name, n(m.objective), pc(m.recall10), pc(m.recall20), pc(m.recall30),
  n(m.meanRank,2), n(m.medianRank,2), n(m.pairUtility), pc(m.pairsTop10), pc(m.pairsTop20), pc(m.pairsTop30)]
const metricHeader = ['آزمایش','هدف','Recall@10','Recall@20','Recall@30','میانگین رتبه','میانهٔ رتبه','امتیاز جفت','هر دو @10','هر دو @20','هر دو @30']
const text = []
const add = (...lines) => text.push(...lines, '')
const effect = assessment => {
  const d = assessment.detail
  if (!d) return 'شناسه در دادهٔ سوره پیدا نشد'
  const causes = Object.entries(d.effect).filter(([,v])=> v > 1e-8).sort((a,b)=>b[1]-a[1])
    .map(([k,v])=>labels[k]+' '+n(v))
  if (Math.abs(d.lexical - d.legacy) > 1e-8) causes.push('تغییر واژگانی ' + n(d.lexical - d.legacy))
  if (!causes.length && assessment.improvement) causes.push('جابجایی سایر ریشه‌ها')
  return causes.join('، ') || 'امتیاز و رتبه ثابت'
}
const loc = matches => matches.map(x => x.ayah + ':' + x.word + ' «' + x.text + '»').join('، ')

add('# آزمایش کلیدواژگی قرآن مبارک')
add('مدل توسعه‌یافتهٔ بتا «' + families[study.augmentedFamily] + '» است. معیار تعمیم برای تغییر پیش‌فرض برآورده نشد و بازبینی مستقل انسانی سوره‌های خارج از نمونه هنوز انجام نشده است. پیش‌فرض همان مدل فعلی است.')
add('فرمول، سیاست تیونینگ و بازتولید در [گزارش مهندسی](method.md) آمده‌اند.')
add('## نتایج کلی')
add(md(metricHeader, [
  metric('خط پایه',study.macroBaseline), metric('انتخاب آزاد، نگه‌داشته‌شده',study.macroHeldOut),
  metric('انتخاب آزاد، برازش کامل',study.macroFinal), metric('توسعه‌یافته، نگه‌داشته‌شده',study.macroAugmentedHeldOut),
  metric('توسعه‌یافته، برازش کامل',study.macroAugmented),
  metric('توسعه‌یافته بدون روابط هم‌پوشان، نگه‌داشته‌شده',study.sensitivity.macroAugmentedHeldOut),
]))
add(md(['معماری','هدف انتخاب درونی','هدف برازش کامل','وزن تقابل، هم‌نشینی، پراکندگی، بن‌واژه، موقعیت'],
  study.selection.comparisons.map(r=>[families[r.family],n(r.objective),
    n(average(study.models[r.family].metrics.map(x=>x.objective))),
    Object.keys(labels).map(k=>study.models[r.family].parameters.weights[k]).join('، ')])))
add('### Leave-One-Surah-Out')
add(md(['سورهٔ کنارگذاشته‌شده','خط پایه','انتخاب آزاد','هدف انتخاب آزاد','نامزد توسعه‌یافته','هدف نامزد','Recall@20 خط پایه','Recall@20 نامزد'],
  study.folds.map((f,i)=>[details[i].name,n(f.baseline.objective),families[f.selection.selected],n(f.heldOut.objective),
    families[f.augmentedFamily],n(f.augmented.objective),pc(f.baseline.recall20),pc(f.augmented.recall20)])))
add('جفت‌های حذف‌شده در آزمون حساسیت ' + study.sensitivity.excluded.join('، ') + '.')
add('### حذف مؤلفه')
add(md(['مؤلفهٔ حذف‌شده','برازش کامل با وزن ثابت','برازش کامل با تیون مجدد','نگه‌داشته‌شده با وزن ثابت','نگه‌داشته‌شده با تیون مجدد'],
  study.ablations.map(a=>[labels[a.component],n(average(a.fixed.metrics.map(x=>x.objective))),
    n(average(a.retuned.metrics.map(x=>x.objective))),n(a.heldOutFixed.objective),n(a.heldOutRetuned.objective)])))
add('## پارامترها')
const old = { corpusWords: 80000, expectedFloor: .0001, liftCap:5, liftPower:1, volumeScale:20, volumePower:1, dfWeight:0 }
add('خط تیره یعنی پارامتر در مدل پیشین وجود نداشت. مقدارِ مؤلفهٔ خاموش پیکربندی ذخیره‌شده را نشان می‌دهد و برآورد مستقل آن مؤلفه محسوب نمی‌شود.')
add(md(['پارامتر','خط پایه','شبکهٔ جست‌وجو','نامزد توسعه‌یافته','کنترل فقط واژگانی'],
  Object.entries(study.augmented.parameters).flatMap(([k,v])=>k==='weights'
    ? Object.entries(v).map(([c,w])=>['وزن '+labels[c],0,study.grid.weight.join('، '),w,study.final.parameters.weights[c]])
    : [[k,old[k]??'—',k==='family'?'جمعی، ضربی، ترکیبی':(study.grid[k]??study.grid.oppositionType).join('، '),v,study.final.parameters[k]]])))
add('## چهار سوره')
for (const [i, d] of details.entries()) {
  add('### سورهٔ '+d.name)
  add(md(metricHeader,[metric('خط پایه',study.baseline.metrics[i]),metric('مدل توسعه‌یافته',study.augmented.metrics[i])]))
  add(md(['رتبه','ریشهٔ قبلی','امتیاز قبلی','ریشهٔ جدید','امتیاز جدید'],
    d.oldTop30.map((r,j)=>[r.rank,r.root,n(r.score),d.newTop30[j]?.root??'—',n(d.newTop30[j]?.score)])))
  add(md(['ریشه و برچسب انسانی','رتبهٔ قبلی','رتبهٔ جدید','بهبود','امتیاز قبلی','امتیاز جدید','علت تغییر'],
    d.assessments.map(a=>[a.root+' «'+a.labels.map(l=>l.label).join('، ')+'»',a.previous?.rank??'—',a.current?.rank??'—',
      a.improvement??'—',n(a.previous?.score),n(a.current?.score),effect(a)])))
  for (const pair of d.requested) {
    add('**' + labels[pair.kind] + ' «' + pair.a.root + ' / ' + pair.b.root + '»** ۔ رتبه‌ها ' +
      pair.ranks.map(x=>x??'—').join(' و ') + '.')
    if (pair.kind==='opposition') {
      if (!pair.evidence.semantic.length) add('شاهد معتبر برای هر دو معنای تعریف‌شده پیدا نشد.')
      for (const e of pair.evidence.semantic) add('سیگنال '+n(e.score)+'، آیات شاهد فرهنگ '+e.citations.join('، ')+'.',
        'طرف اول '+loc(e.left)+'.', 'طرف دوم '+loc(e.right)+'.')
    } else {
      const pattern = pair.evidence.pattern ?? pair.challenge?.pattern
      const nullTest = d.permutation.find(p=>p.pair.split('/').includes(pair.a.root)&&p.pair.split('/').includes(pair.b.root))
      if (pattern) {
        add((pair.evidence.pattern?'آستانهٔ مدل برقرار است.':'شاهد با پنجرهٔ تشخیصی ۱۲ واژه دیده شد.')+
          ' سیگنال '+n(pattern.score)+'، مشاهده '+pattern.observed+'، انتظار تحلیلی '+n(pattern.expected)+'.')
        for (const m of pattern.matching) add(loc([m.left,m.right])+'، فاصله '+m.gap+'.')
      } else add('تکرار از آستانهٔ شواهد مدل عبور نکرد.')
      if (nullTest) add('آزمون جایگشتی پنجرهٔ نهایی، انتظار '+n(nullTest.expected)+'، p خام '+n(nullTest.empiricalP)+'.')
    }
    const ends = d.assessments.filter(a=>[pair.a.root,pair.b.root].includes(a.root))
    add('اثر حذف مؤلفه روی امتیاز هر طرف '+ends.map(a=>a.root+' '+n(a.detail?.effect[pair.kind])).join('، ')+'.')
  }
}
add('## کنترل ۱۱۴ سوره',
 'هر ریشه و جابه‌جایی آن در [دادهٔ مقایسه](corpus-comparison.json) ثبت شده است. ۱۲ نمونهٔ خارج از آموزش برای بازبینی مشخص شده‌اند و داده شامل شاهد بزرگ‌ترین صعود و سقوط آن‌هاست.')
const groups = [
  ['کوتاه، حداکثر ۳۰ آیه',corpus.filter(x=>x.verses<=30)],
  ['میانه، ۳۱ تا ۱۰۰ آیه',corpus.filter(x=>x.verses>30&&x.verses<=100)],
  ['بلند، بیش از ۱۰۰ آیه',corpus.filter(x=>x.verses>100)], ['کل',corpus],
]
add(md(['گروه سوره','تعداد','هم‌پوشانی @10','هم‌پوشانی @20','هم‌پوشانی @30','فاصلهٔ RBO@30','رایج در Top30 جدید','نادر در Top30 جدید'],
  groups.map(([label,rows])=>[label,rows.length,...[10,20,30].map(k=>pc(average(rows.map(r=>r['top'+k]/Math.min(k,r.count))))),
    n(average(rows.map(r=>r.drift))),rows.reduce((s,r)=>s+r.commonTop30.length,0),rows.reduce((s,r)=>s+r.rareTop30.length,0)])))
add('ریشهٔ رایج در ۶۰ سوره یا بیشتر و ریشهٔ نادر در حداکثر ۳ سوره ثبت شده است. شمار خانه‌های Top30 از خط پایه تا نامزد در گروه رایج '
  + corpus.reduce((s,r)=>s+baseline[r.surah-1].rows.slice(0,30).filter(x=>x.df>=60).length,0)
  + ' ← ' + corpus.reduce((s,r)=>s+r.commonTop30.length,0) + ' و در گروه نادر '
  + corpus.reduce((s,r)=>s+baseline[r.surah-1].rows.slice(0,30).filter(x=>x.df<=3).length,0) + ' ← '
  + corpus.reduce((s,r)=>s+r.rareTop30.length,0) + ' است.')
add(md(['رده','قبل','بعد'],Object.keys(study.tierStats.baseline).map(k=>[k,study.tierStats.baseline[k],study.tierStats.candidate[k]])))
const leaps = corpus.flatMap(r=>r.rows.map(row=>({ ...row, s:r.surah }))).sort((a,b)=>b.delta-a.delta)
add(md(['سوره','ریشه','رتبه قبلی','رتبه جدید','تغییر'],
  [...leaps.slice(0,8),...leaps.slice(-8).reverse()].map(r=>[r.s,r.root,r.before,r.after,r.delta])))
add('کنترل مریم، رتبهٔ پیشین ← رتبهٔ نامزد '+study.maryam.map(x=>x.root+' '+x.before+' ← '+x.after).join('، ')+'.')
add('## موارد ناموفق و تصمیم انتشار')
for (const d of details) {
  const low = d.assessments.filter(a=>!a.current||a.current.rank>30)
  if (low.length) add('- '+d.name+' ۔ '+low.map(a=>a.root+' در رتبهٔ '+(a.current?.rank??'غایب')+' ('+effect(a)+')').join('، ')+'.')
}
const literal = Object.entries(study.coverage).filter(([,row])=>row.literalLemma&&row.literalOccurrences===0)
for (const [key,v] of literal) add('- '+key+' ۔ بن‌واژهٔ تحت‌اللفظی '+v.literalLemma+' غایب است. شمار رخدادهای مفهوم '+v.senseOccurrences+' و شمار کل ریشه '+v.rootOccurrences+' است.')
add('- خرج و رزق در ابراهیم در فهرست انسانی‌اند. مدل سیگنال مستقلی برای انسجام مفهومی بدون تقابل یا هم‌نشینی تکرارشونده ندارد. برای فاد و هوي شاهد در متن وجود دارد و وزن نهایی هم‌نشینی صفر است.',
  '- دادهٔ انسانی شامل چهار سوره و برچسب‌های مثبت است. فرهنگ ۲۴ رابطهٔ مستند دارد. برای سوره‌های خارج از آموزش، ممیزیِ تغییرات رتبه آماده است و دادهٔ مستقل انسانی گردآوری نشده است.',
  '- گیت تغییر پیش‌فرض بهبود هدف نگه‌داشته‌شده، حفظ Recall@20، دست‌کم سه تکرار بدون افت و بازبینی انسانی بیرون از نمونه را می‌خواهد. مقدار هر معیار در [فایل آزمایش](experiment.json) آمده است.')
writeFileSync(resolve(folder,'report.md'),text.join('\n'))
