import React from "react";
import { Steps } from "./Steps";
import { CopyButton } from "./CopyButton";
import { formatKarlAddress } from "./karlAddress";

function Address(props: {
  /** Where mail is saved (decisions/0016). Absent = Google Drive. */
  storage?: "gdrive" | "github" | "dropbox" | "microsoft";
  githubRepo?: string | null;
  karlEmail: string;
  userEmail: string;
  onNext: () => void;
}): React.JSX.Element {
  const karlAddress = formatKarlAddress(props.karlEmail);
  const destination =
    props.storage === "github"
      ? "the inbox folder of your GitHub repo"
      : props.storage === "dropbox"
        ? "the dearkarl folder in your Dropbox"
        : props.storage === "microsoft"
          ? "the dearkarl folder in your OneDrive"
          : "your Drive folder";


  return (
    <>
      <Steps current={2} />

      <div className="card narrow">
        <h1>This is your address</h1>

        <div className="copyrow">
          <code className="mono address">{karlAddress}</code>
          <CopyButton text={karlAddress} attr="address-copy" />
        </div>
        <p className="small">
          One click selects the whole line; the icon copies it.
        </p>

        <p>
          Forward anything here. An article, a note you dictated on the way home,
          a receipt. It shows up as a text file in {destination} within seconds.
        </p>

        <div className="warn">
          <p>
            <b>Keep it to yourself.</b> Only mail from your own addresses gets
            through — anything else is turned away, not saved. That is on by
            default, not a setting.
          </p>
        </div>

        <div className="notice" style={{ marginTop: 18 }}>
          <p style={{ marginBottom: ".6em" }}>
            <b>
              Forward from <code>{props.userEmail}</code>.
            </b>
          </p>
          <p className="small" style={{ marginBottom: 0 }}>
            That is the address you signed in with. Mail from anywhere else is
            turned away before it reaches your{" "}
            {props.storage === "github" ? "repo" : props.storage === "dropbox" ? "Dropbox" : props.storage === "microsoft" ? "OneDrive" : "Drive"}.
          </p>
        </div>

        <div className="btn-row" style={{ marginTop: 22 }}>
          <button className="btn" data-attr="address-next" onClick={props.onNext}>
            Next: connect Claude Code
          </button>
        </div>
      </div>
    </>
  );
}

export default Address;
