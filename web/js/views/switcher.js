// The molecules of the page: one is active, the others wait in the list. Shown on Molecule and Fitting.
import { html, View, icon } from '../ui.js';
import { addMolecule, molecules, removeMolecule, session, switchTo, undoRemove } from '../session.js';

// from this many molecules on, the list has a search
const MANY = 9;
const label = (m) => m.name.trim() || 'New molecule';
const formula = (m) => (m.result ? m.result.formula : ''),
	mass = (m) => (m.result ? `${m.result.molweight.toFixed(3)} g/mol` : '');
// a SMILES without its estimates
const waits = (m) => !!m.smiles.trim() && !m.est;
const alike = (a, b) => label(a).toLowerCase() === label(b).toLowerCase();
// the name on screen: the second Ethanol is Ethanol (2)
function title(m, all) {
	const i = all.filter((x) => alike(x, m)).findIndex((x) => x.id === m.id);
	return i > 0 ? `${label(m)} (${i + 1})` : label(m);
}
// the structure of the SMILES as it is now, '' until Python has read it
const structure = (m) => (m.result && m.result.smiles === m.smiles.trim() ? m.result.inchikey : '') || '';

const dot = (m) => waits(m) && html`
	<span class="mol-dot" role="img" aria-label="not estimated yet" title="Not estimated yet"></span>
`;

export class Switcher extends View {
	constructor(props) {
		super(props);
		this.state = { open: false, q: '' };
		this.setRoot = (el) => {
			this.root = el;
		};
		this.away = (e) => {
			if (this.root && !e.target.closest('.mol-keep')) this.close();
		};
	}
	mounted() {
		document.addEventListener('mousedown', this.away);
	}
	componentWillUnmount() {
		super.componentWillUnmount();
		document.removeEventListener('mousedown', this.away);
	}
	close() {
		if (this.state.open) this.setState({ open: false, q: '' });
	}
	escape() {
		if (this.state.open) {
			this.close();
			this.focus();
		}
	}
	// what had the focus may be gone: give it to the selector, or to the Add button where there is nothing to select
	focus() {
		setTimeout(() => {
			// the user may already be in another field: leave it there
			const at = document.activeElement;
			if (!this.root || (at && at !== document.body && !this.root.contains(at))) return;
			const el = this.root.querySelector('.mol-sel:not(:disabled)') || this.root.querySelector('.mol-add');
			if (el) el.focus();
		});
	}
	pick(id) {
		this.close();
		switchTo(id);
		this.focus();
	}
	remove(id) {
		removeMolecule(id);
		if (session.list.length < 2) this.setState({ open: false, q: '' });
		this.focus();
	}
	// an empty Molecule page, with the cursor in its Name
	add() {
		this.close();
		addMolecule();
		const start = () =>
			setTimeout(() => {
				const el = document.querySelector('#name');
				if (el) el.focus();
			});
		if (window.location.hash === '#/molecule') {
			start();
			return;
		}
		window.addEventListener('hashchange', start, { once: true });
		window.location.hash = '#/molecule';
	}
	list(all) {
		const q = this.state.q.trim().toLowerCase(),
			hits = all.filter((m) => `${label(m)} ${m.smiles} ${formula(m)}`.toLowerCase().includes(q));
		return html`
			<div class="mol-pop mol-list">
				${all.length >= MANY && html`
					<div class="mol-find">
						<input
							class="mol-field" aria-label="Find a molecule" placeholder="Find by name, formula or SMILES"
							autocomplete="off" spellcheck="false" value=${this.state.q}
							onInput=${(e) => this.setState({ q: e.target.value })}
						/>
					</div>
				`}
				<div class="mol-menu" role="group" aria-label="Molecules">
					${hits.map((m) => html`
						<div key=${m.id} class=${`mol-item${m.id === session.id ? ' is-on' : ''}`}>
							<button
								type="button" class="mol-pick" aria-current=${String(m.id === session.id)}
								onClick=${() => this.pick(m.id)}
							>
								<span class="mol-name">${title(m, all)}</span>
								${dot(m)}
								<span class="mol-small">${formula(m)}</span>
								<span class="mol-small mol-mass">${mass(m)}</span>
							</button>
							${this.cross(m, all)}
						</div>
					`)}
					${!hits.length && html`<p class="note" style="padding: 8px 10px">No molecule matches.</p>`}
				</div>
			</div>
		`;
	}
	// the active molecule is in the list already, or its name is: a note, the user may want both
	twin(m, all) {
		if (!m || session.busy || !structure(m)) return null;
		const others = all.filter((x) => x.id !== m.id),
			same = others.find((x) => structure(x) === structure(m));
		if (same) return html`
			<p class="mol-note" role="status">
				Same structure as ${title(same, all)} (${all.indexOf(same) + 1} of ${all.length}). <button type="button" onClick=${() => this.pick(same.id)}>Go to it</button>
			</p>
		`;
		return m.name.trim() && others.some((x) => alike(x, m)) ? html`
			<p class="mol-note" role="status">Another molecule is also called ${label(m)}.</p>
		` : null;
	}
	cross(m, all) {
		return html`
			<button
				type="button" class="mol-cross" aria-label=${`Remove ${title(m, all)}`} title="Remove"
				onClick=${() => this.remove(m.id)}
			>
				${icon('close', 14, 2.2)}
			</button>
		`;
	}
	render() {
		const all = molecules(),
			at = all.findIndex((m) => m.id === session.id),
			m = all[at],
			{ undo } = session,
			open = this.state.open && all.length > 1;
		return html`
			<div class="mol-row" ref=${this.setRoot}>
				<div class="mol-keep mol-box">
					<button
						type="button" class=${`mol-sel${all.length === 1 ? ' is-one' : ''}`} disabled=${all.length < 2}
						aria-expanded=${String(open)}
						aria-label=${m ? `Molecule: ${title(m, all)}${waits(m) ? ', not estimated yet' : ''}` : 'No molecule yet'}
						onClick=${() => this.setState({ open: !open, q: '' })}
					>
						${m ? html`
							<span class="mol-name">${title(m, all)}</span>
							${dot(m)}
							<span class="mol-small">${formula(m)}</span>
							<span class="mol-small mol-mass">${mass(m)}</span>
						` : html`<span class="mol-none">No molecule yet</span>`}
						${all.length > 1 && icon('down', 16, 2.2)}
					</button>
					${all.length === 1 && this.cross(m, all)}
					${open && this.list(all)}
				</div>
				<button type="button" class="btn btn-secondary btn-sm mol-add" onClick=${() => this.add()}>
					${icon('plus', 16, 2.2)}
					<span>Add molecule</span>
				</button>
				${all.length > 1 && !undo && html`<span class="mol-small">${at + 1} of ${all.length}</span>`}
				${all.some(waits) && html`
					<span class="mol-key">
						<span class="mol-dot" aria-hidden="true"></span>Properties not estimated yet: needed for Fitting
					</span>
				`}
				${undo && html`
					<span class="mol-undo" role="status">
						${label(undo.gone)} removed. <button type="button" onClick=${() => { this.close(); undoRemove(); this.focus(); }}>Undo</button>
					</span>
				`}
				${this.twin(m, all)}
			</div>
		`;
	}
}
