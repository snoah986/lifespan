/**
 * The Desk, v1 (DESIGN.md §7.3): the life's correspondence, in one place that changes with the era — letters on the
 * kitchen table, then a bureau, then email on a beige PC, an early-2000s machine and a modern laptop. The post keeps
 * coming through the door throughout: official letters and cards never become email.
 */
import { useEffect, useMemo, useState } from 'react';
import { formatDate, yearOfDay } from '../engine/calendar';
import type { Game } from '../engine/game';
import { formatMoney } from '../engine/money';
import type { Mail } from '../engine/state';
import { buildStreet, houseNumber } from '../render/street/layout';
import { emailAddress } from '../systems/mail';
import { focusFirst, useNav } from './nav';
import { wealthOf } from './StreetPanel';

export type DeskEra = 'table' | 'bureau' | 'pc95' | 'xp' | 'modern';

/** Which Desk the player sits at in a given year. */
export function deskEra(year: number): DeskEra {
  if (year < 1980) return 'table';
  if (year < 1996) return 'bureau';
  if (year < 2002) return 'pc95';
  if (year < 2010) return 'xp';
  return 'modern';
}

const ERA_LABEL: Record<DeskEra, string> = {
  table: 'The kitchen table',
  bureau: 'The bureau',
  pc95: 'The computer in the back room',
  xp: 'The computer',
  modern: 'The laptop',
};

type Tab = 'post' | 'email';

