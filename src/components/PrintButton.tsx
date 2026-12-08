"use client";

// Browsers can "Print to PDF" from the native print dialog, so a downloadable
// PDF needs no extra library — this just opens that dialog on a page styled
// for print (see the print: Tailwind classes around it).
export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="print:hidden rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
    >
      Download as PDF
    </button>
  );
}
