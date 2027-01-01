// Molecule: the inputs, the structure and the data table.
import {
	html,
	View,
	Code,
	Line,
	Status,
	bootText,
	dict,
	fileName,
	icon,
	messageBox,
	messagePopup,
	save,
	svgUrl
} from '../ui.js';
import {
	call,
	described,
	estimateOf,
	inputs,
	isPoint,
	load,
	named,
	picks,
	pythonLines,
	session,
	setData,
	setName,
	setPick,
	setSmiles,
	setT,
	start,
	Tof,
	update
} from '../session.js';
import { PROPERTIES, SECTIONS, T_REF, candidates } from '../properties.js';
import { clean, fmt, hasUnit, onlyNum, readT, readValue, toUnit, unitOf, unitsOf } from '../units.js';

const NA = 'na',
	red = (bad) => (bad ? '#B3261E' : '#B8C0D6');
const docsLink = (key, label) => '#/docs/' + encodeURIComponent(`${key}:${label}`);
// difference from the databank, relative to its value; both in the unit on screen, as °C and °F have another zero
const versus = (x, db) => (db ? `${x < db ? '−' : '+'}${(Math.abs((x - db) / db) * 100).toFixed(1)} %` : '—');

export class Molecule extends View {
	constructor(props) {
		super(props);
		// only what is on screen: the inputs themselves are in the session
		this.state = {
			zoom: false,
			tx: {},
			tAll: null,
			badT: {},
			edit: null,
			add: null,
			all: null,
			info: '',
			smFocus: false,
			msg: null,
			copied: false,
			done: '',
			problem: null
		};
		// stable functions, so the search field takes the focus once, when the pop-up opens
		this.addBtn = (el) => {
			this.addEl = el;
		};
		this.focusAdd = (el) => {
			if (el) el.focus();
		};
	}
	mounted() {
		start();
	}
	escape() {
		if (this.state.add) this.closeAdd();
		else if (this.state.all) this.closeAll();
		else if (this.state.info) this.closeInfo();
		else this.setState({ zoom: false, msg: null });
	}

	// a T typed in the table counts when the field is left, or on Enter; an empty one goes back to 298.15 K
	// a wrong one stays in its field, in red, and the table keeps its T; badT: { key, or all: why }
	setT(key) {
		const typed = this.state.tx[key];
		if (typed === undefined) return;
		const read = typed.trim() ? readT(typed) : { si: T_REF };
		if (read.err) {
			this.setState({ badT: { ...this.state.badT, [key]: read.err } });
			return;
		}
		const tx = { ...this.state.tx },
			T = { ...session.T };
		delete tx[key];
		if (read.si !== T_REF) T[key] = read.si;
		else delete T[key];
		this.setState({ tx });
		if (T[key] !== session.T[key]) setT(T);
	}

	// the T above the table goes to every row, but not to those with a value of the user, which was measured at its own T
	freeRows() {
		return Object.keys(PROPERTIES).filter((key) => isPoint(key) && !(key in session.data));
	}
	setAllT() {
		const typed = this.state.tAll;
		if (typed === null) return;
		const read = typed.trim() ? readT(typed) : { si: T_REF };
		if (read.err) {
			this.setState({ badT: { ...this.state.badT, all: read.err } });
			return;
		}
		const T = { ...session.T },
			tx = { ...this.state.tx },
			badT = { ...this.state.badT },
			keys = this.freeRows();
		for (const key of keys) {
			delete tx[key];
			delete badT[key];
			if (read.si !== T_REF) T[key] = read.si;
			else delete T[key];
		}
		this.setState({ tAll: null, tx, badT });
		if (keys.some((key) => T[key] !== session.T[key])) setT(T);
	}

	// ---- the pop-up of a new input value
	closeAdd() {
		this.setState({ add: null });
		if (this.addEl) this.addEl.focus();
	}
	setAdd(change) {
		this.setState({ add: { ...this.state.add, ...change } });
	}
	pickAdd(key) {
		return {
			key,
			u: key ? unitOf(key, session) : '',
			T: key && isPoint(key) ? String(Tof(key)) : '',
			eKey: '',
			eV: '',
			eT: ''
		};
	}
	submitAdd() {
		const a = this.state.add,
			key = a.key,
			T = readT(a.T),
			point = key && isPoint(key),
			taken = Object.keys(session.data);
		const read = key ? readValue(key, a.v, a.u) : { err: a.v.trim() ? '' : 'Enter a value.' };
		const eKey = !key
			? candidates(a.q, taken).why || 'Choose a property.'
			: taken.includes(key)
				? `${key} is already in your input data: change it there.`
				: '';
		const eT = (point && T.err) || '';
		if (eKey || read.err || eT) {
			this.setAdd({ eKey, eV: read.err || '', eT });
			return;
		}
		if (point) {
			const next = { ...session.T },
				tx = { ...this.state.tx },
				badT = { ...this.state.badT };
			delete tx[key];
			delete badT[key];
			if (T.si !== T_REF) next[key] = T.si;
			else delete next[key];
			update({ T: next });
			this.setState({ tx, badT });
		}
		setData({ ...session.data, [key]: { v: a.v.trim(), u: a.u } });
		this.closeAdd();
	}

