// The box on the Overview: the first rows of a molecule on each side, and a click turns it to the next one.
import { html, Component, Line } from '../ui.js';
import { PROPERTIES, T_REF } from '../properties.js';
import { fmt, toUnit, unitOf, unitsOf } from '../units.js';
import { EXAMPLES } from '../examples.js';

const COUNT = Object.keys(PROPERTIES).length;
const ROWS = ['T_c', 'T_nb', 'P_sat', 'v_ls', 'Cp_l'];
// width of the columns, %, the same for every molecule, so that nothing moves from one to the next
const WIDTHS = [31.38, 11.27, 9.3, 12.89, 13.85, 21.31];
const TURN = 770; // ms, a little more than the transition of .flip-in in app.css
const dash = html`<span class="na">—</span>`;
const arrow = html`
	<svg
		aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
		stroke-linecap="round" stroke-linejoin="round"
	>
		<path d="M5 12h14M13 6l6 6-6 6"></path>
	</svg>
`;

// open: called with the molecule whose full table is asked for
export class TurningBox extends Component {
	constructor(props) {
		super(props);
		// sides: the molecule on each of the two; the one in front is turns % 2. The units are those of this box only
		this.state = { turns: 0, sides: [0, 1], turning: '', preset: 'eng', units: {} };
		this.box = (el) => {
			this.el = el;
		};
		this.next = () => {
			const { turns, sides } = this.state;
			this.show((sides[turns % 2] + 1) % EXAMPLES.length);
		};
		// a click on a menu, a link or a button of the box keeps its own meaning, and a double-click on a text selects it
		this.click = (e) => {
			if (!e.target.closest('button, select, a, label, .line')) this.next();
		};
	}
	componentDidMount() {
		// the drawings, before they are needed
		for (const { svg } of EXAMPLES) new Image().src = svg;
		this.align = () => this.snap();
		window.addEventListener('resize', this.align);
		this.watch = new ResizeObserver(this.align);
		this.watch.observe(document.body);
		this.watch.observe(this.el);
		document.fonts.ready.then(this.align);
	}
	componentWillUnmount() {
		window.removeEventListener('resize', this.align);
		this.watch.disconnect();
		clearTimeout(this.rest);
		cancelAnimationFrame(this.frame);
	}
	// moves the box by less than a pixel, on to the pixels of the screen: a layer between two pixels would be blurred
	snap() {
		const { el } = this;
		if (!el) return;
		el.style.left = el.style.top = '0px';
		const r = el.getBoundingClientRect(),
			zoom = r.width / el.offsetWidth || 1,
			dpr = window.devicePixelRatio || 1;
		const by = (v) => `${((Math.round(v * dpr) / dpr - v) / zoom).toFixed(4)}px`;
		el.style.left = by(r.left + window.scrollX);
		el.style.top = by(r.top + window.scrollY);
	}
	// molecule i goes on the side at the back, then the box turns by half a turn
	show(i) {
		const { turns, sides } = this.state,
			next = [...sides],
			on = document.activeElement;
		next[(turns + 1) % 2] = i;
		this.keep = this.keep || (this.el.contains(on) && on.classList.contains('box-next'));
		clearTimeout(this.rest);
		cancelAnimationFrame(this.frame);
		// first the new side in front, with the box turned away; once that is drawn, the box turns to it
		this.setState({ turns: turns + 1, sides: next, turning: ' is-turning' });
		this.frame = requestAnimationFrame(() => {
			this.frame = requestAnimationFrame(() => {
				this.setState({ turning: ' is-turning go' });
				this.rest = setTimeout(
					() =>
						this.setState({ turning: '' }, () => {
							// the keyboard stays on the button of the side in front
							if (this.keep)
								this.el.querySelector('.face:not(.is-back) .box-next').focus({ preventScroll: true });
							this.keep = false;
						}),
					TURN
				);
			});
		});
	}
	render({ open }, { turns, sides, turning, preset, units }) {
		return html`
			<div class=${'flip' + turning} ref=${this.box} onClick=${this.click}>
				<div class="flip-in">
					${sides.map((i, side) =>
						face({
							m: EXAMPLES[i],
							id: `box-units-${side}`,
							back: side !== turns % 2,
							preset,
							units,
							next: this.next,
							open: () => open(EXAMPLES[i]),
							// the Units menu sets every row; a row can then take a unit of its own
							setPreset: (e) => this.setState({ preset: e.target.value, units: {} }),
							setUnit: (key) => (e) => this.setState({ units: { ...units, [key]: e.target.value } })
						})
					)}
				</div>
			</div>
		`;
	}
}

