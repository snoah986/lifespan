import { formatDate, yearOfDay } from '../engine/calendar';
import { useState } from 'react';
import { formatMoney } from '../engine/money';
import type { Game } from '../engine/game';
import { availablePhones, availablePlatforms, availableShopItems, hasInternetDevice, itemCost, phoneState, runPhoneShopAction, shopState, socialState } from '../systems/phoneSocialShop';
import { PanelHead, Pill, Pills } from './kit';
import { hasStatus, STATUS_ITEMS } from '../systems/lifestyle';

function resolve(game: Game, kind: Parameters<typeof runPhoneShopAction>[1], inputs: Record<string, string | number | boolean>, onChange: () => void) {
  const result = runPhoneShopAction(game.sim, kind, inputs);
  onChange();
  return result.outcome?.text ?? 'Done.';
}

export function ShopPage({ game, onChange }: { game: Game; onChange: () => void }) {
  const s = game.state;
  const owned = shopState(game.sim).owned;
  const phones = availablePhones(game.sim);
  const items = availableShopItems(game.sim);
  const [note, setNote] = useState('');
  const cost = (n: number) => formatMoney(itemCost(game.sim, n), { date: s.day });
  return <div className="phone-shop-page">
    <PanelHead kicker="Shop" title="Buy what you need"><Pills><Pill label="Cash" value={formatMoney(s.player.money, { date: s.day })} /><Pill label="Year" value={yearOfDay(s.day)} /></Pills></PanelHead>
    {note && <p className="shift-note" role="status">{note}</p>}
    <section className="shop-block"><h3>Phones</h3><p className="meta">A phone opens messages and social apps from its era.</p><div className="phone-shop-grid">{phones.slice(-3).map((model) => <article className="shop-card" key={model.id}><h4>{model.name}</h4><p>{cost(model.cost)} · reach {model.reach}</p><button data-nav disabled={Boolean(s.phone) || s.player.money.units < itemCost(game.sim, model.cost).units} onClick={() => setNote(resolve(game, 'buy_phone', { model: model.id }, onChange))}>{s.phone ? 'Already have a phone' : s.player.money.units < itemCost(game.sim, model.cost).units ? 'Need more cash' : 'Buy'}</button></article>)}</div></section>
    <section className="shop-block"><h3>Everyday things</h3><div className="phone-shop-grid">{items.map((item) => <article className="shop-card" key={item.id}><h4>{item.name}</h4><p>{cost(item.cost)} · {item.boost}</p><button data-nav disabled={owned.includes(item.id) || s.player.money.units < itemCost(game.sim, item.cost).units} onClick={() => setNote(resolve(game, 'buy_item', { item: item.id }, onChange))}>{owned.includes(item.id) ? 'Owned' : 'Buy'}</button></article>)}</div></section>
    <section className="shop-block"><h3>Big-ticket stuff</h3><div className="phone-shop-grid">{STATUS_ITEMS.map((item) => <article className="shop-card" key={item.id}><h4>{item.label}</h4><p>{item.hint} · {item.weeks} weeks of average pay</p><button data-nav disabled={hasStatus(game.sim, item.id)} onClick={() => setNote(resolve(game, 'buy_status', { item: item.id }, onChange))}>{hasStatus(game.sim, item.id) ? 'Owned' : 'Buy'}</button></article>)}</div></section>
  </div>;
}

export function PhonePage({ game, onChange }: { game: Game; onChange: () => void }) {
  const phone = phoneState(game.sim);
  const platforms = availablePlatforms(game.sim);
  const account = socialState(game.sim);
  return <div className="phone-page"><PanelHead kicker="Your phone" title={phone ? 'Pocket life' : 'No phone yet'}>{phone && <Pills><Pill label="Signal" value={phone.condition > 40 ? 'Good' : 'Weak'} tone={phone.condition > 40 ? 'good' : 'warn'} /><Pill label="Apps" value={account ? '1 ready' : 'None yet'} /></Pills>}</PanelHead>
    {!phone ? <section className="shop-card"><h3>Get connected</h3><p>Phones and computers arrive over time. Pick one up in the Shop when you can afford it.</p></section> : <div className="phone-layout"><section className="phone-screen"><span className="phone-time">{yearOfDay(game.state.day)}</span><h3>{phone.deviceId.replaceAll('_', ' ')}</h3><p>{account ? `@${account.handle}` : 'No social account set up'}</p>{account && <button data-nav onClick={() => { resolve(game, 'toggle_social', {}, onChange); }}>{account.dark ? 'Go back online' : 'Go quiet'}</button>}</section><section className="phone-apps"><h3>Apps</h3>{account ? <button className="phone-app" data-nav onClick={() => { resolve(game, 'toggle_social', {}, onChange); }}><strong>{platforms.find((p) => p.id === account.platformId)?.name ?? 'Social'}</strong><span>{account.dark ? 'Quiet' : `${account.followers} followers`}</span></button> : <p className="meta">Choose a social app on the Social page to set up your account.</p>}</section></div>}
  </div>;
}

