BEGIN;

INSERT INTO public.document_templates (slug, name, html)
VALUES ('slate', 'Slate', $template$
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
  <title>{{document_title}}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; background: #f3f5f7; color: #202020; font: 14px/1.45 Tahoma, Arial, sans-serif; }
    .document { max-width: 8.5in; min-height: 11in; margin: auto; background: #fff; overflow-wrap: anywhere; }
    .top-container { background: #4a4a4a; color: white; padding: 22px 28px; }
    .top-container h1 { margin: 0; font-size: 34px; line-height: 1.12; text-transform: uppercase; }
    .cntc-wrapper { background: #cd8b00; color: #231702; padding: 8px 28px; }
    .parent-container { padding: 16px 28px 24px; }
    .section-title { border-top: 2px solid #4a4a4a; margin: 16px 0 7px; padding-top: 5px; font-size: 13px; text-transform: uppercase; letter-spacing: .5px; break-after: avoid; }
    .section-title:first-child { border-top: 0; margin-top: 0; padding-top: 0; }
    p { margin: 0 0 7px; }
    ul { padding-left: 18px; margin: 3px 0 8px; }
    .skills-columns { display: flex; flex-wrap: wrap; gap: 0 20px; }
    .job, .education-entry { margin-bottom: 12px; break-inside: avoid; }
    .job-title { font-weight: bold; }
    .job-period { color: #555; font-style: italic; }
    @media screen and (max-width: 520px) {
      .top-container, .cntc-wrapper, .parent-container { padding-inline: 16px; }
      .top-container h1 { font-size: 26px; }
    }
    @media print {
      .document { min-height: 0; }
      .top-container, .cntc-wrapper { print-color-adjust: exact; }
      .top-container { padding: 10px 14px; }
      .cntc-wrapper { padding: 5px 14px; }
      .parent-container { padding: 9px 14px 0; }
    }
  </style>
</head>
<body>
  <main class="document">
    <header class="top-container"><h1>{{name}}</h1></header>
    <div class="cntc-wrapper">{{contact}}</div>
    <div class="parent-container">{{body}}</div>
  </main>
</body>
</html>
$template$)
ON CONFLICT (slug) DO NOTHING;

COMMIT;