	// ---- the pop-up with every method of a property: its unit is its own, the table keeps the one it has
	openAll(key, button) {
		this.allEl = button;
		this.setState({ all: { key, u: unitOf(key, session) } });
	}
	closeAll() {
		this.setState({ all: null });
		if (this.allEl) this.allEl.focus();
	}
	allMethods({ key, u }) {
		const { rows, methods, label } = session.result,
			row = rows[key],
			db = row['DB Data'];
		if (!methods[key]) return null;
		const [, now] = estimateOf(key),
			first = methods[key][0][1],
			unit = hasUnit(key) ? u : null;
		const inUnit = (x) => (x === null ? null : Number(toUnit(x, key, u).toPrecision(10)));
		return {
			name: PROPERTIES[key].name,
			key,
			sub: [label, row['T [K]'] && `${row['T [K]']} K`, isPoint(key) && '1 atm'].filter(Boolean).join(' · '),
			copy: () =>
				this.copy(
					'all',
					dict(
						Object.entries({
							property: key,
							'T [K]': row['T [K]'],
							unit,
							methods: Object.fromEntries(methods[key].map(([x, m]) => [m, inUnit(x)])),
							'DB Data': inUnit(db),
							'DB Source': row['DB Source']
						})
					)
				),
			copyLabel: this.state.done === 'all' ? 'Copied' : 'Copy as dict',
			rows: methods[key].map(([x, m], i) => ({
				n: i + 1,
				m,
				href: docsLink(key, m),
				vs: versus(toUnit(x, key, u), toUnit(db, key, u)),
				x: fmt(toUnit(x, key, u)),
				used: m === now,
				onPick: () => setPick(key, m === now ? first : m)
			})),
			db: db === null ? '' : fmt(toUnit(db, key, u)),
			src: row['DB Source'],
			hasU: hasUnit(key),
			u,
			opts: unitsOf(key),
			onU: (e) => this.setState({ all: { key, u: e.target.value } }),
			// mu_l is the one property whose methods follow T, not an order of preference
			note:
				(key === 'mu_l'
					? 'The molprops default is JOBACK, else PRZEDZIECKI_SRIDHAR, below 0.70 T_c, LETSOU_STIEL above 0.76 T_c, and a blend of the two in between.'
					: 'In order of preference: the molprops default is the first method with a value.')
				+ ` Select another to show it in the table${session.meta.properties[key].sources.length ? ' and use it in Fitting' : ''}: this changes only this page, and no other row.`,
			vsNote:
				'vs DB Data: how far each estimate is from the databank value, as a percentage of that value; + is above it, − is below it.'
				+ (PROPERTIES[key].si === 'K'
					? ' For a temperature it changes with the unit, because K, °C and °F start from different zeros.'
					: ''),
			close: () => this.closeAll(),
			onOut: (e) => {
				if (e.target === e.currentTarget) this.closeAll();
			}
		};
	}

	// ---- the pop-ups of the types and of the groups, each with two copies
	openInfo(info, button) {
		this.infoEl = button;
		this.setState({ info });
	}
	closeInfo() {
		this.setState({ info: '' });
		if (this.infoEl) this.infoEl.focus();
	}
	molInfo(info) {
		const { families, groups, type, label } = session.result,
			types = info === 'types';
		const words = families.map((name) => name.replace(/_/g, ' ')).join(', ') || 'none found';
		const lines = Object.entries(groups).map(([method, found]) => [method, found && Object.entries(found)]);
		const text = types
			? words
			: lines
					.map(
						([method, found]) =>
							`${method}: ${found ? found.map(([name, n]) => `${n} x ${name}`).join(', ') : 'no groups for this molecule'}`
					)
					.join('\n');
		const copies = [
			[
				'dict',
				dict(
					types
						? [
								['functional_groups', families],
								['chemical_type', type]
							]
						: Object.entries(groups)
				)
			],
			['text', text]
		];
		return {
			title: types ? 'Types' : 'Groups',
			label,
			types,
			words,
			type,
			lines,
			copies: copies.map(([as, content]) => ({
				label: this.state.done === as ? 'Copied' : `Copy as ${as}`,
				copy: () => this.copy(as, content)
			})),
			close: () => this.closeInfo(),
			onOut: (e) => {
				if (e.target === e.currentTarget) this.closeInfo();
			}
		};
	}

	async exportAs(filetype) {
		const answer = await call('export', filetype);
		if (answer.error) this.setState({ problem: answer.error });
		else {
			this.setState({ problem: null });
			save(answer.name, answer.text);
		}
	}
	async savePng() {
		const { smiles, label } = session.result,
			{ svg } = await call('structure', smiles, label),
			image = new Image();
		image.onload = () => {
			const canvas = document.createElement('canvas');
			canvas.width = 568;
			canvas.height = 308;
			const pen = canvas.getContext('2d');
			pen.fillStyle = '#FFFFFF';
			pen.fillRect(0, 0, 568, 308);
			pen.drawImage(image, 0, 0, 568, 308);
			canvas.toBlob((blob) => save(`${fileName(label)}.png`, blob));
		};
		image.src = svgUrl(svg);
	}

