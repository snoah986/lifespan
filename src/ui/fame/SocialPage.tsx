/** Social (docs/FAME_REDESIGN.md §5): the apps that exist this year, each with its own crowd, following and badge. */
import { useState } from 'react';
import type { Game } from '../../engine/game';
import { formatDate, yearOfDay } from '../../engine/calendar';
import type { SocialAccount, SocialPost } from '../../contracts/fame';
import { allPlatforms, hasFaded, platformById, platformsNow, POST_TONES, rulesFor, TRENDS, type Platform, type PostTone } from '../../systems/platformRules';
import { accountOn, badgeState, creatorPay, dmChoices, joinReason, mayWrite, moments, peopleHere, postReason, STRANGER, waitingReplies, writeReason } from '../../systems/socialLife';
import { cashText } from '../../systems/publicMoney';
import { Group } from '../kit';
import { count, Do, following, Note, personName, useAct, whoTheyAre } from './parts';
import { playSfx } from '../../audio/audio';

type Props = { game: Game; onChange: () => void; onPage?: (page: string) => void };

export function SocialPage({ game, onChange, onPage = () => {} }: Props) {
  const [open, setOpen] = useState('');
  const apps = platformsNow(game.sim);
  const mine = apps.filter((p) => accountOn(game.sim, p.id));
  const others = apps.filter((p) => !accountOn(game.sim, p.id));
  const current = mine.find((p) => p.id === open);
  const { act, note, locked } = useAct(game, onChange);
  const year = yearOfDay(game.state.day);
  if (!apps.length) {
    return <div className="social-page fl-quiet"><p className="fl-lede">It is {year}. There is nothing to log in to. If you want people to know something, tell somebody who talks.</p></div>;
  }
  const gone = allPlatforms(game.sim).filter((p) => hasFaded(game.sim, p) && game.state.social?.accounts.some((a) => a.platformId === p.id));
  return (
    <div className="social-page">
      {current ? <AppPage key={current.id} game={game} app={current} onChange={onChange} onPage={onPage} onBack={() => setOpen('')} /> : (
        <>
          <Note text={note} />
          {mine.length > 0 && (
            <section className="fl-block">
              <h3>Your apps</h3>
              <ul className="app-grid">
                {mine.map((p) => {
                  const a = accountOn(game.sim, p.id)!;
                  const unread = (game.state.social?.dms ?? []).filter((d) => d.platformId === p.id && !d.read && !d.fromPlayer && game.state.publicLife?.dms[d.id]?.status === 'open').length;
                  return (
                    <li key={p.id}><button data-nav type="button" className={`app-tile app-${p.id}`} onClick={() => setOpen(p.id)}>
                      <AppMark app={p} />
                      <span><strong>{p.name}</strong><small>@{a.handle}{a.verified ? ' ✓' : ''}</small><small>{a.status === 'dark' ? 'You have gone quiet' : following(a.followers)}{unread ? ` · ${count(unread, 'message')} waiting` : ''}</small></span>
                    </button></li>
                  );
                })}
              </ul>
            </section>
          )}
          {others.length > 0 && (
            <section className="fl-block">
              <h3>{mine.length ? 'Others people are on' : `What people are on in ${year}`}</h3>
              <ul className="fl-ways">
                {others.map((p) => {
                  const here = peopleHere(game.sim, p.id).filter((n) => n.relationship > 0);
                  return (
                    <li key={p.id}><AppMark app={p} /><div><strong>{p.name}</strong><p>{rulesFor(p.id).what}</p>
                      {here.length > 0 && <p className="fl-small">{here.slice(0, 3).map((n) => n.firstName).join(', ')}{here.length > 3 ? ` and ${count(here.length - 3, 'other')} you know` : ''} {here.length === 1 ? 'is' : 'are'} on it.</p>}</div>
                      <Do label="Join" reason={joinReason(game.sim, p)} onClick={() => { act('join_social', { platform: p.id }); if (!locked) setOpen(p.id); }} /></li>
                  );
                })}
              </ul>
            </section>
          )}
          {gone.length > 0 && <p className="meta">Gone now: {gone.map((p) => p.name).join(', ')}. You had an account.</p>}
          {!mine.length && <p><button data-nav type="button" onClick={() => onPage('shop')}>Look at phones and computers in the shops</button></p>}
        </>
      )}
    </div>
  );
}

