import React, { useEffect, useState } from 'react';
import {
  FileText,
  Download,
  Eye,
  Printer,
  X,
  Inbox,
  FileSpreadsheet,
  Loader2,
} from 'lucide-react';
import { getReports } from '../api/analytics';
import { ReportItem } from '../types/itms';

const escapeCsvField = (value: string): string => {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

const triggerDownload = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

const sanitizeFilename = (name: string): string =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const downloadReportsCsv = (reports: ReportItem[], filename: string) => {
  const headers = ['ID', 'Title', 'Type', 'Generated At', 'Period', 'Size', 'Status', 'Summary'];
  const rows = reports.map((r) =>
    [r.id, r.title, r.type, r.generatedAt, r.period, r.size, r.status, r.summary]
      .map(escapeCsvField)
      .join(',')
  );
  const csv = [headers.join(','), ...rows].join('\r\n');
  triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), filename);
};

const wrapText = (text: string, maxChars: number): string[] => {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
};

const escapePdfText = (text: string): string =>
  text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

/** Builds a minimal, valid PDF 1.4 document containing the report details. */
const buildReportPdfBlob = (report: ReportItem): Blob => {
  const lines: Array<{ text: string; size: number; bold?: boolean; gap?: number }> = [
    { text: 'MARGNETRA - Intelligent Transport Monitoring System', size: 15, bold: true, gap: 22 },
    { text: `Report ID: ${report.id}   |   Status: ${report.status}`, size: 10, gap: 20 },
    { text: report.title, size: 13, bold: true, gap: 20 },
    { text: `Category: ${report.type}`, size: 10, gap: 15 },
    { text: `Reporting Period: ${report.period}`, size: 10, gap: 15 },
    { text: `Generated At: ${report.generatedAt}`, size: 10, gap: 15 },
    { text: `Estimated Size: ${report.size}`, size: 10, gap: 24 },
    { text: 'Executive Summary', size: 12, bold: true, gap: 18 },
    ...wrapText(report.summary, 84).map((line) => ({ text: line, size: 10, gap: 15 })),
  ];

  const streamOps: string[] = ['BT'];
  let y = 760;
  for (const line of lines) {
    const font = line.bold ? '/F2' : '/F1';
    streamOps.push(`${font} ${line.size} Tf`);
    streamOps.push(`1 0 0 1 54 ${y} Tm`);
    streamOps.push(`(${escapePdfText(line.text)}) Tj`);
    y -= line.gap ?? 15;
    if (y < 60) break;
  }
  streamOps.push('ET');
  const streamContent = streamOps.join('\n');

  const encoder = new TextEncoder();
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${encoder.encode(streamContent).length} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(encoder.encode(pdf).length);
    pdf += obj;
  }

  const xrefStart = encoder.encode(pdf).length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return new Blob([pdf], { type: 'application/pdf' });
};

const downloadReportPdf = (report: ReportItem) => {
  const filename = `${report.id}-${sanitizeFilename(report.title)}.pdf`;
  triggerDownload(buildReportPdfBlob(report), filename);
};

export const ReportsPage: React.FC = () => {
  const [reportsList, setReportsList] = useState<ReportItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [activeReport, setActiveReport] = useState<ReportItem | null>(null);

  useEffect(() => {
    let mounted = true;
    getReports()
      .then((data) => {
        if (mounted) setReportsList(Array.isArray(data) ? data : []);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="space-y-6 pb-12 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-3xl font-extrabold text-slate-900 font-sans tracking-tight">
            Document & Report Center
          </h2>
          <p className="text-sm text-slate-600 font-normal">
            Official municipal reports generated from MARGANETRA (मार्गनेत्र) bus fleet computer vision and GIS telemetry.
          </p>
        </div>

        {reportsList.length > 0 && (
          <button
            onClick={() => downloadReportsCsv(reportsList, 'margnetra-all-reports.csv')}
            className="btn-secondary text-xs"
          >
            <FileSpreadsheet className="w-4 h-4" /> Export All CSV
          </button>
        )}
      </div>

      {/* Reports List or Loading / Empty State */}
      {loading ? (
        <div className="urbansense-card p-12 text-center space-y-3">
          <Loader2 className="w-6 h-6 animate-spin text-slate-400 mx-auto" />
          <p className="text-xs text-slate-500">Loading municipal reports...</p>
        </div>
      ) : reportsList.length === 0 ? (
        <div className="urbansense-card p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
            <Inbox className="w-6 h-6" />
          </div>
          <h4 className="font-bold text-slate-800 text-base">No reports available</h4>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Generated municipal intelligence summaries and daily digests will appear here when ready.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {reportsList.map((rep) => (
            <div key={rep.id} className="urbansense-card p-6 flex flex-wrap items-center justify-between gap-4 hover:border-slate-300 transition-all">
              <div className="flex items-start gap-4 flex-1 min-w-[280px]">
                <div className="w-10 h-10 rounded-lg bg-slate-100 text-[#1b365d] flex items-center justify-center font-bold">
                  <FileText className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-3">
                    <h3 className="font-bold text-slate-900 text-base">{rep.title}</h3>
                    <span className="px-2.5 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded font-mono font-bold text-[10px]">
                      ● {rep.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed font-sans">{rep.summary}</p>
                  <div className="flex flex-wrap items-center gap-4 text-xs font-mono text-slate-400 pt-1">
                    <span>Type: {rep.type}</span>
                    <span>Period: {rep.period}</span>
                    <span>Generated: {rep.generatedAt}</span>
                    <span>Size: {rep.size}</span>
                    <span>ID: {rep.id}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setActiveReport(rep)}
                  className="btn-secondary text-xs"
                >
                  <Eye className="w-4 h-4" /> View
                </button>
                <button
                  onClick={() => downloadReportsCsv([rep], `${rep.id}-${sanitizeFilename(rep.title)}.csv`)}
                  className="btn-secondary text-xs"
                >
                  <FileSpreadsheet className="w-4 h-4" /> CSV
                </button>
                <button
                  onClick={() => downloadReportPdf(rep)}
                  className="btn-primary text-xs"
                >
                  <Download className="w-4 h-4" /> PDF
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Report Modal Preview */}
      {activeReport && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl overflow-hidden space-y-6 max-h-[90vh] flex flex-col">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div>
                <span className="text-[10px] font-mono font-bold text-slate-500 uppercase">
                  {activeReport.id} • {activeReport.type}
                </span>
                <h3 className="text-2xl font-bold text-slate-900">{activeReport.title}</h3>
                <p className="text-xs text-slate-500 font-mono mt-0.5">
                  Generated {activeReport.generatedAt} • {activeReport.period}
                </p>
              </div>
              <button
                onClick={() => setActiveReport(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6 font-sans text-xs text-slate-700 leading-relaxed">
              <div className="p-4 bg-slate-50 rounded-lg border border-slate-200 space-y-2">
                <h4 className="font-bold text-slate-900 font-mono uppercase text-xs">Executive Summary</h4>
                <p>{activeReport.summary}</p>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  onClick={() => window.print()}
                  className="btn-secondary text-xs"
                >
                  <Printer className="w-4 h-4" /> Print
                </button>
                <button
                  onClick={() =>
                    downloadReportsCsv([activeReport], `${activeReport.id}-${sanitizeFilename(activeReport.title)}.csv`)
                  }
                  className="btn-secondary text-xs"
                >
                  <FileSpreadsheet className="w-4 h-4" /> Download CSV
                </button>
                <button
                  onClick={() => downloadReportPdf(activeReport)}
                  className="btn-primary text-xs"
                >
                  <Download className="w-4 h-4" /> Download PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ReportsPage;
