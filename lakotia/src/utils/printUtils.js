const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export function printRecord(title, fields = [], subtitle = "") {
  const win = window.open("", "_blank", "width=800,height=600");
  if (!win) {
    alert("Please allow popups to print.");
    return;
  }

  const rowsHtml = fields
    .map(
      ({ label, value }) =>
        `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value ?? "-")}</td></tr>`
    )
    .join("");

  const html = `
    <html>
      <head>
        <title>${escapeHtml(title)}</title>
        <style>
          body { font-family: Arial, sans-serif; padding: 24px; color: #222; }
          h2 { margin: 0 0 6px; }
          p.sub { color: #555; margin: 0 0 16px; }
          table { width: 100%; border-collapse: collapse; margin-top: 12px; }
          th, td { border: 1px solid #ccc; padding: 8px 10px; text-align: left; font-size: 13px; }
          th { background: #f4f4f4; width: 32%; }
        </style>
      </head>
      <body>
        <h2>${escapeHtml(title)}</h2>
        ${subtitle ? `<p class="sub">${escapeHtml(subtitle)}</p>` : ""}
        <table>${rowsHtml}</table>
        <script>window.onload = function() { window.print(); };</script>
      </body>
    </html>
  `;

  win.document.open();
  win.document.write(html);
  win.document.close();
}

export function printCurrentPage() {
  window.print();
}
