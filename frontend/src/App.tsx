import { CommandPalette } from './components/CommandPalette';
import { JobDrawer } from './components/JobDrawer';
import { PinLockScreen } from './components/PinLockScreen';
import { Sidebar } from './components/Sidebar';
import { ToastStack } from './components/ToastStack';
import { Topbar } from './components/Topbar';
import { VersaLogo } from './components/VersaLogo';
import { VersaProvider, useVersa } from './context/VersaContext';
import { MediaDownloaderTool } from './tools/MediaDownloaderTool';
import { DashboardView } from './views/DashboardView';

function VersaShell() {
  const { auth, loadingAuth, activeToolId } = useVersa();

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
    <div className="min-h-screen flex">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <Topbar />
        <main className="flex-1 px-4 sm:px-7 py-6 sm:py-8">
          {activeToolId === 'downloader' ? <MediaDownloaderTool /> : <DashboardView />}
        </main>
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