function AppMark({ app }: { app: Platform }) {
  return <span className={`app-mark mark-${app.id}`} aria-hidden>{app.name.replace(/^The /, '')[0]}</span>;
}

const TONE_WORDS: Record<PostTone, { label: string; small: string }> = {
  humble: { label: 'Play it down', small: 'Modest' }, flex: { label: 'Show off', small: 'Loud' }, cryptic: { label: 'Be cryptic', small: 'Invites trouble' }, grateful: { label: 'Say thank you', small: 'Warm' },
};

function AppPage({ game, app, onChange, onPage, onBack }: { game: Game; app: Platform; onChange: () => void; onPage: (p: string) => void; onBack: () => void }) {
  const { act, note, locked } = useAct(game, onChange);
  const [about, setAbout] = useState('day');
  const [view, setView] = useState<'feed' | 'messages' | 'account'>('feed');
  const s = game.state;
  const account = accountOn(game.sim, app.id);
  if (!account) return null;
  const rules = rulesFor(app.id);
  const subjects = moments(game.sim);
  const chosen = subjects.some((m) => m.id === about) ? about : 'day';
  const cannot = locked ?? postReason(game.sim, account);
  const trends = Object.keys(s.social?.trends ?? {}).map((id) => TRENDS.find((t) => t.id === id)).filter((t): t is (typeof TRENDS)[number] => Boolean(t));
  const owed = (s.publicLife?.deals ?? []).filter((d) => d.status === 'running' && d.platformId === app.id && (d.postsOwed ?? 0) > 0);
  const row = s.social?.pileOn;
  const rowPost = row && account.posts.find((p) => p.id === row.aboutPostId);
  const letters = (s.social?.dms ?? []).filter((d) => d.platformId === app.id).slice(-12).reverse();
  const open = letters.filter((d) => s.publicLife?.dms[d.id]?.status === 'open').length;
  return (
    <div className={`app-page app-${app.id}`}>
      <p><button data-nav type="button" className="link" onClick={onBack}>← All apps</button></p>
      <header className="app-head">
        <AppMark app={app} />
        <div><h2>{app.name}</h2><p>@{account.handle}{account.verified && <span className="tick" title="Verified"> ✓ verified</span>}, {following(account.followers)}</p><p className="meta">{rules.crowd}</p></div>
      </header>
      <Note text={note} />
      <div className="sub-tabs" role="tablist" aria-label={app.name}>
        {(['feed', ...(app.features.includes('dms') ? ['messages' as const] : []), 'account'] as const).map((v) => <button key={v} data-nav role="tab" type="button" aria-selected={view === v} className={view === v ? 'sub-tab active' : 'sub-tab'} onClick={() => setView(v)}>{v === 'feed' ? 'Your page' : v === 'messages' ? `Messages${open ? ` (${open})` : ''}` : 'Badge and account'}</button>)}
      </div>
      {view === 'feed' && (
        <>
          {row && rowPost && (
            <section className="fl-block fl-scandal"><h3>People are piling on</h3><p>It is about this: “{rowPost.caption}”</p>
              <div className="fl-row"><Do label="Say sorry for it" reason={cannot} onClick={() => act('post_social', { platform: app.id, tone: 'humble', sorry: rowPost.id })} /><Do label="Log out until it passes" reason={locked} onClick={() => act('toggle_social', { platform: app.id })} /></div></section>
          )}
          <section className="fl-block">
            <h3>Post something</h3>
            <div className="fl-row" role="group" aria-label="What about">
              {[...subjects.map((m) => ({ id: m.id, label: m.what })), { id: 'day', label: 'An ordinary day' }].map((m) => <button key={m.id} data-nav type="button" className={m.id === chosen ? 'fl-pick on' : 'fl-pick'} aria-pressed={m.id === chosen} onClick={() => setAbout(m.id)}>{m.label}</button>)}
            </div>
            <div className="fl-row">{POST_TONES.map((t) => <Do key={t} off={Boolean(cannot)} label={TONE_WORDS[t].label} small={TONE_WORDS[t].small} onClick={() => act('post_social', { platform: app.id, tone: t, about: chosen })} />)}</div>
            {trends.length > 0 && <div className="fl-row"><span className="fl-small">Everyone is doing:</span>{trends.map((t) => <Do key={t.id} off={Boolean(cannot)} label={t.label} onClick={() => act('post_social', { platform: app.id, tone: t.kind === 'spiky' ? 'cryptic' : 'humble', trend: t.id })} />)}</div>}
            {owed.map((d) => <div className="fl-row" key={d.id}><Do off={Boolean(cannot)} label={`Post the ${d.brand} advert`} small={`You owe them ${count(d.postsOwed ?? 0, 'post')}.`} onClick={() => act('post_social', { platform: app.id, tone: 'humble', deal: d.id })} /></div>)}
            {cannot && <p className="fl-why">{cannot}</p>}
          </section>
          <Feed game={game} account={account} act={act} locked={locked} />
        </>
      )}
      {view === 'messages' && <Messages game={game} app={app} letters={letters} act={act} locked={locked} onPage={onPage} />}
      {view === 'account' && <Account game={game} app={app} account={account} act={act} locked={locked} />}
    </div>
  );
}