	values() {
		const s = this.state,
			found = session.result,
			ok = !!found && described(),
			typed = inputs();
		// an unfinished SMILES is not an error while it is being typed
		const failed = described() && !!session.error,
			bad = failed && !s.smFocus,
			loading = session.boot.phase !== 'ready';
		const list = (ok ? found.messages : bad ? [session.error] : []).concat(s.problem ? [s.problem] : []);
		const secs = SECTIONS.map(({ title, keys }) => ({
			title,
			rows: keys.map((key) => {
				const point = isPoint(key),
					row = ok ? found.rows[key] : null,
					unit = unitOf(key, session);
				const db = row ? row['DB Data'] : null,
					[est, method] = row ? estimateOf(key) : [null, ''],
					src = row && row['DB Source'],
					label = method || '';
				const T = Tof(key),
					count = ((label && found.methods[key]) || []).length;
				const mine = ok && typed[key] !== undefined,
					fixed = row && !point ? row['T [K]'] : null;
				return {
					name: PROPERTIES[key].name,
					key,
					propCls: ok && session.est && !session.busy && point && est === null ? 'c-prop is-warn' : 'c-prop',
					pt: point,
					noPt: !point,
					tLabel: `T of ${key}, K`,
					t: point ? (s.tx[key] !== undefined ? s.tx[key] : String(T)) : fixed ? String(fixed) : '—',
					tNa: fixed ? '' : NA,
					tBad: String(!!s.badT[key]),
					onT: (e) =>
						this.setState({
							tx: { ...this.state.tx, [key]: clean(e, onlyNum) },
							badT: { ...this.state.badT, [key]: '' }
						}),
					setT: () => this.setT(key),
					keyT: (e) => {
						if (e.key === 'Enter') this.setT(key);
					},
					d: mine ? fmt(toUnit(typed[key], key, unit)) : '—',
					dCls: mine ? 'c-num is-data' : 'c-num',
					dNa: mine ? '' : NA,
					db: fmt(toUnit(db, key, unit)),
					dbNa: db === null ? NA : '',
					src: src || '—',
					srcNa: src ? '' : NA,
					est: fmt(toUnit(est, key, unit)),
					estCls: est === null ? 'c-num' : 'c-est',
					estNa: est === null ? NA : session.busy ? 'is-old' : '',
					m: label,
					noM: !label,
					mTitle: `How ${key} is estimated`,
					mHref: docsLink(key, label),
					more: count > 1 ? `+${count - 1}` : '',
					moreTitle: `Compare the ${count} methods of ${key}`,
					onMore: (e) => this.openAll(key, e.currentTarget),
					hasU: hasUnit(key),
					noU: !hasUnit(key),
					uCls: hasUnit(key) ? '' : 'c-unitless',
					uLabel: `Unit of ${key}`,
					u: unit,
					onU: (e) => update({ units: { ...session.units, [key]: e.target.value } }),
					opts: unitsOf(key)
				};
			})
		}));
		const temps = [...new Set(this.freeRows().map(Tof))];
		const a = s.add,
			hits = a ? candidates(a.q, Object.keys(session.data)) : null;
		return {
			...this.popup(),
			ready: ok && !!session.svg,
			notReady: !(ok && session.svg),
			svg: ok && session.svg ? svgUrl(session.svg) : '',
			noDraw:
				described() && session.busy
					? 'Drawing the structure…'
					: 'The structure appears once Name and SMILES are set',
			cap: ok ? 'drawn by RDKit · click to enlarge' : 'drawn by RDKit',
			title: ok ? found.label : session.name.trim() || '—',
			zoom: s.zoom && ok,
			openMol: () => this.setState({ zoom: true }),
			closeMol: () => this.setState({ zoom: false }),
			savePng: () => this.savePng(),
			name: session.name,
			setName: (e) => setName(e.target.value),
			hasName: named(),
			noName: !named(),
			smiles: session.smiles,
			setSmiles: (e) => {
				this.setState({ tx: {}, tAll: null, badT: {} });
				setSmiles(e.target.value);
			},
			smBad: String(bad),
			smLine: red(bad),
			smIn: () => this.setState({ smFocus: true }),
			smOut: () => this.setState({ smFocus: false }),
			smKey: (e) => {
				if (e.key === 'Enter') e.target.blur();
			},
			tAll: s.tAll !== null ? s.tAll : temps.length === 1 ? String(temps[0]) : '',
			tAllHint: temps.length > 1 ? 'mixed' : String(T_REF),
			tAllOff: !temps.length,
			tAllBad: String(!!s.badT.all),
			badT: Object.keys(s.badT)
				.filter((key) => s.badT[key])
				.map((key) =>
					key === 'all'
						? `T: ${s.badT.all} ${temps.length === 1 ? `Still using ${temps[0]} K.` : 'The rows keep their T.'}`
						: `T of ${key}: ${s.badT[key]} Still using ${Tof(key)} K.`
				),
			onTAll: (e) => this.setState({ tAll: clean(e, onlyNum), badT: { ...this.state.badT, all: '' } }),
			setAllT: () => this.setAllT(),
			keyTAll: (e) => {
				if (e.key === 'Enter') this.setAllT();
			},
			mol: ok
				? { f: found.formula, mm: found.molweight.toFixed(3), inchi: found.inchi || '—' }
				: { f: '—', mm: '—', inchi: '—' },
			noInfo: !ok,
			openTypes: (e) => this.openInfo('types', e.currentTarget),
			openGroups: (e) => this.openInfo('groups', e.currentTarget),
			preset: session.preset,
			setPreset: (e) => update({ preset: e.target.value, units: {} }),
			off: !ok || session.busy,
			loadDb: () => load('db'),
			estimate: () => load('est'),
			csv: () => this.exportAs('CSV'),
			json: () => this.exportAs('JSON'),
			waiting: (!ok && !bad) || loading,
			waitMsg: loading
				? bootText(session.boot)
				: failed
					? 'Finish the SMILES to fill the table.'
					: described()
						? 'Reading the molecule…'
						: named()
							? 'Enter a SMILES to fill the table.'
							: 'Enter a name, then a SMILES, to fill the table.',
			msgs: list.map((item) => this.message(item)),
			picks: ok ? picks() : [],
			secs,
			lines: pythonLines(),
			inputs: Object.keys(session.data).map((key) => {
				const d = session.data[key],
					read = readValue(key, d.v, d.u),
					wrong = read.err && s.edit !== key;
				return {
					id: 'in-' + key,
					label: key + (hasUnit(key) ? ` [${d.u}]` : ''),
					v: d.v,
					bad: String(!!wrong),
					line: red(wrong),
					onV: (e) => setData({ ...session.data, [key]: { v: clean(e, onlyNum), u: d.u } }),
					onIn: () => this.setState({ edit: key }),
					onOut: () => this.setState({ edit: null }),
					note: wrong
						? `${read.err} ${key} is not used.`
						: isPoint(key)
							? `at ${Tof(key)} K, the T of its row`
							: '',
					noteCol: wrong ? '#B3261E' : '#4A5168',
					rmLabel: 'Remove ' + key,
					remove: () => {
						const next = { ...session.data };
						delete next[key];
						this.setState({ edit: null });
						setData(next);
					}
				};
			}),
			all: ok && s.all ? this.allMethods(s.all) : null,
			info: ok && s.info ? this.molInfo(s.info) : null,
			addBtn: this.addBtn,
			focusAdd: this.focusAdd,
			addOpen: !!a,
			addOff: !ok,
			closeAdd: () => this.closeAdd(),
			submitAdd: () => this.submitAdd(),
			openAdd: () => this.setState({ add: { q: '', v: '', ...this.pickAdd('') } }),
			add: a && {
				...a,
				eKey: a.eKey || hits.why || '',
				lineKey: red(a.eKey),
				lineV: red(a.eV),
				lineT: red(a.eT),
				opts: hits.list.map((k) => ({ k, l: `${PROPERTIES[k].name} · ${k}` })),
				units: a.key ? unitsOf(a.key) : [],
				hasU: !!a.key && hasUnit(a.key),
				pt: !!a.key && isPoint(a.key),
				// a search that leaves one property chooses it; one that leaves the chosen one out drops it
				onQ: (e) => {
					const q = e.target.value,
						left = candidates(q, Object.keys(session.data)).list,
						key = left.length === 1 ? left[0] : left.includes(a.key) ? a.key : '';
					this.setAdd({ q, ...(key === a.key ? { eKey: '' } : this.pickAdd(key)) });
				},
				onPick: (e) => this.setAdd(this.pickAdd(e.target.value)),
				onV: (e) => this.setAdd({ v: clean(e, onlyNum), eV: '' }),
				onU: (e) => this.setAdd({ u: e.target.value, eV: '' }),
				onT: (e) => this.setAdd({ T: clean(e, onlyNum), eT: '' }),
				onKey: (e) => {
					if (e.key === 'Enter') {
						e.preventDefault();
						this.submitAdd();
					}
				}
			}
		};
	}
	render() {
		return page(this.values());
	}
}

