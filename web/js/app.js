// One page with four views, so Python loads once and the molecule stays while the view changes.
import { render } from '../vendor/htm-preact.js';
import { html, View } from './ui.js';
import { session, update } from './session.js';
import { LOGO, REPO, SOURCE } from './config.js';
import { check } from './properties.js';
import { Overview } from './views/overview.js';
import { Molecule } from './views/molecule.js';
import { Fitting } from './views/fitting.js';
import { Docs } from './views/docs.js';
import { Switcher } from './views/switcher.js';

const NAV = [
	['overview', 'Overview', Overview],
	['molecule', 'Molecule', Molecule],
	['fitting', 'Fitting', Fitting],
	['docs', 'Docs', Docs]
];
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// #/docs/f7_1 -> ['docs', 'f7_1']
function route() {
	const [name, ...rest] = window.location.hash.replace(/^#\/?/, '').split('/');
	return NAV.some((n) => n[0] === name) ? [name, decodeURIComponent(rest.join('/'))] : ['overview', ''];
}

class App extends View {
	constructor(props) {
		super(props);
		this.state = { route: route(), pos: null };
		this.setNav = (el) => {
			this.nav = el;
		};
	}
	mounted() {
		this.measure = () => {
			if (this.nav)
				this.setState({
					pos: [...this.nav.querySelectorAll('a')].map((a) => ({ l: a.offsetLeft, w: a.offsetWidth }))
				});
		};
		this.measure();
		document.fonts.ready.then(this.measure);
		window.addEventListener('resize', this.measure);
		window.addEventListener('hashchange', () => {
			if (route()[0] !== this.state.route[0]) window.scrollTo(0, 0);
			this.setState({ route: route() });
		});
		// the version, before Python has started
		fetch(SOURCE + 'constants.py')
			.then((r) => (r.ok ? r.text() : ''))
			.then((t) => {
				const m = /^VERSION\b.*?"([^"]+)"/m.exec(t);
				if (m && !session.version) update({ version: m[1] });
			})
			.catch(() => {});
	}
	status() {
		const { boot, meta, busy } = session;
		if (boot.phase === 'idle') return ['#B8C0D6', 'Python starts on the Molecule page'];
		if (boot.phase === 'failed') return ['#B3261E', 'Python could not start'];
		if (boot.phase === 'loading' || !meta)
			return ['#A66A00', `Loading Python${boot.step ? ` · ${boot.step} of ${boot.of}` : ''}`];
		if (check(meta).length) return ['#B3261E', `This page does not match molprops ${meta.version}`];
		return busy
			? ['#A66A00', 'Calculating…']
			: ['#1E8A5A', 'Python ready · rdkit, chemicals, thermo, ugropy · loaded in this tab'];
	}
	render() {
		const {
				route: [name, rest],
				pos
			} = this.state,
			at = NAV.findIndex((n) => n[0] === name),
			p = pos && pos[at],
			[dot, status] = this.status(),
			Page = NAV[at][2];
		document.title = `molprops – ${NAV[at][1]}`;
		const drift = session.meta ? check(session.meta) : [];
		return html`
			<div style="min-height: calc(100vh / var(--zoom)); display: flex; flex-direction: column;
				font-family: 'IBM Plex Sans', system-ui, sans-serif; color: #141A2E; background: #F5F6FA">
				${header({
					version: session.version ? `v${session.version} · web` : 'web',
					dot,
					status,
					setNav: this.setNav,
					items: NAV.map(([id, label], i) => ({
						label,
						href: `#/${id}`,
						cur: i === at ? 'page' : 'false',
						click: null,
						style: `display: inline-flex; align-items: center; height: 44px; padding: 0; text-decoration: none; font-size: 15px; font-weight: 500; color: ${i === at ? '#141A2E' : '#4A5168'};`
					})),
					bar:
						'position: absolute; bottom: 2px; height: 3px; border-radius: 2px; background: #0027A4; pointer-events: none; '
						+ (p ? `left: ${p.l}px; width: ${p.w}px; opacity: 1; ` : 'left: 0; width: 0; opacity: 0; ')
						+ (reduced()
							? ''
							: 'transition: left 0.35s cubic-bezier(0.4, 0, 0.2, 1), width 0.35s cubic-bezier(0.4, 0, 0.2, 1);')
				})}
				${drift.length > 0 && html`
					<p role="alert" class="note" style="padding: 10px 32px; background: #FDF0F0; color: #7A1A1A">
						This page does not match the molprops it runs: ${drift.join('; ')}. Update js/properties.js.
					</p>
				`}
				${(Page === Molecule || Page === Fitting) && html`<${Switcher} />`}
				<${Page} key=${session.shown} rest=${rest} />
				${footer}
			</div>
		`;
	}
}

const header = (v) => html`
	<header style="background: #FFFFFF; border-bottom: 1px solid #D6DBE8; font-family: 'IBM Plex Sans', system-ui, sans-serif;
		color: #141A2E">
		<div style="max-width: var(--page-max); margin: 0 auto; padding: 12px 32px; min-height: 64px; box-sizing: border-box;
			display: flex; flex-wrap: wrap; align-items: center; gap: 24px">
			<div style="display: flex; align-items: center; gap: 10px">
				<a href="#/overview" aria-label="molprops overview" style="display: flex">
					<img src=${LOGO} alt="molprops" style="height: 34px; width: auto" />
				</a>
				<span style="font-family: 'IBM Plex Mono', monospace; font-size: 12px; padding: 2px 8px; border-radius: 999px;
					color: #141A2E; font-weight: 600">
					${v.version}
				</span>
			</div>
			<nav
				aria-label="Main" ref=${v.setNav}
				style="position: relative; display: flex; align-items: center; gap: 28px; height: 44px"
			>
				${v.items.map((it) => html`
					<a href=${it.href} aria-current=${it.cur} onClick=${it.click} style=${it.style}>${it.label}</a>
				`)}
				<span aria-hidden="true" style=${v.bar}></span>
			</nav>
			<div style="margin-left: auto; display: flex; align-items: center; gap: 8px; font-size: 13px; color: #4A5168;
				padding: 6px 12px; border: 1px solid #D6DBE8; border-radius: 999px">
				<span aria-hidden="true" style="width: 8px; height: 8px; border-radius: 50%; background: ${v.dot}"></span>
				<span role="status">${v.status}</span>
			</div>
		</div>
	</header>
`;

const footer = html`
	<footer style="background: #FFFFFF; border-top: 1px solid #D6DBE8; font-family: 'IBM Plex Sans', system-ui, sans-serif">
		<div style="max-width: var(--page-max); margin: 0 auto; padding: 12px 32px; min-height: 64px; box-sizing: border-box;
			display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 10px 18px;
			font-size: 12px; color: #141A2E; font-family: 'IBM Plex Mono', monospace">
			<span>Andrea Giuseppe Landella</span>
			<span aria-hidden="true" style="color: #4A5168">·</span>
			<span>Built with the assistance of Claude Code</span>
			<span aria-hidden="true" style="color: #4A5168">·</span>
			<a href=${`https://github.com/${REPO}`} style="color: inherit; font-weight: 600; text-decoration: none">
				${`repo:${REPO}`}
			</a>
		</div>
	</footer>
`;

render(html`<${App} />`, document.getElementById('app'));
