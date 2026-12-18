import { useVersa } from '../context/VersaContext';
import { JobCard, QueueMonitorContent } from './DockedQueuePanel';

export { JobCard };

export function JobDrawer() {
  const { isDrawerOpen, setDrawerOpen } = useVersa();

  if (!isDrawerOpen) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-slate-950/70 backdrop-blur-xs"
      onClick={() => setDrawerOpen(false)}
    >
      <div
        className="w-full max-w-sm h-full bg-[#0D111A] border-l border-slate-800 shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <QueueMonitorContent onClose={() => setDrawerOpen(false)} />
      </div>
    </div>
  );
}
