import React from 'react';
import { ExternalLink } from 'lucide-react';
import { DEFAULT_RISK_CONFIG, OFFICIAL_REFERENCE_DOCS } from '../../config/riskConfig';
import { useAppStore } from '../../stores/useAppStore';

export const MethodologyPage: React.FC = () => {
  const corridor = useAppStore((s) => s.corridor);

  return (
    <div className="h-full overflow-y-auto bg-[#EBE9E1] p-5 lg:p-6 space-y-6 max-w-5xl">
      <div>
        <h1 className="text-xl font-semibold text-[#261410]">Data sources & methodology</h1>
        <p className="mt-1 text-xs text-[#5B423B] leading-relaxed">
          PreSpot is an independent Round 1 hackathon proof of concept. It does not represent an
          officially approved NHAI or MoRTH platform and does not replace physical road safety
          audits.
        </p>
      </div>

      {/* Active Dataset Honesty Card */}
      {corridor && (
        <section className="rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#261410]">Active corridor dataset</h2>
            <span className="text-xs font-mono text-[#8F6504]">
              {corridor.metadata.classificationLabel}
            </span>
          </div>
          <p className="text-xs text-[#261410] leading-relaxed">
            {corridor.metadata.sourceDescription}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-2 border-t border-[#C8C0B0]">
            <div>
              <div className="text-[10px] text-[#5B423B]">Coverage</div>
              <div className="font-mono text-[#261410] tabular-nums">
                {corridor.metadata.totalLengthKm} km ({corridor.metadata.totalSegments} segs)
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#5B423B]">Projected CRS</div>
              <div className="font-mono text-[#261410]">UTM Zone 44N</div>
            </div>
            <div>
              <div className="text-[10px] text-[#5B423B]">Resolution</div>
              <div className="font-mono text-[#261410] tabular-nums">
                {corridor.metadata.segmentResolutionM} m
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#5B423B]">Verified real data?</div>
              <div className="font-mono text-[#8F6504]">
                {corridor.metadata.isVerifiedRealData ? 'Yes' : 'No (demo bundle)'}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Risk Formula */}
      <section className="rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[#261410]">
          Provisional risk ranking formula ({DEFAULT_RISK_CONFIG.version})
        </h2>
        <div className="rounded border border-[#C8C0B0] bg-[#F5F3EC] p-4 font-mono text-sm text-[#C2310C]">
          Risk Score = 100 × (0.70 × E × S + 0.30 × C)
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-[#261410] leading-relaxed">
          <div>
            <div className="font-semibold text-[#AD334D] mb-1">E — Exposure (0 to 1)</div>
            Building density (100 m buffer), distance-decay proximity to schools, hospitals, bus
            stops, commercial establishments, and residential settlements.
          </div>
          <div>
            <div className="font-semibold text-[#8F6504] mb-1">S — Speed Potential (0 to 1)</div>
            Estimated from road straightness index, lane count, and posted speed limit tags. This
            is design speed potential — not measured vehicle speed.
          </div>
          <div>
            <div className="font-semibold text-[#C2310C] mb-1">C — Conflict Potential (0 to 1)</div>
            Intersections, side-road connections, estimated median openings, and pedestrian demand
            proxies. Missing OSM tags are never scored as verified absence.
          </div>
        </div>
        <p className="text-[11px] text-[#5B423B] leading-relaxed border-t border-[#C8C0B0] pt-3">
          Worked example: E = 0.90, S = 0.95, C = 0.80 yields{' '}
          <span className="font-mono text-[#261410]">100 × (0.70 × 0.90 × 0.95 + 0.30 × 0.80) = 83.85</span>{' '}
          (Critical inspection priority). All weights and tier cutoffs (80 / 60 / 40) are
          provisional engineering hypotheses, not scientifically validated standards. Scores are
          inspection priority indicators — never accident probabilities.
        </p>
      </section>

      {/* Official Reference Sources */}
      <section className="rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[#261410]">Official reference documents</h2>
        <div className="divide-y divide-[#DBD5C8]">
          {OFFICIAL_REFERENCE_DOCS.map((doc) => (
            <div key={doc.url} className="py-2.5 flex items-start justify-between gap-4 text-xs">
              <div>
                <div className="font-medium text-[#261410]">{doc.title}</div>
                <div className="text-[#5B423B] mt-0.5">{doc.note}</div>
              </div>
              <a
                href={doc.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#C2310C] hover:underline shrink-0"
              >
                Open PDF <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          ))}
        </div>
      </section>

      {/* Offline Python Pipeline */}
      <section className="rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] p-5 space-y-2.5 text-xs">
        <h2 className="text-sm font-semibold text-[#261410]">Offline Python preprocessing pipeline</h2>
        <p className="text-[#5B423B]">
          Place processed real-world OpenStreetMap / building outputs into{' '}
          <span className="font-mono text-[#261410]">public/data/</span> and the React frontend
          automatically switches from the illustrative demo bundle with zero code changes:
        </p>
        <pre className="rounded border border-[#C8C0B0] bg-[#F5F3EC] p-3 font-mono text-[11px] text-[#261410] overflow-x-auto">
{`python -m venv .venv
pip install -r python/requirements.txt
python python/run_pipeline.py --output public/data`}
        </pre>
      </section>
    </div>
  );
};
