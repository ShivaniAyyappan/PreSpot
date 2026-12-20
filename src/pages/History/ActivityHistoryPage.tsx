import React from 'react';
import { useAppStore } from '../../stores/useAppStore';

export const ActivityHistoryPage: React.FC = () => {
  const activityEvents = useAppStore((s) => s.activityEvents);
  const selectSegment = useAppStore((s) => s.selectSegment);
  const setAdminView = useAppStore((s) => s.setAdminView);

  return (
    <div className="h-full overflow-y-auto bg-[#EBE9E1] p-5 lg:p-6 space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-[#261410]">Activity history</h1>
        <p className="mt-1 text-xs text-[#5B423B]">
          Local operational audit log across validation snapshots, inspections, reports, and
          corrective actions.
        </p>
      </div>

      <div className="rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] divide-y divide-[#DBD5C8]">
        {activityEvents.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#5B423B]">No events recorded yet.</div>
        ) : (
          activityEvents.map((ev) => (
            <div key={ev.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-xs">
              <div className="space-y-0.5 min-w-0">
                <div className="font-medium text-[#261410]">{ev.title}</div>
                <div className="text-[#5B423B]">{ev.description}</div>
                <div className="text-[10px] text-[#745A52]">
                  {ev.actorName} · {ev.category}
                  {ev.segmentId && (
                    <>
                      {' · '}
                      <button
                        type="button"
                        onClick={() => {
                          selectSegment(ev.segmentId!, true);
                          setAdminView('overview');
                        }}
                        className="font-mono text-[#C2310C] hover:underline cursor-pointer"
                      >
                        {ev.segmentId}
                      </button>
                    </>
                  )}
                </div>
              </div>
              <span className="font-mono text-[10px] text-[#5B423B] shrink-0 tabular-nums">
                {new Date(ev.timestamp).toLocaleString()}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
