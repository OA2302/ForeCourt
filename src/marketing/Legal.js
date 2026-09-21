import { useEffect, useState } from 'react';
import { brand } from '../lib/brand';
import { platformBrand } from '../backend';
import { Link } from '../lib/router';
import { IStore } from '../components/Icons';
import { defaultTerms, defaultPrivacy } from './legalText';

/**
 * Terms of Service and Privacy Policy, in one file since they share a layout
 * and cross-reference each other constantly. The wording lives in
 * legalText.js and describes what this app actually does — the multi-tenant
 * model, how an order and a refund actually move, what account deletion
 * actually deletes — rather than a generic template with the product name
 * swapped in.
 *
 * Platform staff can replace either page from the console. Until they do,
 * the version that ships is what shows, because a blank privacy policy would
 * be worse than a default one.
 *
 * Fill in the bracketed placeholders (company name, contact address,
 * governing jurisdiction) before this is meant to be relied on, and have it
 * read by someone qualified to say whether it holds up where you operate —
 * this is a serious first draft, not a substitute for that.
 */
export default function Legal({ doc = 'terms' }) {
  const [override, setOverride] = useState(null);

  useEffect(() => {
    document.title = `${doc === 'privacy' ? 'Privacy Policy' : 'Terms of Service'} · ${brand()}`;
    window.scrollTo(0, 0);
  }, [doc]);

  useEffect(() => {
    let cancelled = false;
    platformBrand()
      .then((s) => { if (!cancelled) setOverride(doc === 'privacy' ? s.privacy : s.terms); })
      .catch(() => { /* the wording that ships is the fallback */ });
    return () => { cancelled = true; };
  }, [doc]);

  const text = override || (doc === 'privacy' ? defaultPrivacy(brand()) : defaultTerms(brand()));

  return (
    <div className="mk">
      <header className="mk-nav">
        <div className="wrap mk-nav-in">
          <Link to="/" className="mk-logo">
            <span className="mk-logo-mark"><IStore /></span>{brand()}
          </Link>
          <nav className="mk-nav-links">
            <Link to="/terms" className={`mk-nav-a${doc === 'terms' ? ' on' : ''}`}>Terms</Link>
            <Link to="/privacy" className={`mk-nav-a${doc === 'privacy' ? ' on' : ''}`}>Privacy</Link>
          </nav>
        </div>
      </header>

      <article className="legal">
        <div className="wrap legal-in">
          <LegalText text={text} />
        </div>
      </article>

      <footer className="mk-foot">
        <div className="wrap mk-foot-in">
          <div className="mk-logo" style={{ fontSize: 14 }}>
            <span className="mk-logo-mark" style={{ width: 24, height: 24 }}><IStore /></span>{brand()}
          </div>
          <div>
            <Link to="/terms" className="link-quiet">Terms</Link>
            {' · '}
            <Link to="/privacy" className="link-quiet">Privacy</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

/** **bold** and *italic*, split into React nodes. Nothing else is markup. */
function inline(line, key) {
  const parts = line.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).filter(Boolean);
  return parts.map((p, i) => {
    if (p.startsWith('**') && p.endsWith('**')) return <strong key={i}>{p.slice(2, -2)}</strong>;
    if (p.startsWith('*') && p.endsWith('*')) return <em key={i}>{p.slice(1, -1)}</em>;
    return <span key={i}>{p}</span>;
  });
}

/**
 * The small formatting subset the editor in the platform console promises:
 * `# ` and `## ` headings, `- ` lists, blank lines between paragraphs. It is
 * deliberately not a markdown library — this renders text that platform staff
 * typed, and the less of it that can turn into markup, the better.
 */
export function LegalText({ text }) {
  const blocks = String(text || '').split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);

  return (
    <>
      {blocks.map((block, i) => {
        if (block.startsWith('# ')) return <h1 key={i}>{block.slice(2)}</h1>;
        if (block.startsWith('## ')) return <h2 key={i}>{block.slice(3)}</h2>;

        const lines = block.split('\n');
        if (lines.every((l) => l.startsWith('- '))) {
          return (
            <ul className="legal-list" key={i}>
              {lines.map((l, n) => <li key={n}>{inline(l.slice(2), n)}</li>)}
            </ul>
          );
        }
        // The "Last updated" line sits on its own, quieter than the rest.
        const cls = /^Last updated/.test(block) ? 'legal-updated' : undefined;
        return <p className={cls} key={i}>{inline(lines.join(' '), i)}</p>;
      })}
    </>
  );
}
