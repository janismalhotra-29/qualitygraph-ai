"use client";

import { useMemo } from "react";
import Link from "next/link";
import { compareReadings, type Band, type ReadingLink } from "@/engine/readings";
import { usePlant } from "@/lib/usePlant";

const TONES: Record<ReadingLink["strength"], string> = {
  "Clear link": "border-fault-line bg-fault-wash text-fault",
  "Possible link": "border-warn-line bg-warn-wash text-warn",
  "No clear link": "border-line bg-surface text-muted",
};

const spaced = (name: string) => name.replace(/_/g, " ");
const sentence = (name: string) => spaced(name).replace(/^./, (letter) => letter.toUpperCase());
const amount = (n: number) => n.toLocaleString("en-IN");
const range = ({ from, to }: Band) => (from === to ? amount(from) : `${amount(from)} to ${amount(to)}`);

export default function MachineSettingsPage() {
  const { plant, error } = usePlant();
  const links = useMemo(() => plant && compareReadings(plant), [plant]);
  const clear = links?.filter((link) => link.strength === "Clear link") ?? [];
  const possible = links?.filter((link) => link.strength === "Possible link") ?? [];
  const named = clear.length > 0 ? clear : possible;

  return (
    <div className="space-y-5">
      <div className="qg-page-header">
        <h1>Machine settings</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Speed, temperature, pressure and other measurements, compared between good and bad parts.
        </p>
      </div>
      {error && (
        <p role="alert" className="rounded-md border border-fault-line bg-fault-wash p-4 text-sm text-fault">
          {error}
        </p>
      )}
      {links?.length === 0 && (
        <section className="qg-panel p-8">
          <h2 className="qg-display text-2xl">No measurements yet</h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
            If your sheet has columns such as speed, temperature or pressure, import it and tick them. At least 30 parts with a
            measurement are needed. To see an example, pick “Printing plant, USA” at the top.
          </p>
          <Link href="/import" className="qg-btn-signal mt-5 inline-block px-5 py-2.5 text-sm">
            Import from Excel
          </Link>
        </section>
      )}
      {links && links.length > 0 && (
        <>
          <section aria-labelledby="settings-verdict" className="qg-graphite qg-on-dark p-6 lg:p-8">
            <h2 id="settings-verdict" className="qg-display text-3xl">
              {clear.length > 0
                ? `Check the ${clear.map((link) => spaced(link.name)).join(" and the ")}`
                : possible.length > 0
                  ? `No clear answer, but watch the ${possible.map((link) => spaced(link.name)).join(" and the ")}`
                  : "No setting stands out"}
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-steel-100">
              {named.length > 0
                ? named.map((link) => `Bad parts are more common when ${spaced(link.name)} is ${link.worseWhen}.`).join(" ")
                : "The differences are small enough to be luck."}{" "}
              Parts are only compared with others from the same machine, so one bad machine cannot make a setting look guilty.
              {" "}
              {clear.length > 0 ? "This is a link, not proof." : "More parts are needed to be sure."}
            </p>
            {named.length > 0 && (
              <Link href="/experiments" className="qg-btn-signal mt-6 inline-block px-5 py-2.5 text-sm">
                Test it before changing it
              </Link>
            )}
          </section>
          <section aria-labelledby="all-settings" className="qg-panel overflow-hidden">
            <div className="border-b border-line px-5 py-4">
              <h2 id="all-settings" className="qg-display text-xl">
                Everything that was compared
              </h2>
              <p className="mt-1 text-sm text-muted">Bad parts at low, middle and high values.</p>
            </div>
            <ul className="divide-y divide-line">
              {links.map((link) => (
                <Setting key={link.name} link={link} />
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}

function Setting({ link }: { link: ReadingLink }) {
  return (
    <li className="grid items-center gap-4 px-5 py-4 md:grid-cols-[13rem_minmax(0,1fr)]">
      <div>
        <h3 className="font-semibold">{sentence(link.name)}</h3>
        <p className="mt-0.5 text-xs text-muted">{amount(link.parts)} parts measured</p>
        <span className={`mt-2 inline-block rounded border px-2.5 py-0.5 text-xs font-medium ${TONES[link.strength]}`}>
          {link.strength}
        </span>
      </div>
      <dl className="space-y-1.5 text-sm">
        {link.bands.map((band) => (
          <div key={band.from} className="grid grid-cols-[8.5rem_minmax(0,1fr)] items-center gap-3">
            <dt className="font-data text-muted">{range(band)}</dt>
            <dd className="flex items-center gap-3">
              <span className="h-3 flex-1 rounded-sm bg-wash" aria-hidden="true">
                <span
                  className={`block h-3 rounded-sm ${link.strength === "Clear link" ? "bg-fault" : "bg-steel-300"}`}
                  style={{ width: `${band.ratePct}%` }}
                />
              </span>
              <span className="w-28 whitespace-nowrap">
                <span className="font-data font-semibold">{band.ratePct}%</span>{" "}
                <span className="text-xs text-muted">
                  {band.defective} of {band.total}
                </span>
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </li>
  );
}
