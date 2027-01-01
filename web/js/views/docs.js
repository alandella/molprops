// Docs: the files of docs/, read and rendered as they are now.
import { html, View, Status } from '../ui.js';
import { DOCS } from '../config.js';
import { block, esc, inline, sections, split } from '../markdown.js';

// the property keys of each article of estimate.md, in the order of the file, for the links of the data table
const KEYS = [
	[['T_c'], ['P_c'], ['v_c'], ['Z_c'], ['omega']],
	[['T_nb'], ['T_m'], ['P_sat'], ['Dh_ev'], ['phi_sat', 'phi_l', 'phi_v']],
	[['v_ls'], ['v_l'], ['v_v'], ['v_vs'], ['rho_ls', 'rho_vs', 'rho_l', 'rho_v']],
	[['Dh0_f'], ['Dg0_f'], ['Cp_ig'], ['Cp_l'], ['Cp_g']],
	[['mu_l'], ['mu_g'], ['k_l'], ['k_g'], ['sigma']]
];
const FILES = ['databank.md', 'estimate.md', 'fitting.md'];
let library = null,
	loading = null;

// "Critical volume, $v_c$ (m3/mol)" -> name, and the title with the unit in brackets
function heading(head) {
	const m = /^(.*?), (.*) \(([^)]*(?:\)[^)]*)?)\)$/.exec(head);
	return m
		? { name: m[1], title: `${esc(m[1])}, ${inline(m[2])}${m[3] === 'NONE' ? '' : ` [${inline(m[3])}]`}` }
		: { name: head.split(',')[0], title: inline(head) };
}

// articles by id, each rendered when it is opened; groups for the sidebar
function read(databank, estimate, fitting) {
	const articles = {},
		byKey = {},
		tree = [[], [], []];
	const add = (id, file, cat, title, html_) => {
		articles[id] = { file, cat, title, html: html_ };
	};

	// the chapters with an article for each property are those with numbered sections
	let chapter = 0;
	for (const { head, body } of split(estimate, 2).parts) {
		if (head === 'Contents') continue;
		const { intro, parts } = split(body, 3);
		if (!parts.length) {
			const id =
				'e-'
				+ head
					.replace(/^\d+\. /, '')
					.toLowerCase()
					.replace(/[^a-z]+/g, '-');
			add(id, 1, 'docs/estimate.md', inline(head), () => sections(body));
			tree[1].push({ id, name: head });
			continue;
		}
		const keys = KEYS[chapter++] || [],
			group = { name: head, items: [] };
		parts.forEach((p, j) => {
			const { name, title } = heading(p.head.replace(/^[\d.]+ /, '')),
				id = `e${chapter}_${j + 1}`,
				note = intro.trim() ? `<div class="doc-note">${block(intro)}</div>` : '';
			add(id, 1, head, title, () => note + sections(p.body));
			group.items.push({ id, name });
			if (keys.length === parts.length) for (const key of keys[j]) byKey[key] = id;
		});
		tree[1].push(group);
	}

	// the other two files have numbered chapters, some with numbered sections
	const chapters = (text, file, letter, name) => {
		const { intro, parts } = split(text, 2),
			first = intro.indexOf('\n'),
			path = 'docs/' + FILES[file];
		add(letter + '0', file, path, inline(intro.slice(2, first).replace('molprops - ', '')), () =>
			block(intro.slice(first))
		);
		tree[file].push({ id: letter + '0', name });
		for (const { head, body } of parts) {
			if (head === 'Contents') continue;
			const id = letter + head.split('.')[0],
				subs = split(body, 3);
			add(id, file, path, inline(head), () => sections(subs.intro));
			if (!subs.parts.length) {
				tree[file].push({ id, name: head });
				continue;
			}
			const group = { name: head, items: [{ id, name: 'Overview' }] };
			for (const p of subs.parts) {
				const sub = letter + p.head.split(' ')[0].replace('.', '_');
				add(sub, file, `${path} · ${head}`, inline(p.head), () => sections(p.body));
				group.items.push({ id: sub, name: p.head.split(',')[0] });
			}
			tree[file].push(group);
		}
	};
	chapters(databank, 0, 'd', 'Databank and data sources');
	chapters(fitting, 2, 'f', 'Fitting of the databank correlations');
	return { articles, byKey, tree };
}

async function text(name) {
	const answer = await fetch(DOCS + name);
	if (!answer.ok)
		throw new Error(
			`docs/${name} not found (${answer.status}). Serve the root folder of the repository and open its index.html.`
		);
	return answer.text();
}