const focus = (el) => el && el.focus();
const allUnit = (a, name) => (a.hasU ? html`
	<td>
		<select aria-label=${`Unit of ${name}`} value=${a.u} onChange=${a.onU} class="unit">
			${a.opts.map((o) => html`<option value=${o}>${o}</option>`)}
		</select>
	</td>
` : html`<td class="c-unitless"><span>–</span></td>`);
const allPopup = (a) => html`
	<div
		role="dialog" aria-modal="true" aria-labelledby="all-h" tabindex="-1" ref=${focus} onClick=${a.onOut}
		style="position: fixed; inset: 0; z-index: 55; display: flex; align-items: center; justify-content: center;
			padding: 32px; outline: none; background: rgba(20, 26, 46, 0.45)"
	>
		<div style="width: 100%; max-width: 820px; max-height: 100%; overflow: auto; background: #FFFFFF;
			border: 1px solid #D6DBE8; border-radius: 12px; padding: 20px 24px; display: flex; flex-direction: column;
			gap: 16px; box-sizing: border-box">
			<div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
				<div style="display: flex; flex-direction: column; gap: 2px">
					<h2 id="all-h" class="h-md">${a.name} · <span class="mono">${a.key}</span></h2>
					<span class="lbl">${a.sub}</span>
				</div>
				<div style="display: flex; gap: 10px; flex: none">
					<button type="button" onClick=${a.copy} class="btn btn-secondary btn-sm">
						${icon('copy')}
						${a.copyLabel}
					</button>
					<button type="button" onClick=${a.close} aria-label="Close" class="btn btn-secondary btn-icon">
						${icon('close', 18)}
					</button>
				</div>
			</div>
			<table class="t methods">
				<thead>
					<tr>
						<th scope="col" style="width: 44px; text-align: center">Select</th>
						<th scope="col" style="width: 20px; text-align: right">#</th>
						<th scope="col">Method</th>
						<th scope="col" style="text-align: right">vs DB Data</th>
						<th scope="col" style="text-align: right">Est Data</th>
						<th scope="col" style="width: 118px">Unit</th>
					</tr>
				</thead>
				<tbody>
					${a.rows.map((r) => html`
						<tr class=${r.used ? 'is-used' : ''}>
							<td class="c-pick">
								<input
									type="checkbox" aria-label=${`Show ${r.m} in the table`} checked=${r.used}
									onChange=${r.onPick}
								/>
							</td>
							<td class="c-num">${r.n}</td>
							<td class="c-src">
								<a href=${r.href} title=${`How ${a.key} is estimated`} class="mlink">${r.m}</a>
								${r.used && html`<span class="badge">in the table</span>`}
							</td>
							<td class="c-num">${r.vs}</td>
							<td class="c-est">${r.x}</td>
							${allUnit(a, r.m)}
						</tr>
					`)}
					${a.db && html`
						<tr class="is-ref">
							<td></td>
							<td></td>
							<td class="c-src">DB Data · ${a.src}</td>
							<td class="c-num">—</td>
							<td class="c-num">${a.db}</td>
							${allUnit(a, 'DB Data')}
						</tr>
					`}
				</tbody>
			</table>
			<div class="hint" style="display: flex; flex-direction: column; gap: 6px; line-height: 1.5">
				<span>${a.note}</span>
				<span>${a.vsNote}</span>
			</div>
		</div>
	</div>
`;

