BEGIN;
CREATE TABLE IF NOT EXISTS public.document_templates (
    slug text PRIMARY KEY,
    name text NOT NULL,
    html text NOT NULL
);

INSERT INTO public.document_templates (slug, name, html)
VALUES ('classic', 'Classic', $template$
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>{{document_title}}</title>
<style>
    body {
      font-family: Georgia, serif;
      background: #f5f5f5;
      margin: 0;
      padding: 0;
    }

    .cv-container {
      max-width: 800px;
      background: #fff;
      margin: 40px auto;
      padding: 40px;
      box-shadow: 0 0 10px rgba(0, 0, 0, 0.1);
      border: 1px solid #ddd;
    }

    h1 {
      text-align: center;
      color: #2a5da8;
      font-size: 32px;
      margin-bottom: 0;
    }

    .line {
      border-top: 2px solid #2a5da8;
      margin: 10px 0 20px;
    }

    .contact {
      text-align: center;
      font-size: 14px;
      margin-bottom: 30px;
    }

    .section-title {
      color: #2a5da8;
      text-transform: uppercase;
      font-size: 16px;
      margin-top: 30px;
      margin-bottom: 10px;
      border-top: 1px solid #2a5da8;
      border-bottom: 1px solid #2a5da8;
      padding: 5px 0;
      text-align: center;
      letter-spacing: 1px;
    }

    p {
      line-height: 1.5;
      margin: 0 0 10px;
    }

    .skills-columns {
      display: flex;
      justify-content: space-between;
      gap: 20px;
      margin-top: 10px;
    }

    .skills-columns ul {
      list-style-type: disc;
      padding-left: 20px;
      margin: 0;
    }

    .job {
      margin-bottom: 20px;
    }

    .job-title {
      font-weight: bold;
    }

    .job-period {
      font-style: italic;
      color: #555;
      font-size: 14px;
      margin-bottom: 5px;
    }

    .education-entry {
      margin-bottom: 15px;
    }
  
  * { box-sizing: border-box; }
  h1 { text-transform: uppercase; }
  .cv-container { margin: 0 auto; min-height: 100vh; overflow-wrap: anywhere; }
  .skills-columns { flex-wrap: wrap; }
  .job, .education-entry { break-inside: avoid; }
  .section-title { break-after: avoid; }
  @media (max-width: 500px) { .cv-container { padding: 20px; } }
  @media print { .cv-container { min-height: 0; border: 0; box-shadow: none; padding: 0; } }
</style>
</head>
<body>
  <main class="cv-container">
    <h1>{{name}}</h1>
    <div class="line"></div>
    <div class="contact">{{contact}}</div>
    {{body}}
  </main>
</body>
</html>
$template$)
ON CONFLICT (slug) DO NOTHING;
COMMIT;
