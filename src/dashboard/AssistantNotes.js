import { useState, useEffect, useCallback } from 'react';
import { listKnowledge, saveKnowledge, deleteKnowledge, listAssistantGaps, dismissGap } from '../backend';
import { IPlus, IEdit, ITrash, ICheck, IChat } from '../components/Icons';
import { toast, Spinner, Empty, Confirm } from '../components/Ui';
import { date } from '../lib/format';

/** Matches NOTE_LIMIT in the assistant function — every note rides on every message. */
const MAX_NOTES = 30;
const MAX_TOPIC = 80;
const MAX_BODY = 600;

const EXAMPLES = [
  ['Part exchange', 'We take part exchange on anything, including bikes and vans. Bring the V5 and we’ll value it the same day.'],
  ['Where to park', 'There’s free customer parking behind the showroom — come in off Mill Lane, not the main road.'],
  ['Warranty', 'Every car leaves with 12 months’ MOT and 6 months’ parts-and-labour warranty. We can extend it to 2 years for £349.'],
];

/**
 * Things the assistant couldn't know on its own, written by the people who do
 * know. It reads them on every conversation and answers from them.
 *
 * The other half of this page is the list of questions it had to turn away —
 * the only honest answer to "what should I write a note about?", since every
 * line of it is something a real visitor actually wanted.
 */
