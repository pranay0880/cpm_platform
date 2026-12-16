import { extensionOf } from '@/lib/attachments/rules';

type Kind = 'pdf' | 'word' | 'excel' | 'powerpoint' | 'csv' | 'image' | 'text' | 'json' | 'zip' | 'other';

const KIND_BY_EXTENSION: Record<string, Kind> = {
  pdf: 'pdf',
  doc: 'word',
  docx: 'word',
  xls: 'excel',
  xlsx: 'excel',
  ppt: 'powerpoint',
  pptx: 'powerpoint',
  csv: 'csv',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  txt: 'text',
  log: 'text',
  json: 'json',
  zip: 'zip',
};

/** Label on the badge and its colour (Tailwind text colour; the badge fills with currentColor). */
const STYLE: Record<Kind, { label: string | null; color: string; name: string }> = {
  pdf: { label: 'PDF', color: 'text-red-600', name: 'PDF document' },
  word: { label: 'DOC', color: 'text-blue-600', name: 'Word document' },
  excel: { label: 'XLS', color: 'text-green-700', name: 'Excel spreadsheet' },
  powerpoint: { label: 'PPT', color: 'text-orange-600', name: 'PowerPoint presentation' },
  csv: { label: 'CSV', color: 'text-emerald-600', name: 'CSV file' },
  image: { label: null, color: 'text-violet-600', name: 'Image' },
  text: { label: 'TXT', color: 'text-zinc-500', name: 'Text file' },
  json: { label: '{ }', color: 'text-amber-600', name: 'JSON file' },
  zip: { label: 'ZIP', color: 'text-yellow-700', name: 'ZIP archive' },
  other: { label: null, color: 'text-zinc-500', name: 'File' },
};

/** Page-shaped icon with a coloured badge for the attachment's file type. Decorative: the file name says the type. */
export function FileTypeIcon({ fileName }: { fileName: string }) {
  const kind = KIND_BY_EXTENSION[extensionOf(fileName)] ?? 'other';
  const { label, color } = STYLE[kind];
  return (
    <svg width="22" height="24" viewBox="0 0 22 24" aria-hidden="true" className={`shrink-0 ${color}`}>
      {/* Page with folded corner. */}
      <path d="M4 1h9.5L19 6.5V22a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1z" fill="white" stroke="#a1a1aa" />
      <path d="M13.5 1v5.5H19" fill="none" stroke="#a1a1aa" strokeLinejoin="round" />
      {kind === 'image' ? (
        <>
          <rect x="1" y="11" width="16" height="9" rx="1.5" fill="currentColor" />
          <circle cx="5" cy="14" r="1.3" fill="white" />
          <path d="M2.5 19l4-3.5 2.5 2 3-3 3.5 4.5z" fill="white" />
        </>
      ) : label ? (
        <>
          <rect x="0.5" y="11.5" width="17" height="8" rx="1.5" fill="currentColor" />
          <text
            x="9"
            y="17.6"
            textAnchor="middle"
            fontSize="6"
            fontWeight="700"
            fontFamily="system-ui, sans-serif"
            fill="white"
          >
            {label}
          </text>
        </>
      ) : (
        <path d="M7 12h8M7 15h8M7 18h5" stroke="#a1a1aa" strokeLinecap="round" />
      )}
    </svg>
  );
}

/** Human name of the file type, e.g. "PDF document", for screen readers. */
export function fileTypeName(fileName: string): string {
  return STYLE[KIND_BY_EXTENSION[extensionOf(fileName)] ?? 'other'].name;
}
