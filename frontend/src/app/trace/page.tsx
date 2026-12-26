import { BlastRadiusTab } from "@/components/intelligence/BlastRadiusTab";

export default function TracePage() {
  return (
    <div className="space-y-5">
      <div className="qg-page-header">
        <h1>Trace the spread</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">Start from one bad lot, machine or supplier and follow it to every batch it touched.</p>
      </div>
      <BlastRadiusTab />
    </div>
  );
}
