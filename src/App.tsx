import JSZip from 'jszip';
import { useMemo, useState } from 'react';
import { CiSimulatorView } from './components/CiSimulatorView';
import { IngestionView } from './components/IngestionView';
import { PublishGitHubModal } from './components/PublishGitHubModal';
import { RepoExplorerView } from './components/RepoExplorerView';
import { SetupGuideView } from './components/SetupGuideView';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import {
  buildRepoFiles,
  DEFAULT_REPO_CONFIG,
  sanitizeIdentifier,
  type RepoConfig,
} from './shared/repoTemplate';
import type { ActiveTab } from './types';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('ingestion');
  const [config, setConfig] = useState<RepoConfig>(DEFAULT_REPO_CONFIG);
  const [selectedFilePath, setSelectedFilePath] = useState('README.md');
  const [publishOpen, setPublishOpen] = useState(false);
  const [isZipping, setIsZipping] = useState(false);

  const files = useMemo(() => buildRepoFiles(config), [config]);

  const handleDownloadZip = async () => {
    setIsZipping(true);
    try {
      const zip = new JSZip();
      const slug = sanitizeIdentifier(config.projectName, 'fintech_ledger_dbt').toLowerCase();
      const rootFolder = zip.folder(slug);
      if (rootFolder) {
        for (const file of files) {
          rootFolder.file(file.path, file.content);
        }
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${slug}.zip`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
    } finally {
      setIsZipping(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenPublish={() => setPublishOpen(true)}
      />

      <div className="flex-1 flex min-h-0">
        <Sidebar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          config={config}
          onChangeConfig={setConfig}
          files={files}
          selectedFilePath={selectedFilePath}
          onSelectFile={setSelectedFilePath}
          onDownloadZip={handleDownloadZip}
          isZipping={isZipping}
        />

        <main className="flex-1 min-w-0 overflow-y-auto">
          {activeTab === 'ingestion' && <IngestionView config={config} />}
          {activeTab === 'explorer' && (
            <RepoExplorerView
              files={files}
              selectedFilePath={selectedFilePath}
              onSelectFile={setSelectedFilePath}
              onDownloadZip={handleDownloadZip}
              isZipping={isZipping}
            />
          )}
          {activeTab === 'simulator' && <CiSimulatorView config={config} />}
          {activeTab === 'setup' && <SetupGuideView config={config} />}
        </main>
      </div>

      <PublishGitHubModal
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
        config={config}
        onDownloadZip={handleDownloadZip}
      />
    </div>
  );
}
