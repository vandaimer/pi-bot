import { DesktopBar } from './desktop-bar.tsx';
import { desktopView, surfaceNotice } from './desktop-view.ts';
import { displayIssues } from './display-issues.ts';
import { connectInput } from './input-session.ts';
import { attach } from './manual.ts';
import type { Transfer } from './clipboard.ts';
import { ClipboardBar } from './clipboard-bar.tsx';
import { pollAccess } from './access-poll.ts';
import { unavailableHint } from './connection.ts';
import { PiBotApp, live, desktop, controls } from './contract.ts';
import type { SessionId } from '@earendil-works/pi-roam/v1';
import { homePath, useHeld, useAction } from '@earendil-works/pi-roam/v1/web';
import { useLayoutEffect, useEffect, useRef, useState } from 'react';
import styles from './panel.module.css';

const empty = [] as const;
export function Panel({ session }: { session: SessionId }) {
  const hold = useHeld(controls, {}, empty),
    held = hold.kind === 'ready' ? hold.held : undefined;
  const { overlap } = useAction(held);
  const [view, set] = useState({ state: 'connecting', activity: '', nonce: '' });
  const rev = useRef(0),
    changing = useRef(false),
    box = useRef<HTMLDivElement>(null);
  const [pending, setPending] = useState(false),
    [active, setActive] = useState(false);
  const [full, setFull] = useState(false);
  async function request(op: 'read' | 'enable' | 'stop') {
    if (!held || changing.current) return;
    if (op !== 'read') {
      changing.current = true;
      setPending(true);
    }
    const id = ++rev.current;
    try {
      const res = await overlap((ctx) =>
        held.plain.access({ op, nonce: op === 'enable' ? view.nonce : '', session }, ctx),
      );
      if (id === rev.current)
        set(res.kind === 'done' ? res.value : { state: 'disconnected', nonce: '', activity: '' });
    } catch {
      if (id === rev.current) set({ state: 'disconnected', nonce: '', activity: '' });
    } finally {
      if (id === rev.current) {
        changing.current = false;
        setPending(false);
      }
    }
  }
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let visible = false;
    function update() {
      setActive(visible && !document.hidden);
      setFull(document.fullscreenElement === el);
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
    observer.observe(el);
    document.addEventListener('visibilitychange', update);
    document.addEventListener('fullscreenchange', update);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', update);
      document.removeEventListener('fullscreenchange', update);
    };
  }, []);
  useEffect(() => {
    if (!held || !active) return;
    const stop = pollAccess(() => request('read'));
    return () => {
      stop();
      rev.current++;
      changing.current = false;
      setPending(false);
    };
  }, [held, active, session]);
  const [image, setImage] = useState('loading');
  const model = desktopView(hold.kind, view, image, active, pending);
  return (
    <div ref={box} className={styles.panel}>
      <DesktopBar
        model={model}
        full={full}
        canExpand={document.fullscreenEnabled}
        toggle={() => void request(model.human ? 'enable' : 'stop')}
        expandScreen={() =>
          void (full ? document.exitFullscreen() : box.current?.requestFullscreen())?.catch(() => {})
        }
      />
      {model.guide && (
        <section className={styles.guide}>
          <strong>{view.state === 'unavailable' ? 'Check your Space' : 'Work in PiBot'}</strong>
          <p>
            {view.state === 'unavailable'
              ? unavailableHint
              : 'Open the app to choose a Space or resume the connected session.'}
          </p>
          <a className={styles.go} href={homePath([], PiBotApp)}>
            Open PiBot →
          </a>
        </section>
      )}
      {model.mode && (
        <Surface report={setImage} key={model.mode} session={session} manual={model.mode === 'manual'} />
      )}
    </div>
  );
}
function Surface({
  session,
  manual,
  report,
}: {
  session: SessionId;
  manual: boolean;
  report: (value: string) => void;
}) {
  const heldState = useHeld(live, {}, empty),
    link = heldState.kind === 'ready' ? heldState.held : undefined;
  const { overlap: read } = useAction(link),
    { overlap: send } = useAction(link);
  const { overlap: transfer } = useAction(link);
  const [fallback, showFallback] = useState(false);
  const [hint, hintSet] = useState('');
  useEffect(() => {
    if (hint) {
      const t = setTimeout(() => hintSet(''), 2300);
      return () => clearTimeout(t);
    }
  }, [hint]);
  const [channel, channelSet] = useState<Transfer>();
  const backup = useHeld(desktop, {}, empty),
    snap = backup.kind === 'ready' ? backup.held : undefined;
  const { overlap: capture } = useAction(snap);
  const el = useRef<HTMLDivElement>(null),
    img = useRef<HTMLImageElement>(null);
  const [displayError, setDisplayError] = useState('');
  const [signal, setSignal] = useState('loading'),
    [problem, problemSet] = useState(''),
    [retry, reconnect] = useState(0);
  useLayoutEffect(() => {
    report(manual && signal === 'live' ? (channel ? 'manual' : problem ? 'blocked' : 'loading') : signal);
    return () => report('loading');
  }, [report, signal, manual, channel, problem]);
  useEffect(() => {
    if (!link) return;
    let dead = false,
      timer: ReturnType<typeof setTimeout>,
      failures = 0;
    setSignal('loading');
    async function frame() {
      if (dead || !link) return;
      let data = '',
        type = 'live',
        issue = 'transport';
      try {
        const result = await read((ctx) => link.plain.frame({ session }, ctx));
        if (result.kind === 'done') {
          data = result.value.data;
          issue = result.value.issue;
        }
      } catch {
        /* A failed panel RPC does not authorize input. */
      }
      if (dead) return;
      setDisplayError(
        !data && Object.hasOwn(displayIssues, issue) ? displayIssues[issue] + ' [' + issue + ']' : '',
      );
      try {
        if (!data && snap) {
          type = 'png';
          const result = await capture((ctx) => snap.plain.open({ session }, ctx));
          if (result.kind === 'done') data = result.value;
        }
      } catch {
        /* Retry disconnected streams, never replay input. */
      }
      if (dead) return;
      if (data && img.current) {
        img.current.src = `data:image/png;base64,${data}`;
        setSignal(type);
      } else setSignal('offline');
      failures = data && type === 'live' ? 0 : failures + 1;
      if (failures >= 3) {
        if (!data) img.current?.removeAttribute('src');
        setSignal(data ? 'preview' : 'failed');
        return;
      }
      timer = setTimeout(frame, type === 'live' && data ? (manual ? 30 : 140) : 2000);
    }
    void frame();
    return () => {
      dead = true;
      clearTimeout(timer);
    };
  }, [link, read, capture, snap, session, retry, manual]);
  useEffect(() => {
    problemSet('');
    channelSet(undefined);
    if (!link || !manual || signal !== 'live') return;
    const surface = el.current,
      picture = img.current;
    if (!surface || !picture) return;
    async function input(key: string, body: string) {
      if (!link) return '';
      try {
        const r = await send((ctx) => link.plain.input({ session, key, body }, ctx));
        return r.kind === 'done' ? r.value : '';
      } catch {
        return '';
      }
    }
    return connectInput(
      input,
      (key, lost) => {
        let current = true;
        const remote: Transfer = async (op, text) => {
          if (!current) return '';
          const result = await transfer((ctx) => link.plain.clipboard({ session, key, op, text }, ctx));
          return current && result.kind === 'done' ? result.value : '';
        };
        const detach = attach(
          surface,
          picture,
          async (body) => current && (await input(key, body)) === key,
          lost,
          remote,
          (message, action) => {
            if (current) {
              hintSet(message);
              showFallback(action === 'receive');
            }
          },
        );
        channelSet(() => remote);
        return () => {
          current = false;
          detach();
          channelSet(undefined);
          showFallback(false);
          hintSet('');
        };
      },
      () => problemSet('Can’t connect the controls. Check for another open PiBot tab, then retry.'),
    );
  }, [link, send, transfer, session, manual, signal, retry]);
  const notice = surfaceNotice(heldState.kind, signal, displayError, problem);
  return (
    <>
      <div
        ref={el}
        tabIndex={manual ? 0 : -1}
        aria-label="Space desktop"
        className={styles.surface}
        style={{ touchAction: manual ? 'none' : 'auto' }}
      >
        <img ref={img} alt="" draggable={false} />
        {hint && !notice && (
          <div role="status" className={styles.overlay} data-hint="">
            {hint}
          </div>
        )}
        {notice && (
          <div role="status" className={styles.overlay}>
            {notice}{' '}
            {(problem || signal === 'failed' || signal === 'preview') && (
              <button onClick={() => reconnect((x) => x + 1)}>Reconnect</button>
            )}
          </div>
        )}
      </div>
      {fallback && manual && signal === 'live' && channel && <ClipboardBar remote={channel} />}
    </>
  );
}