export function SocialPage({ game, onChange }: { game: Game; onChange: () => void }) {
  const account = socialState(game.sim);
  const platforms = availablePlatforms(game.sim);
  return <div className="social-page"><PanelHead kicker="Social" title="Your corner of the internet" />
    {!hasInternetDevice(game.sim) ? <section className="shop-card"><h3>Start with a device</h3><p>Buy a phone or home computer in the Shop first.</p></section> : !account ? <section className="shop-block"><h3>Pick a platform</h3><div className="phone-shop-grid">{platforms.map((platform) => <article className="shop-card" key={platform.id}><h4>{platform.name}</h4><p>Available since {platform.from}</p><button data-nav onClick={() => { resolve(game, 'join_social', { platform: platform.id }, onChange); }}>Join</button></article>)}</div></section> : <SocialAccount game={game} onChange={onChange} />}
  </div>;
}

function SocialAccount({ game, onChange }: { game: Game; onChange: () => void }) {
  const account = game.state.social!;
  const [note, setNote] = useState('');
  const act = (tone: string) => setNote(resolve(game, 'post_social', { tone }, onChange));
  return <div className="social-account"><section className="social-stats"><h3>@{account.handle}</h3><p>{account.followers} followers · {account.posts} posts</p><p className="meta">Posts can build an audience. Big flexes get attention, but can put people off.</p></section>{note && <p className="shift-note" role="status">{note}</p>}<section className="social-post-actions"><h3>Post something</h3><button data-nav onClick={() => act('honest')}>Share a normal day</button><button data-nav onClick={() => act('kind')}>Give someone credit</button><button data-nav onClick={() => act('show_off')}>Show off a win</button><button data-nav onClick={() => act('bold')}>Start a row</button></section><button data-nav className="social-quiet" onClick={() => { resolve(game, 'toggle_social', {}, onChange); }}>Go quiet / come back</button></div>;
  return <div className="social-account"><section className="social-stats"><h3>@{account.handle}</h3><p>{account.followers} followers · {account.posts} posts</p><p className="meta">Posts can build an audience. Big flexes get attention, but can put people off.</p></section>{note && <p className="shift-note" role="status">{note}</p>}<section className="social-post-actions"><h3>Post something</h3><button data-nav onClick={() => act('honest')}>Share a normal day</button><button data-nav onClick={() => act('kind')}>Give someone credit</button><button data-nav onClick={() => act('show_off')}>Show off a win</button><button data-nav onClick={() => act('bold')}>Start a row</button></section><section className="social-feed"><h3>Recent posts</h3>{account.feed.length ? account.feed.slice(-6).reverse().map((post, i) => <article key={`${post.day}-${i}`}><span className="meta">{formatDate(post.day, game.state.region)} · {post.reach} people reached</span><strong>{post.tone === 'show_off' ? 'A win worth sharing' : post.tone === 'bold' ? 'A bold take' : post.tone === 'kind' ? 'Gave someone credit' : 'A normal day'}</strong><p>{post.replies} reply{post.replies === 1 ? '' : 'ies'}</p></article>) : <p className="meta">Your first post will show here.</p>}</section>{account.comments.length > 0 && <section className="social-comments"><h3>Someone replied</h3><p>“{account.comments[0]}”</p><button data-nav onClick={() => setNote(resolve(game, 'reply_social', { style: 'friendly' }, onChange))}>Reply kindly</button><button data-nav onClick={() => setNote(resolve(game, 'reply_social', { style: 'sharp' }, onChange))}>Clap back</button></section>}<button data-nav className="social-quiet" onClick={() => { resolve(game, 'toggle_social', {}, onChange); }}>Go quiet / come back</button></div>;
}