export default function AssistantNotes({ dealership }) {
  const [rows, setRows] = useState(null);
  const [gaps, setGaps] = useState([]);
  const [editing, setEditing] = useState(null);   // { id?, topic, body } | null
  const [confirmDel, setConfirmDel] = useState(null);

  const load = useCallback(async () => {
    const [n, g] = await Promise.all([
      listKnowledge(dealership.id),
      listAssistantGaps(dealership.id).catch(() => []),
    ]);
    setRows(n);
    setGaps(g);
  }, [dealership.id]);

  useEffect(() => { load(); }, [load]);

  const full = rows !== null && rows.length >= MAX_NOTES;

  const toggle = async (note) => {
    try {
      await saveKnowledge({ ...note, dealershipId: dealership.id, enabled: !note.enabled });
      await load();
      toast(note.enabled ? 'The assistant will stop using that' : 'Back on', 'success');
    } catch (e) { toast(e.message, 'error'); }
  };

  const remove = async () => {
    try { await deleteKnowledge(confirmDel.id); await load(); toast('Deleted', 'info'); }
    catch (e) { toast(e.message, 'error'); }
    setConfirmDel(null);
  };

  const answer = (gap) => {
    setEditing({ topic: gap.question.slice(0, MAX_TOPIC), body: '', gapId: gap.id });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const ignore = async (gap) => {
    try { await dismissGap(gap.id); setGaps((g) => g.filter((x) => x.id !== gap.id)); }
    catch (e) { toast(e.message, 'error'); }
  };

  if (rows === null) return <div style={{ padding: 40, display: 'grid', placeItems: 'center' }}><Spinner /></div>;

  return (
    <div style={{ maxWidth: 820 }}>
      {gaps.length > 0 && (
        <div className="sec">
          <div className="sec-hd">
            <div>
              <div className="sec-h">Asked, but nobody had told it</div>
              <div className="sec-s">
                Real questions from your storefront that the assistant had to send to the desk. Answer one and it
                will handle it itself next time.
              </div>
            </div>
            <span className="pill pill-amber"><span className="pill-dot" />{gaps.length}</span>
          </div>
          <div className="sec-bd flush">
            {gaps.map((g) => (
              <div className="gap-row" key={g.id}>
                <span className="gap-q">{g.question}</span>
                {g.asks > 1 && <span className="pill pill-grey">asked {g.asks}×</span>}
                <span className="hint gap-when">{date(g.lastAt)}</span>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => answer(g)}>Write an answer</button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => ignore(g)}>Ignore</button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="sec">
        <div className="sec-hd">
          <div>
            <div className="sec-h">What you’ve told the assistant</div>
            <div className="sec-s">
              Things it can’t work out from your cars or your storefront settings. It reads these on every
              conversation and answers from them, in its own words.
            </div>
          </div>
          {!editing && (
            <button type="button" className="btn btn-primary btn-sm" disabled={full}
              onClick={() => setEditing({ topic: '', body: '' })}>
              <IPlus />Add something
            </button>
          )}
        </div>

        <div className="sec-bd">
          {full && !editing && (
            <div className="notice" style={{ marginTop: 0 }}>
              <span>
                That’s {MAX_NOTES} notes, which is as many as the assistant can hold in mind at once. Delete or
                switch one off to add another.
              </span>
            </div>
          )}

          {editing && (
            <NoteForm
              note={editing}
              dealershipId={dealership.id}
              onDone={async (kept) => {
                if (kept && editing.gapId) await dismissGap(editing.gapId).catch(() => {});
                setEditing(null);
                if (kept) await load();
              }}
            />
          )}

          {rows.length === 0 && !editing ? (
            <Empty
              icon="💬"
              title="Nothing yet"
              message="The assistant only knows your cars, your prices and your storefront settings. Anything else a customer might ask, tell it here."
            />
          ) : (
            <div className="note-list">
              {rows.map((n) => (
                <div className={`note${n.enabled ? '' : ' off'}`} key={n.id}>
                  <div className="note-hd">
                    <strong>{n.topic}</strong>
                    {!n.enabled && <span className="pill pill-grey">not in use</span>}
                    <span className="hint note-when">Updated {date(n.updatedAt)}</span>
                  </div>
                  <p className="note-body">{n.body}</p>
                  <div className="note-acts">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => toggle(n)}>
                      {n.enabled ? 'Stop using this' : 'Use it again'}
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm"
                      onClick={() => setEditing({ id: n.id, topic: n.topic, body: n.body, enabled: n.enabled })}>
                      <IEdit />Edit
                    </button>
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirmDel(n)}>
                      <ITrash />Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="sec-bd" style={{ paddingTop: 0 }}>
          <p className="hint" style={{ display: 'flex', gap: 7, alignItems: 'flex-start' }}>
            <IChat />
            <span>
              Write facts, not instructions — the assistant follows its own rules about prices, availability and
              checkout, and a note can’t change those. It will never quote a price you haven’t listed.
            </span>
          </p>
        </div>
      </div>

      {rows.length === 0 && (
        <div className="sec">
          <div className="sec-hd">
            <div>
              <div className="sec-h">For instance</div>
              <div className="sec-s">The kind of thing customers ask that isn’t anywhere on your storefront.</div>
            </div>
          </div>
          <div className="sec-bd">
            <div className="note-list">
              {EXAMPLES.map(([topic, body]) => (
                <div className="note" key={topic}>
                  <div className="note-hd"><strong>{topic}</strong></div>
                  <p className="note-body">{body}</p>
                  <div className="note-acts">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing({ topic, body })}>
                      <IPlus />Use this as a start
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {confirmDel && (
        <Confirm
          title={`Delete “${confirmDel.topic}”?`}
          message="The assistant will stop using it straight away, and it can't be brought back. If you only want it out of the way for now, stop using it instead."
          confirmLabel="Delete it"
          onConfirm={remove}
          onCancel={() => setConfirmDel(null)}
        />
      )}
    </div>
  );
}

function NoteForm({ note, dealershipId, onDone }) {
  const [topic, setTopic] = useState(note.topic || '');
  const [body, setBody] = useState(note.body || '');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!topic.trim()) { toast('Give it a short name, so you can find it later', 'error'); return; }
    if (!body.trim()) { toast('Write what you want the assistant to say', 'error'); return; }
    setBusy(true);
    try {
      await saveKnowledge({
        id: note.id, dealershipId,
        topic: topic.slice(0, MAX_TOPIC), body: body.slice(0, MAX_BODY),
        enabled: note.enabled !== false,
      });
      toast(note.id ? 'Updated' : 'The assistant knows that now', 'success');
      await onDone(true);
    } catch (err) {
      toast(err.message, 'error');
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="note-form">
      <div className="field">
        <label className="label" htmlFor="kn-topic">What it’s about</label>
        <input id="kn-topic" className="input" value={topic} maxLength={MAX_TOPIC} disabled={busy}
          placeholder="Part exchange" onChange={(e) => setTopic(e.target.value)} />
        <span className="hint">Just for you — a few words so you can find it again.</span>
      </div>

      <div className="field">
        <label className="label" htmlFor="kn-body">What the assistant should know</label>
        <textarea id="kn-body" className="input" rows={4} value={body} maxLength={MAX_BODY} disabled={busy}
          placeholder="We take part exchange on anything, including bikes and vans. Bring the V5 and we’ll value it the same day."
          onChange={(e) => setBody(e.target.value)} />
        <span className="hint">
          Write it as a fact, the way you’d tell a new member of staff. {MAX_BODY - body.length} characters left.
        </span>
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? <Spinner size={14} /> : <><ICheck />{note.id ? 'Save changes' : 'Teach it this'}</>}
        </button>
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => onDone(false)}>Cancel</button>
      </div>
    </form>
  );
}
