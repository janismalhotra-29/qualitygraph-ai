import { WhatIfSimulatorTab } from "@/components/intelligence/WhatIfSimulatorTab";

export default function WhatIfPage() {
  return (
    <div className="space-y-5">
      <div className="qg-page-header">
        <h1>What-if planner</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">Compare the work and cost of each response before you choose one.</p>
      </div>
      <WhatIfSimulatorTab />
    </div>
  );
}