const face = ({ m, id, back, preset, units, next, open, setPreset, setUnit }) => html`
	<figure
		key=${id} class=${back ? 'card face is-back' : 'card face'} aria-hidden=${String(back)}
		style="min-width: 0; margin: 0; padding-top: 18px; display: flex; flex-direction: column; gap: 18px"
	>
		<div style="display: flex; flex-wrap: wrap; gap: 18px; align-items: center">
			<img
				src=${m.svg} alt=${`Structure of ${m.name}, drawn by RDKit from the SMILES`}
				style="display: block; width: 200px; height: auto; aspect-ratio: 284 / 154; background: #F5F6FA;
					border-radius: 8px"
			/>
			<div class="facts">
				<dl>
					<dt>Name</dt>
					<dd style="font-weight: 600"><${Line} text=${m.name} /></dd>
					<dt>Formula</dt>
					<dd class="mono"><${Line} text=${m.formula} /></dd>
					<dt>MM [g/mol]</dt>
					<dd class="mono"><${Line} text=${m.mm.toFixed(3)} /></dd>
					<dt>SMILES</dt>
					<dd class="mono is-wide"><${Line} text=${m.smiles} /></dd>
				</dl>
				<div class="facts-units">
					<label for=${id} class="mono" style="font-size: 12px; color: #4A5168">Units</label>
					<select
						id=${id} value=${preset} onChange=${setPreset}
						style="min-height: 44px; padding: 0 10px; border: 1px solid #B8C0D6; border-radius: 8px;
							font: inherit; font-size: 14px; background: #FFFFFF"
					>
						<option value="eng">Engineering</option>
						<option value="si">SI (Python)</option>
					</select>
				</div>
			</div>
		</div>
		<div class="t-box">
			<table class="t" style="min-width: 520px; table-layout: fixed">
				<thead>
					<tr>
						${['Property', 'Key', 'Data', 'DB Data', 'Est Data', 'Unit'].map((label, n) => html`
							<th
								scope="col"
								style=${`width: ${WIDTHS[n]}%${n > 1 && n < 5 ? '; text-align: right' : ''}`}
							>
								${label}
							</th>
						`)}
					</tr>
				</thead>
				<tbody>
					${ROWS.map((key) => {
						const unit = unitOf(key, { preset, units }),
							[db, est] = m.rows[key].map((x) => (x === null ? dash : fmt(toUnit(x, key, unit))));
						return html`
							<tr key=${key}>
								<th scope="row" class="c-prop">${PROPERTIES[key].name}</th>
								<td class="c-key">${key}</td>
								<td class="c-num">${dash}</td>
								<td class="c-num">${db}</td>
								<td class="c-est">${est}</td>
								<td>
									<select
										aria-label=${`Unit of ${key}`} value=${unit} onChange=${setUnit(key)}
										class="unit"
									>
										${unitsOf(key).map((u) => html`<option value=${u}>${u}</option>`)}
									</select>
								</td>
							</tr>
						`;
					})}
				</tbody>
			</table>
		</div>
		<figcaption style="font-size: 12px; color: #4A5168">
			${`${ROWS.length} of the ${COUNT} rows for ${m.name}${m.T === T_REF ? '' : `, at ${m.T} K`}.`} <a href="#/molecule" onClick=${open}>See the full table</a>
			<button type="button" class="btn btn-soft btn-sm btn-compact box-next" onClick=${next}>
				Next molecule${arrow}
			</button>
		</figcaption>
	</figure>
`;
