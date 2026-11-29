import { useEffect, useState } from "react";
import { getBuildNotes, setBuildNotes } from "./server";

/**
 * The account page's build-notes switch (decisions 0011): where consent is
 * given after sign-up, and withdrawn at any time. Unticked means no row.
 */
export function BuildNotes() {
  const [subscribed, setSubscribed] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    getBuildNotes().then((v) => {
      if (v === null) setError("Couldn't load this setting. Reload the page to try again.");
      else setSubscribed(v);
    });
  }, []);

  const toggle = async (next: boolean) => {
    setError("");
    setSaving(true);
    const saved = await setBuildNotes(next);
    setSaving(false);
    if (saved === null) setError("Couldn't save that. Please try again.");
    else setSubscribed(saved);
  };

  return (
    <>
      <h2>Build notes</h2>
      <label className="optin" style={{ marginTop: 0 }}>
        <input
          type="checkbox"
          name="build-notes"
          checked={subscribed ?? false}
          disabled={subscribed === null || saving}
          onChange={(e) => toggle(e.target.checked)}
        />
        <span className="optin-t">
          Send me build notes, now and then.
          <span className="optin-d">
            Occasional email about what changed. Nothing to do with running the
            product. Untick it any time and your address comes off the list.
          </span>
        </span>
      </label>
      {error && (
        <p role="alert" className="small">
          {error}
        </p>
      )}
    </>
  );
}
