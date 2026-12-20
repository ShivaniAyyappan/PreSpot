import React from 'react';
import { SegmentDetailsPanel } from '../../components/dashboard/SegmentDetailsPanel';
import { Highway3DScene } from '../../components/highway3d/Highway3DScene';
import { useAppStore } from '../../stores/useAppStore';

export const HighwayExplorerPage: React.FC = () => {
  const selectedSegmentId = useAppStore((s) => s.selectedSegmentId);
  const setAdminView = useAppStore((s) => s.setAdminView);

  return (
    <div className="relative flex h-full w-full overflow-hidden bg-[#EBE9E1]">
      <div className="flex-1 min-w-0 h-full">
        <Highway3DScene onReturnToMap={() => setAdminView('overview')} />
      </div>
      {selectedSegmentId && (
        <div className="hidden lg:block h-full shrink-0">
          <SegmentDetailsPanel
            onViewIn3D={() => {}}
            onViewHistory={() => setAdminView('inspections')}
          />
        </div>
      )}
    </div>
  );
};