const infoPopup = (a) => html`
	<div
		role="dialog" aria-modal="true" aria-labelledby="info-h" tabindex="-1" ref=${focus} onClick=${a.onOut}
		style="position: fixed; inset: 0; z-index: 55; display: flex; align-items: center; justify-content: center;
			padding: 32px; outline: none; background: rgba(20, 26, 46, 0.45)"
	>
		<div style="width: 100%; max-width: 640px; max-height: 100%; overflow: auto; background: #FFFFFF;
			border: 1px solid #D6DBE8; border-radius: 12px; padding: 20px 24px; display: flex; flex-direction: column;
			gap: 16px; box-sizing: border-box">
			<div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
				<h2 id="info-h" class="h-md" style="min-width: 0; overflow-wrap: anywhere">${a.title} · ${a.label}</h2>
				<div style="display: flex; gap: 10px; flex: none">
					${a.copies.map((c) => html`
						<button type="button" onClick=${c.copy} class="btn btn-secondary btn-sm">
							${icon('copy')}
							${c.label}
						</button>
					`)}
					<button type="button" onClick=${a.close} aria-label="Close" class="btn btn-secondary btn-icon">
						${icon('close', 18)}
					</button>
				</div>
			</div>
			${a.types ? html`
				<p style="margin: 0; font-size: 15px; line-height: 1.6">${a.words}</p>
				<div class="hint" style="line-height: 1.5">
					From the structure, by the patterns of <span class="mono">thermo</span>. They describe the molecule and do not change the estimates. ${a.type
						? html`Only the surface tension depends on the type: here <span class="mono">${a.type}</span>.`
						: 'Only the surface tension treats acids and alcohols differently: this molecule counts as neither.'}
				</div>
			` : html`
				<div style="display: flex; flex-wrap: wrap; gap: 24px; align-items: flex-start">
					${a.lines.map(([method, found]) => html`
						<div style=${found ? 'flex: 1 0 auto; white-space: nowrap' : 'flex: 1 1 180px'}>
							<table class="t">
								<thead>
									<tr>
										<th scope="col" style="width: 1px; text-align: right">Count</th>
										<th scope="col">${method}</th>
									</tr>
								</thead>
								<tbody>
									${found ? found.map(([name, n]) => html`
										<tr>
											<td class="c-num">${n}</td>
											<td class="c-src" style="white-space: nowrap">${name}</td>
										</tr>
									`) : html`
										<tr>
											<td colspan="2" style="white-space: normal">
												No groups for this molecule: the method is not used.
											</td>
										</tr>
									`}
								</tbody>
							</table>
						</div>
					`)}
				</div>
				<div class="hint" style="line-height: 1.5">
					The groups that the two group-contribution methods add up. Of Abdulelah-Gani, only the first-order groups are listed.
				</div>
			`}
		</div>
	</div>
`;

