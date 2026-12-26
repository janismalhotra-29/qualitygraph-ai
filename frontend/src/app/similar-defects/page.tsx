import { DefectDnaTab } from "@/components/intelligence/DefectDnaTab";

export default function SimilarDefectsPage() {
  return (
    <div className="space-y-5">
      <div className="qg-page-header">
        <h1>Similar defects</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">Pick one bad part and see older ones that look like it. The same kind of mark may come from the same place.</p>
      </div>
      <DefectDnaTab />
    </div>
  );
}
