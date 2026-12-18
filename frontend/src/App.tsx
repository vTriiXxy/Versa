import { CommandPalette } from './components/CommandPalette';
import { DockedQueuePanel } from './components/DockedQueuePanel';
import { IconRail } from './components/IconRail';
import { JobDrawer } from './components/JobDrawer';
import { PinLockScreen } from './components/PinLockScreen';
import { ToastStack } from './components/ToastStack';
import { TopTabsBar } from './components/TopTabsBar';
import { VersaLogo } from './components/VersaLogo';
import { VersaProvider, useVersa } from './context/VersaContext';
import { ImageConverterTool } from './tools/ImageConverterTool';
import { LocalMediaStudioTool } from './tools/LocalMediaStudioTool';
import { MediaDownloaderTool } from './tools/MediaDownloaderTool';
import { OfficeToPdfTool } from './tools/OfficeToPdfTool';
import { PdfOrganizerTool } from './tools/PdfOrganizerTool';
import { PdfToImagesTool } from './tools/PdfToImagesTool';
import { QrStudioTool } from './tools/QrStudioTool';
import { DashboardView } from './views/DashboardView';

function VersaShell() {
  const { auth, loadingAuth, activeToolId, openTabs } = useVersa();

  if (loadingAuth) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3">
        <VersaLogo size={44} className="animate-pulse" />
        <p className="text-xs font-semibold tracking-widest uppercase text-slate-400">
          Iniciando Versa...
        </p>
      </div>
    );
  }

  if (auth?.auth_required && !auth.authenticated) {
    return <PinLockScreen />;
  }

  return (
    <div className="h-screen flex overflow-hidden">
      <IconRail />

      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <TopTabsBar />

        <div className="flex-1 flex min-h-0">
          <main className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 sm:py-6 min-w-0">
            <div className={activeToolId === null ? 'block' : 'hidden'}>
              <DashboardView />
            </div>

            {openTabs.includes('downloader') && (
              <div className={activeToolId === 'downloader' ? 'block' : 'hidden'}>
                <MediaDownloaderTool />
              </div>
            )}

            {openTabs.includes('qr-studio') && (
              <div className={activeToolId === 'qr-studio' ? 'block' : 'hidden'}>
                <QrStudioTool />
              </div>
            )}

            {openTabs.includes('image-converter') && (
              <div className={activeToolId === 'image-converter' ? 'block' : 'hidden'}>
                <ImageConverterTool />
              </div>
            )}

            {openTabs.includes('pdf-to-image') && (
              <div className={activeToolId === 'pdf-to-image' ? 'block' : 'hidden'}>
                <PdfToImagesTool />
              </div>
            )}

            {openTabs.includes('pdf-organizer') && (
              <div className={activeToolId === 'pdf-organizer' ? 'block' : 'hidden'}>
                <PdfOrganizerTool />
              </div>
            )}

            {openTabs.includes('office-to-pdf') && (
              <div className={activeToolId === 'office-to-pdf' ? 'block' : 'hidden'}>
                <OfficeToPdfTool />
              </div>
            )}

            {openTabs.includes('local-media-studio') && (
              <div className={activeToolId === 'local-media-studio' ? 'block' : 'hidden'}>
                <LocalMediaStudioTool />
              </div>
            )}
          </main>

          <DockedQueuePanel />
        </div>
      </div>

      <JobDrawer />
      <CommandPalette />
      <ToastStack />
    </div>
  );
}

export default function App() {
  return (
    <VersaProvider>
      <VersaShell />
    </VersaProvider>
  );
}
