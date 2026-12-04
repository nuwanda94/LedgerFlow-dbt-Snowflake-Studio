import { ChevronDown, ChevronRight, Download, FileCode2, Folder, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { RepoConfig, RepoFile } from '../shared/repoTemplate';
import type { ActiveTab } from '../types';

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  config: RepoConfig;
  onChangeConfig: (next: RepoConfig) => void;
  files: RepoFile[];
  selectedFilePath: string;
  onSelectFile: (path: string) => void;
  onDownloadZip: () => void;
  isZipping: boolean;
}

interface FolderGroup {
  folder: string;
  items: RepoFile[];
}

export function Sidebar({
  activeTab,
  onSelectTab,
  config,
  onChangeConfig,
  files,
  selectedFilePath,
  onSelectFile,
  onDownloadZip,
  isZipping,
}: SidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});

  const groupedFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? files.filter(
          (f) =>
            f.path.toLowerCase().includes(q) ||
            f.category.toLowerCase().includes(q) ||
            f.description.toLowerCase().includes(q),
        )
      : files;

    const map = new Map<string, RepoFile[]>();
    for (const file of filtered) {
      const idx = file.path.lastIndexOf('/');
      const folder = idx === -1 ? '(root)' : file.path.slice(0, idx);
      const list = map.get(folder) || [];
      list.push(file);
      map.set(folder, list);
    }

    const groups: FolderGroup[] = Array.from(map.entries()).map(([folder, items]) => ({
      folder,
      items,
    }));
    return groups;
  }, [files, searchQuery]);

  const toggleFolder = (folder: string) => {
    setCollapsedFolders((prev) => ({ ...prev, [folder]: !prev[folder] }));
  };

  return (
    <aside className="w-[268px] shrink-0 bg-white border-r border-slate-200 flex flex-col min-h-0">
      {/* Repository Parameters */}
      <div className="p-4 border-b border-slate-200 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold text-slate-900">Repository Parameters</h2>
          <span className="text-xs text-slate-500 tabular-nums">{files.length} files</span>
        </div>

        <div className="space-y-2.5">
          <label className="block">
            <span className="block text-xs text-slate-600 mb-1">Project Slug</span>
            <input
              type="text"
              value={config.projectName}
              onChange={(e) => onChangeConfig({ ...config, projectName: e.target.value })}
              className="w-full px-2.5 py-1.5 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="block text-xs text-slate-600 mb-1">DB Prefix</span>
              <input
                type="text"
                value={config.snowflakeDatabasePrefix}
                onChange={(e) =>
                  onChangeConfig({ ...config, snowflakeDatabasePrefix: e.target.value })
                }
                className="w-full px-2.5 py-1.5 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
              />
            </label>
            <label className="block">
              <span className="block text-xs text-slate-600 mb-1">Warehouse</span>
              <input
                type="text"
                value={config.snowflakeWarehouse}
                onChange={(e) => onChangeConfig({ ...config, snowflakeWarehouse: e.target.value })}
                className="w-full px-2.5 py-1.5 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
              />
            </label>
          </div>
        </div>

        <button
          type="button"
          onClick={onDownloadZip}
          disabled={isZipping}
          className="w-full py-2 px-3 inline-flex items-center justify-center gap-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-md transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          {isZipping ? 'Packaging Archive...' : 'Download ZIP Archive'}
        </button>
      </div>

      {/* Mobile navigation fallback */}
      <div className="md:hidden p-3 border-b border-slate-200 flex flex-wrap gap-1.5">
        {(
          [
            { id: 'ingestion', label: 'Ingestion' },
            { id: 'explorer', label: 'Repo Explorer' },
            { id: 'simulator', label: 'CI Simulator' },
            { id: 'setup', label: 'Setup Guide' },
          ] as Array<{ id: ActiveTab; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onSelectTab(tab.id)}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md ${
              activeTab === tab.id
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 text-slate-700'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Repository File Tree */}
      <div className="p-3 border-b border-slate-200">
        <div className="relative">
          <Search
            className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter repository files..."
            aria-label="Filter repository files"
            className="w-full pl-8 pr-2.5 py-1.5 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {groupedFiles.length === 0 ? (
          <p className="px-2 py-4 text-xs text-slate-500 text-center">No matching files found.</p>
        ) : (
          groupedFiles.map((group) => {
            const isCollapsed = Boolean(collapsedFolders[group.folder]);
            return (
              <div key={group.folder}>
                <button
                  type="button"
                  onClick={() => toggleFolder(group.folder)}
                  className="w-full flex items-center gap-1.5 px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 rounded hover:bg-slate-50 cursor-pointer"
                >
                  {isCollapsed ? (
                    <ChevronRight className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                  )}
                  <Folder className="w-3.5 h-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                  <span className="truncate font-mono text-[11px]">{group.folder}</span>
                </button>

                {!isCollapsed && (
                  <div className="ml-3 pl-2 border-l border-slate-200 space-y-0.5 mt-0.5">
                    {group.items.map((file) => {
                      const fileName = file.path.includes('/')
                        ? file.path.slice(file.path.lastIndexOf('/') + 1)
                        : file.path;
                      const isSelected =
                        activeTab === 'explorer' && selectedFilePath === file.path;
                      return (
                        <button
                          key={file.path}
                          type="button"
                          onClick={() => {
                            onSelectFile(file.path);
                            if (activeTab !== 'explorer') {
                              onSelectTab('explorer');
                            }
                          }}
                          className={`w-full flex items-center gap-2 px-2 py-1.5 text-left text-xs rounded-md transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-blue-50 text-blue-700 font-medium'
                              : 'text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <FileCode2
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isSelected ? 'text-blue-600' : 'text-slate-400'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="truncate font-mono text-[11px]">{fileName}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