type Act = ReturnType<typeof useAct>['act'];

function Feed({ game, account, act, locked }: { game: Game; account: SocialAccount; act: Act; locked?: string }) {
  const s = game.state;
  const posts = account.posts.filter((p) => !p.deleted).slice(-8).reverse();
  const waiting = new Set(waitingReplies(account).map((w) => w.comment.id));
  if (!posts.length) return <p className="meta">You have not posted here yet.</p>;
  const seen: Record<SocialPost['kind'], string> = { photo: 'saw it', video: 'watched it', text: 'read it', story: 'saw it before it went', live: 'listened' };
  return (
    <section className="social-feed" aria-label="Your posts">
      {posts.map((p) => (
        <article className="post" key={p.id}>
          <header><strong>@{account.handle}</strong><span className="meta">{formatDate(p.day, s.region)}</span></header>
          <p className="post-words">{p.caption}</p>
          <p className="meta">{count(p.reach, 'person', 'people')} {seen[p.kind]}{p.likes > 0 ? `, ${count(p.likes, 'like')}` : ''}{p.brandDealId ? ', advert' : ''}</p>
          {p.comments.length > 0 && <ul className="post-replies">{p.comments.map((c) => {
            const me = c.npcId === s.player.id;
            const npc = c.npcId && !me ? s.npcs[c.npcId] : undefined;
            const answered = p.comments.some((x) => x.id === `${c.id}_re`);
            return (
              <li key={c.id} className={`reply-${c.tone}${me ? ' reply-me' : ''}`}><b>{me ? 'You' : npc ? personName(s, npc.id) : c.crowdHandle}</b>{npc && <small> {whoTheyAre(npc)}</small>} {c.text}
                {!me && !answered && (npc || waiting.has(c.id)) && account.status === 'active' && !locked && <span className="fl-row tight"><button data-nav type="button" onClick={() => act('reply_social', { platform: account.platformId, comment: c.id, style: 'friendly' })}>Be nice</button><button data-nav type="button" onClick={() => act('reply_social', { platform: account.platformId, comment: c.id, style: 'sharp' })}>Snap back</button></span>}
              </li>
            );
          })}</ul>}
          <button data-nav type="button" className="link" disabled={Boolean(locked)} onClick={() => act('delete_post', { platform: account.platformId, post: p.id })}>Take it down</button>
        </article>
      ))}
    </section>
  );
}

