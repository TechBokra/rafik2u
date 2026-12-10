"""Builds the static Rafiq website: wraps site/src/<page>.html bodies in the shared shell → site/dist/.
No dependencies. `python3 site/build.py` — then review site/dist/ (or the preview link) before any publishing.
Set RAFIQ_SITE_FINAL=1 only after owner approval: it removes the draft banner and the noindex tag."""
import os, pathlib, re
ROOT = pathlib.Path(__file__).parent
FINAL = os.environ.get('RAFIQ_SITE_FINAL') == '1'
PAGES = [  # file, nav label, <title>, search summary
  ('index', 'الرئيسية', 'رفيق — رفيقك في حفظ القرآن', 'Home page of Rafiq, a free Arabic Quran memorization app for individual learners by Tech Bokra. Explains what the app does, its principles and status, with a deep green and gold mushaf-cover look.'),
  ('sources', 'المصادر والحقوق', 'المصادر والحقوق — رفيق', 'Quran text, fonts and recitation sources used by Rafiq, with attribution, per-recitation rights status and Quran Foundation registration information.'),
  ('privacy', 'الخصوصية', 'سياسة الخصوصية — رفيق', 'Privacy policy of the Rafiq Quran memorization app, describing exactly what data is stored on the device and in an optional account.'),
  ('terms', 'شروط الاستخدام', 'شروط الاستخدام — رفيق', 'Terms of use of the free, non-commercial Rafiq Quran memorization app.'),
  ('support', 'الدعم والتواصل', 'الدعم والتواصل — رفيق', 'Support and contact page for Rafiq: how to get help, report a problem in the Quran text or audio, or request account deletion.'),
]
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
<meta name="description" content="رفيق: تطبيق مجاني غير ربحي يساعدك على حفظ القرآن الكريم ومراجعته يومًا بيوم. مبادرة مجتمعية من Tech Bokra.">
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
{body}
</main>
<footer class="band"><div class="wrap cols">
<div><strong>رفيق</strong><br>مبادرة مجتمعية مجانية غير ربحية من Tech Bokra، انطلقت من فكرة الأستاذ عمر.</div>
<div><a href="privacy.html">سياسة الخصوصية</a><br><a href="terms.html">شروط الاستخدام</a><br><a href="sources.html">المصادر والحقوق</a></div>
<div><a href="support.html">الدعم والتواصل</a><br>لا إعلانات، ولا اشتراكات، ولا تتبّع.</div>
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
