BEGIN;

INSERT INTO public.document_templates (slug, name, html)
VALUES ('modern', 'Modern', $template$
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
  <title>{{document_title}}</title>
  <style>
    :root {
      --accent: #3c5769;
      --accent-dark: #2f4655;
      --line: #cfd8dc;
      --sidebar: #f7f9fb;
    }

    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: #f3f5f7;
      color: #222;
      font: 14px/1.45 Arial, Helvetica, sans-serif;
    }

    .document { max-width: 8.5in; min-height: 11in; margin: auto; background: #fff; overflow-wrap: anywhere; }
    .top-section { display: flex; align-items: center; gap: 16px; background: var(--accent); color: #fff; padding: 28px 36px; }
    .monogram { flex: none; display: grid; place-items: center; min-width: 40px; height: 40px; padding: 4px; border: 1px solid currentColor; font-size: 19px; }
    h1 { margin: 0; font-size: 34px; line-height: 1.1; letter-spacing: .5px; text-transform: uppercase; }
    .columns { display: grid; grid-template-columns: minmax(0, 65fr) minmax(0, 35fr); min-height: calc(11in - 96px); }
    .main-column { padding: 28px 30px 28px 36px; }
    .sidebar { padding: 28px 28px 28px 24px; background: var(--sidebar); border-left: 1px solid var(--line); }
    .contact-item { margin-bottom: 8px; }
    .contact-item strong { display: block; color: var(--accent-dark); font-size: 11px; text-transform: uppercase; }
    .section-title { margin: 22px 0 10px; padding-bottom: 5px; color: var(--accent); border-bottom: 2px solid var(--line); font-size: 13px; letter-spacing: .8px; text-transform: uppercase; break-after: avoid; }
    .main-column > .section-title:first-child { margin-top: 0; }
    p { margin: 0 0 8px; }
    ul { margin: 4px 0 10px; padding-left: 18px; }
    li { margin-bottom: 4px; }
    .job, .education-entry { margin-bottom: 14px; break-inside: avoid; }
    .job-title { font-weight: bold; }
    .job-period { color: #555; font-style: italic; }

    @media screen and (max-width: 520px) {
      .columns { grid-template-columns: 1fr; min-height: auto; }
      .top-section, .main-column, .sidebar { padding: 20px; }
      .sidebar { border-left: 0; border-top: 1px solid var(--line); }
      h1 { font-size: 27px; }
    }

    @media print {
      .document, .columns { min-height: 0; }
      .top-section, .sidebar { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    }
  </style>
</head>
<body>
  <main class="document">
    <header class="top-section">
      <span class="monogram" aria-hidden="true">{{initials}}</span>
      <h1>{{name}}</h1>
    </header>
    <div class="columns">
      <div class="main-column">{{main_content}}</div>
      <aside class="sidebar">{{sidebar_content}}</aside>
    </div>
  </main>
</body>
</html>
$template$)
ON CONFLICT (slug) DO NOTHING;

COMMIT;