function Messages({ game, app, letters, act, locked, onPage }: { game: Game; app: Platform; letters: NonNullable<Game['state']['social']>['dms']; act: Act; locked?: string; onPage: (p: string) => void }) {
  const s = game.state;
  const people = peopleHere(game.sim, app.id).filter((n) => (n.relation || n.bond !== 'acquaintance' || n.relationship > 5) && n.relationship > -30 && mayWrite(game.sim, n)).sort((a, b) => b.relationship - a.relationship).slice(0, 6);
  return (
    <>
      <section className="fl-block">
        <h3>Messages</h3>
        {letters.length ? <ul className="letters">{letters.map((d) => {
          const t = s.publicLife?.dms[d.id];
          const npc = s.npcs[d.npcId];
          return (
            <li key={d.id} className={d.fromPlayer ? 'mine' : undefined}><p><b>{d.fromPlayer ? `You, to ${npc?.firstName}` : d.npcId === STRANGER ? 'An account you don’t know' : personName(s, d.npcId)}</b>{npc && !d.fromPlayer && <small> {whoTheyAre(npc)}</small>} <span className="meta">{formatDate(d.day, s.region)}</span></p><p>{d.text}</p>
              {t?.result && <p className="meta">{t.result}</p>}
              {t?.kind === 'brand' && t.status === 'answered' && <button data-nav type="button" className="link" onClick={() => onPage('fame')}>Go to your deals</button>}
              {t?.status === 'open' && <div className="fl-row">{dmChoices(game.sim, d).map((c) => <Do key={c.id} label={c.label} reason={locked ?? c.reason} onClick={() => act('answer_dm', { dm: d.id, choice: c.id })} />)}</div>}</li>
          );
        })}</ul> : <p className="meta">Nothing yet. People write when they have seen you lately.</p>}
      </section>
      {people.length > 0 && <section className="fl-block"><h3>Write to someone</h3><div className="fl-row">{people.map((n) => <Do key={n.id} label={n.firstName} small={whoTheyAre(n)} reason={locked ?? writeReason(game.sim, n.id)} onClick={() => act('write_dm', { platform: app.id, npc: n.id })} />)}</div></section>}
    </>
  );
}

function Account({ game, app, account, act, locked }: { game: Game; app: Platform; account: SocialAccount; act: Act; locked?: string }) {
  const badge = badgeState(game.sim, account);
  const s = game.state;
  const paid = badge.how === 'paid';
  const posts = account.posts.filter((p) => !p.deleted);
  const likes = posts.reduce((n, p) => n + p.likes, 0);
  const comments = posts.reduce((n, p) => n + p.comments.length, 0);
  const reach = posts.reduce((n, p) => n + p.reach, 0);
  return (
    <>
      <section className="fl-block">
        <h3>Stats</h3>
        <ul className="fl-list">
          <li><b>Followers</b> {account.followers.toLocaleString('en-GB')}</li>
          <li><b>Posts</b> {posts.length}</li>
          <li><b>Likes</b> {likes.toLocaleString('en-GB')}</li>
          <li><b>Comments</b> {comments.toLocaleString('en-GB')}</li>
          <li><b>Reach</b> {reach.toLocaleString('en-GB')}</li>
          <li><b>Algorithm</b> {account.algorithm > 0 ? '+' : ''}{account.algorithm}</li>
        </ul>
      </section>
      <section className="fl-block">
        <h3>The badge</h3>
        <p>{badge.asks}</p>
        {badge.last && !account.verified && <p className={badge.last.status === 'refused' ? 'tone-bad' : 'meta'}>{badge.last.status === 'refused' ? `They said no on ${formatDate(badge.last.dueDay, s.region)}. ${badge.last.reason}` : badge.last.reason}</p>}
        {account.verified ? <p><b>You are verified.</b> {paid && <Do label="Stop paying for it" reason={locked} onClick={() => act('drop_badge', { platform: app.id })} />}</p>
          : badge.how && badge.how !== 'invitation' && <Do label={paid ? 'Pay for a badge' : 'Send in the form'} reason={locked ?? badge.reason} onClick={() => { act('apply_badge', { platform: app.id }); if (account.verified) playSfx('unlock'); }} />}
      </section>
      {(account.earnings.units > 0n || creatorPay(game.sim, account)) && <p className="meta">{account.earnings.units > 0n ? `${app.name} has paid you ${cashText(game.sim, account.earnings)} so far.` : `${app.name} will start paying you a share of its adverts.`}</p>}
      <Group title="Leaving" collapsible>
        <div className="fl-row"><Do label={account.status === 'dark' ? 'Come back online' : 'Go quiet'} small={account.status === 'dark' ? 'Your page is still there.' : 'Log out. The page stays.'} reason={locked} onClick={() => act('toggle_social', { platform: app.id })} /><Do label="Delete the account" small="Posts and followers go with it." reason={locked} onClick={() => act('close_social', { platform: app.id })} /></div>
      </Group>
    </>
  );
}
