import React from 'react';
import { Smartphone } from 'lucide-react';
import { isInspectionOpen } from '../../features/inspection/workflow';
import { useAppStore } from '../../stores/useAppStore';
import type { Officer } from '../../types';

export const FieldOfficersPage: React.FC = () => {
  const officers = useAppStore((s) => s.officers);
  const inspections = useAppStore((s) => s.inspections);
  const updateOfficerAvailability = useAppStore((s) => s.updateOfficerAvailability);
  const switchRole = useAppStore((s) => s.switchRole);

  return (
    <div className="h-full overflow-y-auto bg-[#EBE9E1] p-5 lg:p-6 space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-[#261410]">Field officers</h1>
        <p className="mt-1 text-xs text-[#5B423B]">
          Sample Tamil Nadu inspection officer accounts. Base locations shown are static
          demonstration positions — live officer tracking is not claimed.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {officers.map((officer) => {
          const pending = inspections.filter(
            (i) => i.assignedOfficerId === officer.id && isInspectionOpen(i.status)
          ).length;
          const completedLocal = inspections.filter(
            (i) => i.assignedOfficerId === officer.id && !isInspectionOpen(i.status)
          ).length;

          return (
            <div
              key={officer.id}
              className="rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] p-5 space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-[#261410]">{officer.name}</h2>
                  <div className="mt-0.5 text-xs text-[#5B423B]">
                    {officer.roleTitle} · <span className="font-mono">{officer.employeeId}</span>
                  </div>
                </div>
                <select
                  aria-label={`Availability for ${officer.name}`}
                  value={officer.availability}
                  onChange={(e) =>
                    updateOfficerAvailability(officer.id, e.target.value as Officer['availability'])
                  }
                  className="rounded border border-[#C8C0B0] bg-[#F5F3EC] px-2 py-1 text-[11px] text-[#261410]"
                >
                  <option value="AVAILABLE">Available</option>
                  <option value="BUSY">Busy</option>
                  <option value="ON_LEAVE">On leave</option>
                </select>
              </div>

              <div className="grid grid-cols-3 gap-2 border-y border-[#C8C0B0] py-2.5 text-center">
                <div>
                  <div className="font-mono text-base font-semibold text-[#8F6504] tabular-nums">
                    {pending}
                  </div>
                  <div className="text-[10px] text-[#5B423B]">Pending</div>
                </div>
                <div>
                  <div className="font-mono text-base font-semibold text-[#2B7A63] tabular-nums">
                    {officer.completedCount + completedLocal}
                  </div>
                  <div className="text-[10px] text-[#5B423B]">Completed</div>
                </div>
                <div>
                  <div className="text-xs font-medium text-[#261410] truncate mt-1">
                    {officer.jurisdiction.replace(' Division', '')}
                  </div>
                  <div className="text-[10px] text-[#5B423B]">Division</div>
                </div>
              </div>

              <div className="text-[11px] text-[#5B423B] space-y-0.5">
                <div>Sample base: {officer.sampleLocationLabel}</div>
                <div className="font-mono">
                  {officer.sampleLocation[1].toFixed(4)}, {officer.sampleLocation[0].toFixed(4)} · Sample account
                </div>
              </div>

              <button
                type="button"
                onClick={() => switchRole('FIELD_OFFICER', officer.id)}
                className="inline-flex items-center gap-2 rounded border border-[#C8C0B0] bg-[#FFE4EA] px-3 py-1.5 text-xs font-medium text-[#C2310C] hover:border-[#E43D12] transition-colors cursor-pointer"
              >
                <Smartphone className="w-3.5 h-3.5" />
                Open mobile view as {officer.name.split(' ')[0]}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