export function Desk({ game, onClose }: { game: Game; onClose: () => void }) {
  const s = game.state;
  const year = yearOfDay(s.day);
  const era = deskEra(year);
  const hasEmail = era === 'pc95' || era === 'xp' || era === 'modern' || s.mail.some((m) => m.medium === 'email');
  const [tab, setTab] = useState<Tab>('post');
  const [, setTick] = useState(0);
  const list = useMemo(() => s.mail.filter((m) => (tab === 'email' ? m.medium === 'email' : m.medium === 'letter')).slice().reverse(), [s.mail, tab]);
  const [openId, setOpenId] = useState<string>();
  const open = s.mail.find((m) => m.id === openId);

  const street = useMemo(
    () => buildStreet({ seed: s.seed, neighbourhood: s.player.neighbourhood, socialClass: s.player.socialClass, year, season: 'summer', wealth: wealthOf(game) }),
    [s.seed, s.player.neighbourhood, s.player.socialClass, year, game],
  );
  const address = [`${s.player.firstName} ${s.player.surname}`, `${houseNumber(street.playerIndex)} ${street.streetName}`, s.player.neighbourhood, 'London'];

  const select = (m: Mail) => setOpenId(m.id);

  useEffect(() => {
    if (open && !open.read) {
      game.markRead(open.id);
      setTick((t) => t + 1);
    }
  }, [open, game]);

  // On opening (and on switching tab) go to the newest unread item; after that, the open item follows focus, so the
  // D-pad or arrow keys browse the pile.
  useEffect(() => {
    const first = list.find((m) => !m.read) ?? list[0];
    setOpenId(first?.id);
    focusFirst(first ? `.desk-list [data-mail="${first.id}"]` : '.desk [data-nav]');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  useNav({
    back: onClose,
    bumper: () => hasEmail && setTab((t) => (t === 'post' ? 'email' : 'post')),
  });

  const unread = (medium: Mail['medium']) => s.mail.filter((m) => m.medium === medium && !m.read).length;

  return (
    <div className={`desk desk-${era}`}>
      <header className="desk-head">
        <div>
          <h1>{ERA_LABEL[era]}</h1>
          <p className="meta">
            {address.slice(1).join(', ')} · {formatDate(s.day, s.region)}
          </p>
        </div>
        <div className="desk-passbook" title="Your balance">
          <span>{era === 'table' || era === 'bureau' ? 'Passbook' : 'Balance'}</span>
          <strong>{formatMoney(s.player.money, { date: s.day })}</strong>
        </div>
        <button data-nav className="desk-close" onClick={onClose}>
          Close
        </button>
      </header>
      {hasEmail && (
        <div className="tabs desk-tabs" role="tablist">
          {(['post', 'email'] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>
              {t === 'post' ? 'The post' : 'Email'}
              {unread(t === 'post' ? 'letter' : 'email') > 0 && <span className="badge">{unread(t === 'post' ? 'letter' : 'email')}</span>}
            </button>
          ))}
        </div>
      )}
      <div className={`desk-body ${tab === 'email' ? 'desk-mailclient' : ''}`}>
        {tab === 'email' && (
          <div className="mc-titlebar">
            <span>Mail — {emailAddress(s.player.firstName, s.player.surname, year, s.seed)}</span>
          </div>
        )}
        <div className="desk-columns">
          <ul className="desk-list" aria-label={tab === 'post' ? 'Letters' : 'Inbox'}>
            {list.length === 0 && <li className="empty">{tab === 'post' ? 'Nothing in the post.' : 'No new mail. No old mail either.'}</li>}
            {list.map((m) => (
              <li key={m.id}>
                <button data-nav data-mail={m.id} className={`desk-item ${m.read ? '' : 'unread'} ${m.id === openId ? 'selected' : ''} kind-${m.kind}`} onClick={() => select(m)} onFocus={() => select(m)}>
                  <span className="desk-from">{m.from}</span>
                  <span className="desk-subject">{tab === 'email' || m.kind === 'card' ? m.subject : envelopeLine(m)}</span>
                  <span className="desk-date">{formatDate(m.day, s.region)}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="desk-reader">{open ? <MailView mail={open} address={address} region={s.region} player={s.player.firstName} /> : <p className="empty">Pick something to read.</p>}</div>
        </div>
      </div>
      <p className="hint desk-hint">{hasEmail ? 'LB / RB or [ ] switch between the post and email · ' : ''}Esc or B to get up from the desk</p>
    </div>
  );
}

function envelopeLine(m: Mail): string {
  switch (m.kind) {
    case 'official':
      return 'Brown envelope, typed address';
    case 'bank':
      return 'Window envelope';
    case 'work':
      return 'Envelope with a company frank';
    default:
      return 'Handwritten envelope';
  }
}

function Paragraphs({ text }: { text: string }) {
  return (
    <>
      {text.split(/\n\n+/).map((p, i) => (
        <p key={i}>
          {p.split('\n').map((line, j) => (
            <span key={j}>
              {j > 0 && <br />}
              {line}
            </span>
          ))}
        </p>
      ))}
    </>
  );
}

function MailView({ mail, address, region, player }: { mail: Mail; address: string[]; region: 'uk' | 'us'; player: string }) {
  if (mail.medium === 'email') {
    return (
      <article className="email">
        <dl className="email-head">
          <dt>From</dt>
          <dd>
            {mail.from}
            {mail.fromAddress && <span className="meta"> &lt;{mail.fromAddress}&gt;</span>}
          </dd>
          <dt>To</dt>
          <dd>{player}</dd>
          <dt>Date</dt>
          <dd>{formatDate(mail.day, region)}</dd>
          <dt>Subject</dt>
          <dd>
            <strong>{mail.subject}</strong>
          </dd>
        </dl>
        <div className="email-body">
          <Paragraphs text={mail.body} />
          {mail.signOff && <Paragraphs text={mail.signOff} />}
        </div>
      </article>
    );
  }
  if (mail.kind === 'card') {
    return (
      <article className="greeting-card">
        <p className="card-front">{mail.subject}</p>
        <div className="card-inside">
          <Paragraphs text={mail.body} />
          {mail.signOff && <Paragraphs text={mail.signOff} />}
        </div>
      </article>
    );
  }
  const year = yearOfDay(mail.day);
  return (
    <article className={`letter ${year < 1985 ? 'typed' : 'printed'} letter-${mail.kind}`}>
      <header className="letterhead">{mail.from}</header>
      <address>
        {address.map((l) => (
          <span key={l}>{l}</span>
        ))}
      </address>
      <p className="letter-date">{formatDate(mail.day, region)}</p>
      <p className="letter-re">
        <strong>{mail.subject}</strong>
      </p>
      <Paragraphs text={mail.body} />
      {mail.signOff && (
        <div className="letter-sign">
          <Paragraphs text={mail.signOff} />
        </div>
      )}
    </article>
  );
}