export class Docs extends View {
	constructor(props) {
		super(props);
		this.state = { files: null, group: undefined, error: '' };
	}
	mounted() {
		if (library) return;
		loading =
			loading
			|| Promise.all(FILES.map(text)).then((texts) => {
				library = read(...texts);
			});
		loading.then(
			() => this.setState({}),
			(error) => {
				loading = null;
				this.setState({ error: error.message });
			}
		);
	}
	// another file opens at its first article; the one on screen folds or unfolds
	pick(i, now, files) {
		if (i !== now) window.location.hash = '#/docs/' + library.tree[i][0].id;
		else this.setState({ files: files.map((open, j) => (j === i ? !open : open)) });
	}
	componentDidUpdate(before) {
		if (before.rest !== this.props.rest) this.setState({ files: null, group: undefined });
	}
	render() {
		if (!library) return html`
			<main style="flex: 1 0 auto; width: 100%; max-width: var(--page-max); margin: 0 auto; padding: 28px 32px 40px;
				box-sizing: border-box">
				<${Status}>${this.state.error || 'Reading the documentation…'}</${Status}>
			</main>
		`;
		const { articles, byKey, tree } = library,
			[key, ...label] = this.props.rest.split(':'),
			came = byKey[key];
		const id = came || (articles[this.props.rest] ? this.props.rest : 'e-properties'),
			shown = articles[id];
		if (shown.done === undefined) shown.done = shown.html();
		// the file and the group of the article are open, until the reader folds or unfolds one
		const files = this.state.files || FILES.map((_, i) => i === shown.file),
			home = tree.flat().find((g) => g.items && g.items.some((x) => x.id === id));
		const group = this.state.group === undefined ? home && home.name : this.state.group;
		const link = (x, cls) => html`
			<a href=${'#/docs/' + x.id} class=${cls} aria-current=${String(x.id === id)}>${x.name}</a>
		`;
		return html`
			<main style="flex: 1 0 auto; width: 100%; max-width: var(--page-max); margin: 0 auto; padding: 28px 32px 40px;
				display: flex; flex-wrap: wrap; justify-content: center; gap: 24px; align-items: flex-start;
				box-sizing: border-box">
				<nav
					aria-label="Documentation"
					style="flex: 0 1 329px; background: #FFFFFF; border: 1px solid #D6DBE8; border-radius: 12px;
						padding: 16px; box-sizing: border-box; display: flex; flex-direction: column"
				>
					${FILES.map((file, i) => html`
						<button
							type="button" class="side-link side-cat side-file"
							style="font-family: 'IBM Plex Mono', monospace; font-size: 12px; padding-left: 8px"
							aria-current=${String(i === shown.file)} aria-expanded=${String(files[i])}
							onClick=${() => this.pick(i, shown.file, files)}
						>
							<span>docs/${file}</span>
							${chevron}
						</button>
						<div class=${files[i] ? 'acc open' : 'acc'}>
							<div style="display: flex; flex-direction: column; gap: 2px">
								${tree[i].map((x) => (!x.items ? link(x, 'side-link') : html`
									<button
										type="button" class="side-link side-cat"
										aria-expanded=${String(group === x.name)}
										onClick=${() => this.setState({ group: group === x.name ? null : x.name, files })}
									>
										<span>${x.name}</span>
										${chevron}
									</button>
									<div class=${group === x.name ? 'acc open' : 'acc'}>
										<div>${x.items.map((y) => link(y, 'side-link sub'))}</div>
									</div>
								`))}
							</div>
						</div>
					`)}
				</nav>
				<article
					class="doc"
					style="flex: 999 1 420px; min-width: 0; max-width: calc(var(--page-max) - 580px);
						background: #FFFFFF; border: 1px solid #D6DBE8; border-radius: 12px; padding: 32px 40px;
						box-sizing: border-box; display: flex; flex-direction: column; gap: 18px; line-height: 1.6;
						font-size: 16px"
				>
					<div style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center; font-size: 13px;
						color: #4A5168">
						<a href="#/molecule">← Back to the data table</a>
						${came && label.length > 0 && html`
							<span aria-hidden="true">·</span>
							<span>
								You came from <span class="mono">${key}</span>, Est Method <span class="mono" style="font-weight: 600">${label.join(':')}</span>
							</span>
						`}
					</div>
					<div class="doc-cat">${shown.cat}</div>
					<h1 dangerouslySetInnerHTML=${{ __html: shown.title }}></h1>
					<div
						key=${id} style="display: flex; flex-direction: column; gap: 18px"
						dangerouslySetInnerHTML=${{ __html: shown.done }}
					></div>
					<p style="margin: 0; font-size: 13px; color: #4A5168">
						Rendered from <span class="mono">docs/${FILES[shown.file]}</span>, with the equations typeset from its LaTeX.
					</p>
				</article>
			</main>
		`;
	}
}

const chevron = html`
	<svg
		class="chev" aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#4A5168"
		stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"
	>
		<path d="m6 9 6 6 6-6"></path>
	</svg>
`;
