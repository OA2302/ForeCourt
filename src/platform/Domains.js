import { useState, useEffect } from 'react';
import { platformBrand, setStoreDomain, LIVE } from '../backend';
import { applySite, storeUrl } from '../lib/site';
import { toast, Spinner, Confirm } from '../components/Ui';
import { ICheck } from '../components/Icons';

/** Clean a typed domain the way set_store_domain() does, for the preview line. */
const tidy = (s) => String(s || '').trim().toLowerCase()
  .replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '').replace(/\.$/, '');

/**
 * Whether anything answers at a subdomain yet. A wildcard record that isn't
 * in place, or hasn't spread, fails to resolve, and fetch says so. A reply
 * of any kind means the address reaches a server; which one can't be read
 * from here (the browser hides cross-site replies), so the steps below say
 * to open it and look too.
 */
async function reachable(domain) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  try {
    await fetch(`https://forecourt-check.${domain}/manifest.json`, { mode: 'no-cors', cache: 'no-store', signal: ctl.signal });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}

/**
 * Where storefronts live: /d/<name> on this site, or <name>.<domain> once
 * the platform has a domain of its own. The domain is saved first, on its
 * own, so subdomain addresses can be tried before any link changes; the
 * switch then changes every link the platform hands out.
 */
export default function Domains({ example = 'eko-crown-motors' }) {
  const [domain, setDomain] = useState('');
  const [draft, setDraft] = useState('');
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(null);
  const [asking, setAsking] = useState(null);   // 'on' | 'off' | 'clear'

  useEffect(() => {
    platformBrand().then((s) => {
      setDomain(s.domain || ''); setDraft(s.domain || ''); setOn(Boolean(s.subdomains));
    }).catch(() => {});
  }, []);

  const save = async (nextDomain, nextOn, said) => {
    setAsking(null);
    setBusy(nextOn !== on ? 'switch' : 'domain');
    try {
      const r = await setStoreDomain(nextDomain, nextOn);
      setDomain(r.domain); setDraft(r.domain); setOn(r.subdomains);
      applySite(r);
      // Every storefront link on screen is built from it; the app re-renders.
      window.dispatchEvent(new Event('forecourt:site'));
      toast(said(r), 'success');
    } catch (err) { toast(err.message, 'error'); }
    setBusy(null);
  };

  const saveDomain = () => {
    const next = tidy(draft);
    if (!next && on) { setAsking('clear'); return; }
    save(next, on && Boolean(next), (r) => (r.domain ? `Saved. Storefronts can now be reached at name.${r.domain}` : 'Domain removed'));
  };

  const switchOn = async () => {
    setBusy('check');
    const ok = !LIVE || await reachable(domain);
    setBusy(null);
    if (!ok) {
      toast(`Nothing answers at forecourt-check.${domain} yet. Add *.${domain} in Vercel (steps below), give DNS up to an hour, then try again`, 'error');
      return;
    }
    setAsking('on');
  };

  const typed = tidy(draft);
  const changed = typed !== domain;

  return (
    <div className="sec" id="domain">
      <div className="sec-hd">
        <div>
          <div className="sec-h">Storefront addresses</div>
          <div className="sec-s">
            Where each dealership&rsquo;s storefront lives. Until you have a domain of your own it&rsquo;s /d/&lt;name&gt; on
            this site. With one, every storefront can have its own address, like {example}.{domain || 'yourdomain.ng'}.
          </div>
        </div>
        <span className={`pill ${on ? 'pill-green' : 'pill-grey'}`}>
          <span className="pill-dot" />{on ? 'subdomains' : '/d/ links'}
        </span>
      </div>

      <div className="sec-bd">
        <div className="field" style={{ maxWidth: 520 }}>
          <label className="label" htmlFor="store-domain">Your domain</label>
          <div style={{ display: 'flex', gap: 8 }}>
            <input id="store-domain" className="input" value={draft} placeholder="forecourt.ng"
              onChange={(e) => setDraft(e.target.value)} disabled={Boolean(busy)} autoComplete="off" spellCheck={false} />
            <button type="button" className="btn btn-ghost" onClick={saveDomain} disabled={!changed || Boolean(busy)}>
              {busy === 'domain' ? <Spinner size={14} /> : 'Save'}
            </button>
          </div>
          <span className="hint">
            Just the domain, without https:// or www.
            {typed && typed !== domain && ` Storefronts would be at ${example}.${typed}.`}
          </span>
        </div>

        {domain && (
          <div style={{ marginTop: 16 }}>
            {on ? (
              <>
                <p style={{ fontSize: 13.5, margin: '0 0 10px' }}>
                  <ICheck width={14} height={14} style={{ verticalAlign: '-2px', marginRight: 6, color: 'var(--green)' }} />
                  Storefronts are on subdomains, so {example} is at <span className="mono">{storeUrl(example)}</span>.
                </p>
                <button type="button" className="btn btn-ghost" disabled={Boolean(busy)} onClick={() => setAsking('off')}>
                  {busy === 'switch' ? <Spinner size={14} /> : 'Go back to /d/ links'}
                </button>
              </>
            ) : (
              <button type="button" className="btn btn-primary" disabled={Boolean(busy) || changed} onClick={switchOn}>
                {busy === 'check' ? <><Spinner size={14} /> Checking {domain}…</> : busy === 'switch' ? <Spinner size={14} /> : 'Switch storefronts to subdomains'}
              </button>
            )}
          </div>
        )}

        <details className="dom-steps">
          <summary>Setting up a domain, step by step</summary>
          <ol>
            <li>
              <strong>Vercel</strong>, your project, Settings, Domains: add <span className="mono">{domain || 'yourdomain.ng'}</span> and{' '}
              <span className="mono">*.{domain || 'yourdomain.ng'}</span>. A wildcard needs Vercel to run the domain&rsquo;s DNS, so
              at the place you bought it, change the nameservers to <span className="mono">ns1.vercel-dns.com</span> and{' '}
              <span className="mono">ns2.vercel-dns.com</span>. Email records you already have (MX, and Resend&rsquo;s) need
              adding again in Vercel&rsquo;s DNS.
            </li>
            <li>
              <strong>Supabase</strong>, Authentication, URL Configuration: set the Site URL to{' '}
              <span className="mono">{`https://${domain || 'yourdomain.ng'}`}</span>, and add{' '}
              <span className="mono">{`https://${domain || 'yourdomain.ng'}/**`}</span> and{' '}
              <span className="mono">{`https://*.${domain || 'yourdomain.ng'}/**`}</span> to Redirect URLs, or sign-in links sent from
              a storefront won&rsquo;t land.
            </li>
            <li>
              <strong>Supabase</strong>, Edge Functions, Secrets: set <span className="mono">SITE_URL</span> to{' '}
              <span className="mono">{`https://${domain || 'yourdomain.ng'}`}</span>. Checkouts only return to that domain and its
              subdomains.
            </li>
            <li>
              Save the domain here, then open <span className="mono">{`https://${example}.${domain || 'yourdomain.ng'}`}</span> in a
              browser. When it shows that storefront, switch.
            </li>
          </ol>
        </details>
      </div>

      {asking === 'on' && (
        <Confirm
          title={`Move storefronts to ${domain}?`}
          message={
            <>
              Every storefront link the platform hands out becomes <strong>{`https://<name>.${domain}`}</strong>: the
              dashboards, the emails, WhatsApp messages and link previews. Old /d/ links on {domain} forward to the new
              address, so nothing already shared breaks. A customer signed in on a storefront signs in once more on its
              new address, because a sign-in belongs to one address. Make sure{' '}
              <span className="mono">{`https://*.${domain}/**`}</span> is in Supabase&rsquo;s Redirect URLs first. Going back is one click.
            </>
          }
          confirmLabel="Switch to subdomains"
          onConfirm={() => save(domain, true, () => 'Storefronts are on subdomains now')}
          onCancel={() => setAsking(null)}
        />
      )}
      {asking === 'off' && (
        <Confirm
          title="Go back to /d/ links?"
          message={
            <>
              Storefront links go back to <strong>/d/&lt;name&gt;</strong> everywhere. The subdomain addresses keep working while
              the domain is saved, so links already shared with customers still open.
            </>
          }
          confirmLabel="Go back to /d/ links"
          onConfirm={() => save(domain, false, () => 'Storefront links are /d/ links again')}
          onCancel={() => setAsking(null)}
        />
      )}
      {asking === 'clear' && (
        <Confirm
          title={`Remove ${domain}?`}
          message={
            <>
              Storefronts are on subdomains now. Removing the domain turns that off: links go back to /d/&lt;name&gt;, and
              every <strong>&lt;name&gt;.{domain}</strong> link already shared stops opening a storefront.
            </>
          }
          confirmLabel="Remove the domain"
          onConfirm={() => save('', false, () => 'Domain removed. Storefronts are on /d/ links')}
          onCancel={() => setAsking(null)}
        />
      )}
    </div>
  );
}
