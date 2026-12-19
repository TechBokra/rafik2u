"""Builds the static Rafiq website: wraps site/src/<page>.html bodies in the shared shell → site/dist/.
No dependencies. `python3 site/build.py` — then review site/dist/ (or the preview link) before any publishing.

All legal and contact details live in site/config.json and are inserted where a page says {{key}}. An empty
value renders as a clearly marked blank (owner to confirm). Set RAFIQ_SITE_FINAL=1 only after owner approval:
it removes the draft banner and the noindex tag, and refuses to build while any value is still empty."""
import json, os, pathlib, re, sys
ROOT = pathlib.Path(__file__).parent
FINAL = os.environ.get('RAFIQ_SITE_FINAL') == '1'
CFG = json.loads((ROOT / 'config.json').read_text(encoding='utf-8'))
LABELS = {
  'legalName': 'الاسم القانوني لـ Tech Bokra', 'address': 'العنوان', 'supportEmail': 'بريد الدعم المعتمد',
  'privacyEmail': 'بريد الخصوصية المعتمد', 'contentEmail': 'بريد المحتوى المعتمد', 'rightsEmail': 'بريد الحقوق والشراكات',
  'responseTime': 'مدة الرد المعتمدة', 'deletionDays': 'مدة تنفيذ الحذف المعتمدة', 'governingLaw': 'القانون الحاكم وجهة الاختصاص — قرار المالك',
  'minAge': 'الحد الأدنى للعمر أو اشتراط موافقة وليّ الأمر — قرار المالك بعد مراجعة قانونية', 'effectiveDate': 'تاريخ السريان',
  'serverRegion': 'منطقة الخوادم للإصدار العام', 'webAppUrl': 'رابط تطبيق الويب العام', 'playStoreUrl': 'رابط Google Play',
  'domain': 'النطاق',
}
PAGES = [  # file, nav label, <title>, search summary
  ('index', 'الرئيسية', 'رفيق — رفيقك في حفظ القرآن', 'Home page of Rafiq, a free educational Quran memorization app for individual learners, originating from Omar\'s idea and developed and supported by Tech Bokra. Deep green and gold mushaf-cover look.'),
  ('sources', 'المصادر والحقوق', 'المصادر والحقوق — رفيق', 'Quran text, fonts and recitation sources used by Rafiq, with attribution, per-recitation permission status and Quran Foundation registration information.'),
  ('privacy', 'الخصوصية', 'سياسة الخصوصية — رفيق', 'Privacy policy of the Rafiq Quran memorization app, describing exactly what data is stored on the device and in an optional account, and how to delete it.'),
  ('delete-account', 'حذف الحساب', 'حذف الحساب — رفيق', 'How to delete a Rafiq account and all its data, in the app, on the web, or by a verified email request.'),
  ('terms', 'شروط الاستخدام', 'شروط الاستخدام — رفيق', 'Terms of use of the free educational Rafiq Quran memorization app.'),
  ('support', 'الدعم والتواصل', 'الدعم والتواصل — رفيق', 'Support and contact page for Rafiq: help, reporting a problem in the Quran text or audio, and account deletion.'),
]
missing = set()
def fill(text):
    def rep(m):
        k = m.group(1); v = str(CFG.get(k, '')).strip()
        if v:
            if k.endswith('Email'): return f'<a href="mailto:{v}">{v}</a> <span class="muted">({v})</span>'
            if k.endswith('Url'): return f'<a href="{v}">{v}</a>'
            return v
        missing.add(k)
        return f'<span class="blank">{LABELS.get(k, k)}</span>'
    return re.sub(r'\{\{(\w+)\}\}', rep, text)
def shell(page, title, summary, body):
    nav = ''.join(f'<a href="{p}.html"{" aria-current=page" if p == page else ""}>{label}</a>' for p, label, *_ in PAGES)
    robots = '' if FINAL else '<meta name="robots" content="noindex, nofollow">'
    draft = '' if FINAL else '<div class="draft" role="note">مسودة للمراجعة — غير منشورة بعد. البيانات المحددة بخط متقطع تنتظر موافقة المالك.</div>'
    return f'''<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<meta name="claude:search" content="{summary}">
<meta name="description" content="رفيق: تطبيق تعليمي مجاني يساعدك على حفظ القرآن الكريم ومراجعته يومًا بيوم. مبادرة تعليمية ذات أثر مجتمعي انطلقت من فكرة الأستاذ عمر، وتطوّرها وتدعمها Tech Bokra.">
{robots}
<link rel="icon" href="mark.svg">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Amiri:wght@700&family=IBM+Plex+Sans+Arabic:wght@400;600;700&display=swap">
<link rel="stylesheet" href="style.css">
</head>
<body>
{draft}
<header class="top"><a class="brand" href="index.html"><img src="mark.svg" alt="">رفيق</a><nav aria-label="الأقسام">{nav}</nav></header>
<main>
{fill(body)}
</main>
<footer class="band"><div class="wrap cols">
<div><strong>رفيق</strong><br>مبادرة تعليمية مجانية ذات أثر مجتمعي، انطلقت من فكرة الأستاذ عمر، وتطوّرها وتدعمها Tech Bokra.</div>
<div><a href="privacy.html">سياسة الخصوصية</a><br><a href="terms.html">شروط الاستخدام</a><br><a href="delete-account.html">حذف الحساب</a></div>
<div><a href="support.html">الدعم والتواصل</a><br><a href="sources.html">المصادر والحقوق</a><br>لا إعلانات، ولا اشتراكات، ولا تتبّع.</div>
</div></footer>
</body>
</html>
'''
out = ROOT / 'dist'; out.mkdir(exist_ok=True)
for p, label, title, summary in PAGES:
    body = (ROOT / 'src' / f'{p}.html').read_text(encoding='utf-8')
    (out / f'{p}.html').write_text(shell(p, title, summary, body), encoding='utf-8')
for f in ('style.css', 'mark.svg'):
    (out / f).write_bytes((ROOT / f).read_bytes())
print('built', len(PAGES), 'pages →', out)
if missing: print('owner details still blank:', ', '.join(sorted(missing)))
if FINAL and missing: sys.exit('refusing a final build with blank owner details')