const page = (v) => html`
	<main style="flex: 1 0 auto; max-width: var(--page-max); margin: 0 auto; padding: 28px 32px 40px; display: flex;
		flex-direction: column; gap: 24px; box-sizing: border-box; width: var(--page-max)">
		<section
			aria-label="Molecule" class="card"
			style="padding: 18px 22px; display: flex; flex-wrap: wrap; gap: 22px; align-items: center"
		>
			<figure style="margin: 0; display: flex; flex-direction: column; align-items: center; gap: 2px; flex: none">
				${v.notReady && html`
					<div style="width: 284px; height: 154px; box-sizing: border-box; display: flex; align-items: center;
						justify-content: center; padding: 16px; text-align: center; border: 1px dashed #B8C0D6;
						border-radius: 8px; background: #F5F6FA; font-size: 13px; color: #4A5168">
						${v.noDraw}
					</div>
				`}
				${v.ready && html`
					<button
						type="button" onClick=${v.openMol} aria-label=${`Enlarge the structure of ${v.title}`}
						title="Click to enlarge"
						style="position: relative; display: block; padding: 0; border: none; border-radius: 8px;
							background: #F5F6FA; cursor: zoom-in"
					>
						<img
							src=${v.svg} alt=${`Structure of ${v.title}, drawn by RDKit from the SMILES`}
							style="display: block; width: 284px; height: 154px; border-radius: 8px"
						/>
						<span
							aria-hidden="true"
							style="position: absolute; right: 6px; bottom: 6px; width: 26px; height: 26px;
								display: inline-flex; align-items: center; justify-content: center;
								border: 1px solid #D6DBE8; border-radius: 6px; background: #FFFFFF; color: #4A5168"
						>
							<svg
								aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none"
								stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
							>
								<path d="M15 3h6v6"></path>
								<path d="M9 21H3v-6"></path>
								<path d="M21 3l-7 7"></path>
								<path d="M3 21l7-7"></path>
							</svg>
						</span>
					</button>
				`}
				<figcaption style="font-size: 12px; color: #4A5168">${v.cap}</figcaption>
			</figure>
			<div style="display: flex; flex-direction: column; justify-content: space-between; gap: 12px; flex: none;
				width: 515px; align-self: flex-start; height: 154px; box-sizing: border-box">
				<div style="display: flex; flex-direction: column; gap: 6px; width: 515px">
					<label for="name" class="lbl">Name</label>
					<input
						id="name" value=${v.name} onInput=${v.setName} placeholder="Name your molecule, e.g. Ethanol"
						autocomplete="off"
						style="height: 44px; box-sizing: border-box; padding: 0 12px; border: 1px solid #B8C0D6;
							border-radius: 8px; font-family: 'IBM Plex Mono', monospace; font-size: 15px; width: 515px"
					/>
				</div>
				<div style="display: flex; flex-direction: column; gap: 6px; width: 515px">
					<label for="smiles" class="lbl">SMILES</label>
					${v.hasName && html`
						<input
							id="smiles" value=${v.smiles} onInput=${v.setSmiles}
							placeholder="Enter its SMILES, e.g. CCO" autocomplete="off" spellcheck="false"
							aria-invalid=${v.smBad} onFocus=${v.smIn} onBlur=${v.smOut} onKeyDown=${v.smKey}
							style="height: 44px; box-sizing: border-box; padding: 0 12px; border: 1px solid ${v.smLine};
								border-radius: 8px; font-family: 'IBM Plex Mono', monospace; font-size: 15px"
						/>
					`}
					${v.noName && html`
						<input
							id="smiles" disabled placeholder="Enter a name first"
							style="height: 44px; box-sizing: border-box; padding: 0 12px; border: 1px solid #D6DBE8;
								border-radius: 8px; font-family: 'IBM Plex Mono', monospace; font-size: 15px;
								background: #F5F6FA; cursor: not-allowed"
						/>
					`}
				</div>
			</div>
			<div style="flex: 1 1 500px; min-width: 0; display: grid; grid-template-columns: 125px minmax(0, 1fr) 145px;
				grid-template-rows: auto auto; align-content: space-between; column-gap: 22px; row-gap: 18px;
				align-items: start; align-self: flex-start; height: 154px; box-sizing: border-box; padding: 0 0 0 22px;
				border-left: 1px solid #D6DBE8">
				<dl style="display: contents; margin: 0">
					<div style="grid-column: 1; grid-row: 1; display: flex; flex-direction: column; gap: 6px">
						<dt class="lbl">Formula</dt>
						<dd class="ro is-right"><${Line} text=${v.mol.f} /></dd>
					</div>
					<div style="grid-column: 1; grid-row: 2; display: flex; flex-direction: column; gap: 6px">
						<dt class="lbl">MM [g/mol]</dt>
						<dd class="ro is-right"><${Line} text=${v.mol.mm} /></dd>
					</div>
					<div style="grid-column: 2; grid-row: 1; display: flex; gap: 10px">
						<div style="flex: 1 1 0; display: flex; flex-direction: column; gap: 6px">
							<dt class="lbl">Types</dt>
							<dd style="margin: 0; display: flex">
								<button
									type="button" class="btn btn-secondary mol-info" disabled=${v.noInfo}
									onClick=${v.openTypes}
								>
									Get Types
								</button>
							</dd>
						</div>
						<div style="flex: 1 1 0; display: flex; flex-direction: column; gap: 6px">
							<dt class="lbl">Groups</dt>
							<dd style="margin: 0; display: flex">
								<button
									type="button" class="btn btn-secondary mol-info" disabled=${v.noInfo}
									onClick=${v.openGroups}
								>
									Get Groups
								</button>
							</dd>
						</div>
					</div>
					<div style="grid-column: 2 / span 2; grid-row: 2; min-width: 0; display: flex; flex-direction: column;
						gap: 6px">
						<dt class="lbl">InChI</dt>
						<dd class="ro" style="font-size: 12px"><${Line} text=${v.mol.inchi} /></dd>
					</div>
				</dl>
				<div style="grid-column: 3; grid-row: 1; display: flex; flex-direction: column; gap: 6px; width: 145px">
					<label for="units" class="lbl">Units</label>
					<select
						id="units" value=${v.preset} onChange=${v.setPreset}
						style="min-height: 44px; padding: 0 10px; border: 1px solid #B8C0D6; border-radius: 8px;
							font: inherit; font-size: 14px; background: #FFFFFF"
					>
						<option value="eng">Engineering</option>
						<option value="si">SI (Python)</option>
					</select>
				</div>
			</div>
		</section>
		<div style="display: flex; flex-wrap: wrap; gap: 24px; align-items: flex-start">
			<div style="flex: 0 0 329px; min-width: 0; display: flex; flex-direction: column; gap: 20px">
				<section class="card" style="display: flex; flex-direction: column; gap: 14px">
					<h2 class="h-md">Your input data</h2>
					<p class="note">
						Enter any property you have measured: it goes in the <strong style="color: #0F5130">Data</strong> column. Then, look the molecule up to get data from the <span class="mono">chemicals</span> databanks.
					</p>
					${v.inputs.map((d) => html`
						<div style="display: flex; flex-direction: column; gap: 4px">
							<div style="display: flex; gap: 8px; align-items: center">
								<label
									for=${d.id}
									style="flex: 1; min-width: 0; overflow-wrap: anywhere;
										font-family: 'IBM Plex Mono', monospace; font-size: 14px"
								>
									${d.label}
								</label>
								<input
									id=${d.id} inputmode="decimal" autocomplete="off" value=${d.v} onInput=${d.onV}
									onFocus=${d.onIn} onBlur=${d.onOut} aria-invalid=${d.bad}
									style="width: 110px; min-height: 44px; padding: 0 10px; border: 1px solid ${d.line};
										border-radius: 8px; box-sizing: border-box;
										font-family: 'IBM Plex Mono', monospace; font-size: 14px; text-align: right;
										background: #EFFBF3"
								/>
								<button
									type="button" onClick=${d.remove} aria-label=${d.rmLabel} title="Remove"
									style="flex: none; width: 28px; height: 44px; display: inline-flex;
										align-items: center; justify-content: center; padding: 0; border: none;
										border-radius: 6px; background: none; color: #4A5168; cursor: pointer"
								>
									${icon('close')}
								</button>
							</div>
							${d.note && html`<span class="hint" style="color: ${d.noteCol}">${d.note}</span>`}
						</div>
					`)}
					<button
						type="button" class="btn btn-quiet btn-sm" disabled=${v.addOff} onClick=${v.openAdd}
						ref=${v.addBtn}
					>
						${icon('plus')}
						<span>Add input value</span>
					</button>
					<button type="button" class="btn btn-soft" disabled=${v.off} onClick=${v.loadDb}>
						Load database data
					</button>
				</section>
				<section class="card" style="display: flex; flex-direction: column; gap: 14px">
					<h2 class="h-md">Calculation</h2>
					<p class="note">
						Estimate every property from the structure and the data in the table, each with its own method.
					</p>
					<button type="button" class="btn btn-primary" disabled=${v.off} onClick=${v.estimate}>
						Estimate properties
					</button>
				</section>
				<section class="card" style="display: flex; flex-direction: column; gap: 14px">
					<h2 class="h-md">Export data</h2>
					<p class="note">
						Save the data table, with every source and method, in SI units, as a CSV for a spreadsheet or your simulator, or the table with the name, SMILES, formula, molar mass, identifiers, types and groups of the molecule, as JSON for Python.
					</p>
					<div style="display: flex; gap: 10px; flex-wrap: wrap">
						<button
							type="button" class="btn btn-secondary btn-sm"
							style="flex: 1 1 140px; padding: 0 8px; white-space: nowrap" disabled=${v.off}
							onClick=${v.csv}
						>
							${icon('download')}
							<span>Export data table as CSV</span>
						</button>
						<button
							type="button" class="btn btn-secondary btn-sm"
							style="flex: 1 1 140px; padding: 0 8px; white-space: nowrap" disabled=${v.off}
							onClick=${v.json}
						>
							${icon('json')}
							<span>Export molecule data as JSON</span>
						</button>
					</div>
				</section>
				<section class="card" style="display: flex; flex-direction: column; gap: 10px">
					<${Code} lines=${v.lines}><h2 class="h-md">Python code</h2><//>
				</section>
			</div>
			<section
				aria-labelledby="dt-h"
				style="flex: 999 1 640px; min-width: 0; display: flex; flex-direction: column; gap: 16px"
			>
				<div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: stretch; justify-content: space-between">
					<div style="display: flex; flex-direction: column; gap: 8px; flex: 1 1 420px; min-width: 0">
						<h1 id="dt-h" style="margin: 0; font-size: 22px; font-weight: 600">Data table · ${v.title}</h1>
						<div style="display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: 13px; color: #4A5168">
							<span style="display: inline-flex; align-items: center; gap: 6px">
								<span style="width: 14px; height: 14px; border-radius: 4px; background: #EFFBF3;
									border: 1.5px solid #0F5130"></span>
								your data
							</span>
							<span style="display: inline-flex; align-items: center; gap: 6px">
								<span style="font-family: 'IBM Plex Mono', monospace; color: #141A2E">0.00</span>databank
							</span>
							<span style="display: inline-flex; align-items: center; gap: 6px">
								<span style="font-family: 'IBM Plex Mono', monospace; font-weight: 600; color: #141A2E">0.00</span>estimate
							</span>
							<span>
								<span class="mono">get_best()</span> takes input data first, then databank, then estimate.
							</span>
						</div>
					</div>
					<div style="display: flex; flex-wrap: wrap; gap: 12px">
						<label class="cond">
							<span class="lbl">Evaluation</span>
							<span>
								T = <input
									id="t-all" class="t-in" inputmode="decimal" autocomplete="off"
									aria-label="Temperature of the table, K"
									title="Sets the T of the rows without your data" placeholder=${v.tAllHint}
									disabled=${v.tAllOff} aria-invalid=${v.tAllBad} aria-describedby="t-err"
									value=${v.tAll} onInput=${v.onTAll} onBlur=${v.setAllT} onKeyDown=${v.keyTAll}
								/> K
							</span>
						</label>
						<div class="cond"><span class="lbl">Constant</span><span>P = 1 atm</span></div>
					</div>
				</div>
				${v.badT.length > 0 && html`
					<p id="t-err" role="alert" class="note" style="color: #B3261E">${v.badT.join(' ')}</p>
				`}
				${v.waiting && html`<${Status}>${v.waitMsg}</${Status}>`}
				${v.msgs.map(messageBox)}
				${v.picks.length > 0 && html`
					<${Status}>
						<span>
							Chosen on this page only: ${v.picks.map((p, i) => html`
								${i > 0 && ', '}
								<span class="mono">${p.key}</span> by <span class="mono">${p.method}</span> (molprops default: <span class="mono">${p.first}</span>)
							`)}
							. Fitting follows; the other rows, the exported files and the Python code keep the default.
						</span>
					<//>
				`}
				${v.secs.map((s) => html`
					<details open style="display: block">
						<summary class="sec">
							<svg
								class="chev" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none"
								stroke="#4A5168" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"
							>
								<path d="m6 9 6 6 6-6"></path>
							</svg>
							<h3 style="margin: 0; font-size: 15px; font-weight: 600">${s.title}</h3>
						</summary>
						<div style="overflow-x: auto">
							<table class="t data">
								<thead>
									<tr>
										<th scope="col">Property</th>
										<th scope="col">Key</th>
										<th scope="col" style="text-align: right">T [K]</th>
										<th scope="col" style="text-align: right">Data</th>
										<th scope="col" style="text-align: right">DB Data</th>
										<th scope="col">DB Source</th>
										<th scope="col" style="text-align: right">Est Data</th>
										<th scope="col">Est Method</th>
										<th scope="col">Unit</th>
									</tr>
								</thead>
								<tbody>
									${s.rows.map((r) => html`
										<tr>
											<th scope="row" class=${r.propCls}>${r.name}</th>
											<td class="c-key">${r.key}</td>
											<td class="c-t">
												${r.pt && html`
													<input
														name=${`T-${r.key}`} class="t-in" inputmode="decimal"
														autocomplete="off" aria-label=${r.tLabel} placeholder=${T_REF}
														aria-invalid=${r.tBad} aria-describedby="t-err" value=${r.t}
														onInput=${r.onT} onBlur=${r.setT} onKeyDown=${r.keyT}
													/>
												`}
												${r.noPt && html`<span class=${r.tNa}>${r.t}</span>`}
											</td>
											<td class=${r.dCls}><span class=${r.dNa}>${r.d}</span></td>
											<td class="c-num"><span class=${r.dbNa}>${r.db}</span></td>
											<td class="c-src"><span class=${r.srcNa}>${r.src}</span></td>
											<td class=${r.estCls}><span class=${r.estNa}>${r.est}</span></td>
											<td class="c-src c-method">
												<span>
													${r.m && html`
														<a href=${r.mHref} title=${r.mTitle} class="mlink">${r.m}</a>
													`}
													${r.noM && html`<span class="na">—</span>`}
													${r.more && html`
														<button
															type="button" class="btn-soft more" title=${r.moreTitle}
															aria-label=${r.moreTitle} onClick=${r.onMore}
														>
															${r.more}
														</button>
													`}
												</span>
											</td>
											<td class=${r.uCls}>
												${r.hasU && html`
													<select
														name=${`unit-${r.key}`} aria-label=${r.uLabel} value=${r.u}
														onChange=${r.onU} class="unit"
													>
														${r.opts.map((o) => html`<option value=${o}>${o}</option>`)}
													</select>
												`}
												${r.noU && html`<span>–</span>`}
											</td>
										</tr>
									`)}
								</tbody>
							</table>
						</div>
					</details>
				`)}
			</section>
		</div>
	</main>
	${v.zoom && html`
		<div
			role="dialog" aria-modal="true" aria-labelledby="mol-zoom-h"
			style="position: fixed; inset: 0; z-index: 50; display: flex; align-items: center; justify-content: center;
				padding: 32px; background: rgba(20, 26, 46, 0.45)"
		>
			<div style="width: 100%; max-width: 960px; background: #FFFFFF; border: 1px solid #D6DBE8; border-radius: 12px;
				padding: 20px 24px; display: flex; flex-direction: column; gap: 16px; box-sizing: border-box">
				<div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
					<div style="display: flex; flex-direction: column; gap: 2px">
						<h2 id="mol-zoom-h" class="h-md">${v.title}</h2>
						<span class="lbl">${v.smiles} · ${v.mol.f} · ${v.mol.mm} g/mol</span>
					</div>
					<button type="button" onClick=${v.closeMol} aria-label="Close" class="btn btn-secondary btn-icon">
						${icon('close', 18)}
					</button>
				</div>
				<img
					src=${v.svg} alt=${`Structure of ${v.title}, drawn by RDKit, enlarged`}
					style="display: block; width: 100%; aspect-ratio: 568 / 308; background: #F5F6FA;
						border-radius: 8px"
				/>
				<div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px">
					<span class="lbl">drawn by RDKit, 568 × 308 px</span>
					<button type="button" onClick=${v.savePng} class="btn btn-secondary btn-sm">
						${icon('download')}Download PNG
					</button>
				</div>
			</div>
		</div>
	`}
	${v.all && allPopup(v.all)}
	${v.info && infoPopup(v.info)}
	${v.addOpen && html`
		<div
			role="dialog" aria-modal="true" aria-labelledby="add-h"
			style="position: fixed; inset: 0; z-index: 55; display: flex; align-items: center; justify-content: center;
				padding: 32px; background: rgba(20, 26, 46, 0.45)"
		>
			<div style="width: 100%; max-width: 520px; max-height: 100%; overflow-y: auto; background: #FFFFFF;
				border: 1px solid #D6DBE8; border-radius: 12px; padding: 20px 24px; display: flex;
				flex-direction: column; gap: 16px; box-sizing: border-box">
				<div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
					<h2 id="add-h" class="h-md">Add input value</h2>
					<button type="button" onClick=${v.closeAdd} aria-label="Close" class="btn btn-secondary btn-icon">
						${icon('close', 18)}
					</button>
				</div>
				<div style="display: flex; flex-direction: column; gap: 6px">
					<label for="add-q" class="lbl">Property</label>
					<input
						id="add-q" ref=${v.focusAdd} value=${v.add.q} onInput=${v.add.onQ} onKeyDown=${v.add.onKey}
						placeholder="Search by name or key, e.g. P_sat" autocomplete="off" spellcheck="false"
						aria-describedby="add-eKey"
						style="min-height: 44px; padding: 0 10px; border: 1px solid #B8C0D6; border-radius: 8px;
							box-sizing: border-box; font: inherit; font-size: 14px"
					/>
					<select
						name="add-key" size="6" aria-label="Properties without an input value" value=${v.add.key}
						onChange=${v.add.onPick} onKeyDown=${v.add.onKey}
						style="height: 148px; padding: 4px; border: 1px solid ${v.add.lineKey}; border-radius: 8px;
							font: inherit; font-size: 14px; background: #FFFFFF"
					>
						<option value="" hidden></option>
						${v.add.opts.map((o) => html`<option value=${o.k} style="padding: 4px 6px">${o.l}</option>`)}
					</select>
					${v.add.eKey && html`
						<span id="add-eKey" role="alert" class="hint" style="color: #B3261E">${v.add.eKey}</span>
					`}
				</div>
				<div style="display: flex; gap: 12px; align-items: flex-start">
					<div style="flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 6px">
						<label for="add-v" class="lbl">Value</label>
						<input
							id="add-v" inputmode="decimal" autocomplete="off" value=${v.add.v} onInput=${v.add.onV}
							onKeyDown=${v.add.onKey} aria-describedby="add-eV"
							style="width: 100%; min-height: 44px; padding: 0 10px; border: 1px solid ${v.add.lineV};
								border-radius: 8px; box-sizing: border-box; font-family: 'IBM Plex Mono', monospace;
								font-size: 14px; text-align: right"
						/>
						${v.add.eV && html`
							<span id="add-eV" role="alert" class="hint" style="color: #B3261E">${v.add.eV}</span>
						`}
					</div>
					${v.add.hasU && html`
						<div style="flex: none; width: 118px; display: flex; flex-direction: column; gap: 6px">
							<label for="add-u" class="lbl">Unit</label>
							<select
								id="add-u" value=${v.add.u} onChange=${v.add.onU}
								style="min-height: 44px; padding: 0 10px; border: 1px solid #B8C0D6; border-radius: 8px;
									box-sizing: border-box; font: inherit; font-size: 14px; background: #FFFFFF"
							>
								${v.add.units.map((o) => html`<option value=${o}>${o}</option>`)}
							</select>
						</div>
					`}
					${v.add.pt && html`
						<div style="flex: none; width: 118px; display: flex; flex-direction: column; gap: 6px">
							<label for="add-t" class="lbl">at T [K]</label>
							<input
								id="add-t" inputmode="decimal" autocomplete="off" value=${v.add.T} onInput=${v.add.onT}
								onKeyDown=${v.add.onKey} aria-describedby="add-eT"
								style="width: 100%; min-height: 44px; padding: 0 10px; border: 1px solid ${v.add.lineT};
									border-radius: 8px; box-sizing: border-box; font-family: 'IBM Plex Mono', monospace;
									font-size: 14px; text-align: right"
							/>
							${v.add.eT && html`
								<span id="add-eT" role="alert" class="hint" style="color: #B3261E">${v.add.eT}</span>
							`}
						</div>
					`}
				</div>
				<div style="display: flex; justify-content: flex-end; gap: 10px">
					<button type="button" onClick=${v.closeAdd} class="btn btn-secondary btn-sm">Cancel</button>
					<button type="button" onClick=${v.submitAdd} class="btn btn-primary btn-sm">Add value</button>
				</div>
			</div>
		</div>
	`}
	${messagePopup(v)}
`;
