import { Check, Copy, Download } from 'lucide-react';
import { useState } from 'react';
import type { RepoFile, RepoFileCategory } from '../shared/repoTemplate';

interface RepoExplorerViewProps {
  files: RepoFile[];
  selectedFilePath: string;
  onSelectFile: (path: string) => void;
  onDownloadZip: () => void;
  isZipping: boolean;
}

const CATEGORIES: Array<'All' | RepoFileCategory> = [
  'All',
  'Docs',
  'GitHub Actions',
  'SQLFluff',
  'Ingestion',
  'dbt Core',
  'Models & Tests',
  'Scripts & Seeds',
];

export function RepoExplorerView({
  files,
  selectedFilePath,
  onSelectFile,
  onDownloadZip,
  isZipping,
}: RepoExplorerViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<'All' | RepoFileCategory>('All');
  const [copied, setCopied] = useState(false);

  const visibleFiles =
    categoryFilter === 'All' ? files : files.filter((f) => f.category === categoryFilter);
  const activeFile = files.find((f) => f.path === selectedFilePath) || visibleFiles[0] || files[0];

  const lines = activeFile ? activeFile.content.split('\n') : [];

  const handleCopy = async () => {
    if (!activeFile) return;
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  return (
    <div className="p-6 max-w-[1320px] mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Repository Explorer</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
            <span>Local git repository ready</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{files.length} generated files</span>
            <span aria-hidden="true">·</span>
            <span>Includes GitHub Actions, SQLFluff, Ingestion &amp; dbt models</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onDownloadZip}
          disabled={isZipping}
          className="px-4 py-2 inline-flex items-center gap-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          {isZipping ? 'Building ZIP...' : 'Download Full Repo ZIP'}
        </button>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => {
              setCategoryFilter(cat);
              const firstInCat =
                cat === 'All' ? files[0] : files.find((f) => f.category === cat);
              if (firstInCat) onSelectFile(firstInCat.path);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              categoryFilter === cat
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Split Quick List + Code Viewer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
            Files in {categoryFilter} ({visibleFiles.length})
          </div>
          <div className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
            {visibleFiles.map((file) => {
              const isSelected = activeFile?.path === file.path;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => onSelectFile(file.path)}
                  className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                    isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div
                    className={`text-xs font-mono truncate ${
                      isSelected ? 'text-blue-700 font-semibold' : 'text-slate-900 font-medium'
                    }`}
                  >
                    {file.path}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1 line-clamp-2">
                    {file.description}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
          {activeFile && (
            <>
              <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
                <div className="min-w-0">
                  <div className="text-xs font-mono font-semibold text-slate-900 truncate">
                    {activeFile.path}
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5 tabular-nums">
                    <span>{activeFile.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeFile.language.toUpperCase()}</span>
                    <span aria-hidden="true">·</span>
                    <span>{lines.length} lines</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleCopy}
                  className="px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      Copy File
                    </>
                  )}
                </button>
              </div>

              <div className="overflow-x-auto max-h-[600px] bg-slate-950 text-slate-100 p-4">
                <table className="w-full border-collapse font-mono text-xs leading-relaxed">
                  <tbody>
                    {lines.map((line, idx) => (
                      <tr key={idx} className="hover:bg-slate-900/70">
                        <td className="pr-4 text-right select-none text-slate-500 w-10 align-top tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="whitespace-pre text-slate-100">{line || ' '}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
