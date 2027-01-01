// Fitting: a databank correlation fitted to the estimated curve.
import { html, View, Code, Status, bootText, dict, fileName, icon, messageBox, messagePopup, save } from '../ui.js';
import { call, described, picks, pythonLines, session, start } from '../session.js';
import { PROPERTIES, candidates } from '../properties.js';
import { describe, equationName, equationNote } from '../equations.js';
import { inline, math } from '../markdown.js';
import { clean, factor, onlyNum, readT } from '../units.js';

// ---- numbers and axes
function tf(v, sc) {
	if (sc === 'lin') return v;
	if (v <= 0) return NaN;
	return sc === 'ln' ? Math.log(v) : Math.log10(v);
}
function itf(t, sc) {
	return sc === 'lin' ? t : sc === 'ln' ? Math.exp(t) : Math.pow(10, t);
}
function niceTicks(lo, hi, n) {
	const span = hi - lo;
	if (!(span > 0)) return [];
	const raw = span / n,
		mag = Math.pow(10, Math.floor(Math.log10(raw))),
		r = raw / mag;
	const step = (r < 1.5 ? 1 : r < 3 ? 2 : r < 7 ? 5 : 10) * mag,
		out = [];
	for (let t = Math.ceil(lo / step - 1e-9) * step; t <= hi + step * 1e-9 && out.length < 8; t += step)
		out.push(Math.abs(t) < step * 1e-9 ? 0 : t);
	return out;
}
function lbl(v) {
	if (v === 0) return '0';
	const a = Math.abs(v);
	let s;
	if (a >= 1e5 || a < 1e-3) {
		const parts = v.toExponential(1).split('e');
		s = parts[0] + 'e' + Number(parts[1]);
	} else {
		s = String(Number(v.toPrecision(4)));
		if (a >= 1000 && s.indexOf('.') < 0) s = s.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
	}
	return s.replace('-', '−');
}
const num = (s) => {
	const v = parseFloat(String(s).replace(/−/g, '-'));
	return isFinite(v) ? v : NaN;
};
const short = (v) => String(Number(v.toPrecision(4)));
const cl = (z) => Math.max(-10000, Math.min(10000, z)).toFixed(1);
const none = (v) => v === null || v === undefined;
// numbers written with an exponent keep 4 decimals, or 2 in an interval
const isSci = (x) => !none(x) && x !== 0 && (Math.abs(x) >= 1e6 || Math.abs(x) < 1e-3);
const sci = (x, n = 4) => x.toExponential(n).replace('e+', 'e').replace(/-/g, '−');
// the two ends of an interval, plain or with an exponent like the coefficient v, with decimals set by those v shows:
// up to 2 decimals are kept, 3 gives 2, 4 gives 3, more gives 4
function ends(ci, v) {
	const d = (String(Number(v.toPrecision(7))).split('.')[1] || '').length,
		n = d <= 2 ? d : Math.min(d - 1, 4);
	return ci.map((x) => (isSci(v) ? sci(x, 2) : x.toFixed(n).replace(/-/g, '−')));
}
// numbers of the tables: 7 digits for a coefficient, 5 for its error
function sig(v, n) {
	return none(v)
		? '—'
		: isSci(v)
			? String(Number(v.toPrecision(n)).toExponential())
					.replace('e+', 'e')
					.replace(/-/g, '−')
			: String(Number(v.toPrecision(n))).replace(/-/g, '−');
}
function pct(v, n) {
	if (none(v)) return '—';
	const x = v * 100,
		m = Math.pow(10, -n);
	return x === 0 ? '0 %' : x < m / 2 ? `< ${m.toFixed(n)} %` : `${x.toFixed(n)} %`;
}
const fixed2 = (v) => (none(v) ? '—' : v.toFixed(2).replace('-', '−'));
const red = (bad) => (bad ? '#B3261E' : '#B8C0D6');
const pyFloat = (T) => (Number.isInteger(T) ? T + '.0' : String(T));

// a round window around the curves
const LOG = ['P_sat', 'mu_l'];
function window_(r, k) {
	const sc = LOG.includes(r.key) ? 'log10' : 'lin';
	const x0 = Math.floor((r.T_min - 5) / 10) * 10,
		x1 = Math.ceil((r.T_max + 5) / 10) * 10;
	const ys = [...r.estimated, ...r.fitted, ...r.databank].filter((y) => !none(y) && (sc === 'lin' || y > 0));
	let a = tf(Math.min(...ys) / k, sc),
		b = tf(Math.max(...ys) / k, sc);
	if (!(b > a)) {
		a -= Math.abs(a) * 0.05 || 1;
		b += Math.abs(b) * 0.05 || 1;
	}
	const pad = (b - a) * 0.08;
	if (sc === 'log10')
		return {
			sc,
			view: { x0, x1, y0: Number(itf(a - pad, sc).toPrecision(1)), y1: Number(itf(b + pad, sc).toPrecision(1)) }
		};
	const step = Math.pow(10, Math.floor(Math.log10(b - a)) - 1) * 5;
	a = Math.floor((a - pad) / step) * step;
	b = Math.ceil((b + pad) / step) * step;
	return {
		sc,
		view: {
			x0,
			x1,
			y0: Number((ys.every((y) => y >= 0) ? Math.max(0, a) : a).toPrecision(6)),
			y1: Number(b.toPrecision(6))
		}
	};
}
// the curves in the scale of the axis: a plot that is moved keeps a part of them in sight
function extent(r, k, sc) {
	const ys = [...r.estimated, ...r.fitted, ...r.databank]
		.filter((y) => !none(y) && (sc === 'lin' || y > 0))
		.map((y) => tf(y / k, sc));
	const a = Math.min(...ys),
		b = Math.max(...ys),
		pad = b > a ? 0 : Math.abs(a) * 0.05 || 1;
	return { x: [r.T_min, r.T_max], y: [a - pad, b + pad] };
}
// the start of an axis after a shift, with a tenth of the curves or of the window left in sight
function shift([lo, hi], d, [a, b]) {
	const span = hi - lo,
		edge = Math.min(span, b - a) / 10;
	return Math.max(Math.min(lo, a + edge - span), Math.min(Math.max(lo, b - edge), lo + d));
}
// an axis f times as long around the point at the fraction p; null beyond the limits, where the labels would repeat or the curves vanish
function scale([lo, hi], f, p, min, max) {
	const at = lo + (hi - lo) * p,
		a = at - (at - lo) * f,
		b = at + (hi - at) * f,
		span = b - a;
	return !isFinite(span)
		|| (f < 1 && span < Math.max(min, 5e-3 * Math.max(Math.abs(a), Math.abs(b))))
		|| (f > 1 && span > max)
		? null
		: [a, b];
}
// the curves of the plot, in the units on screen; plain letters in the header, which a spreadsheet may misread
function csvOf(r, unit, k, pin) {
	const cell = (x) => {
		const s = none(x) ? '' : String(x);
		return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
	};
	const y = (x) => (none(x) ? null : Number((x / k).toPrecision(10))),
		hasDb = r.databank.some((x) => !none(x));
	const rows = r.T.map((T, i) => [
		T,
		y(r.estimated[i]),
		y(r.fitted[i]),
		...(hasDb ? [y(r.databank[i])] : []),
		...(pin ? [null] : [])
	]);
	if (pin) {
		// the point of the data table, in its own row unless the curves have its T
		const same = rows.find((row) => row[0] === pin[0]);
		if (same) same[same.length - 1] = y(pin[1]);
		else {
			rows.push([pin[0], ...rows[0].slice(2).map(() => null), y(pin[1])]);
			rows.sort((a, b) => a[0] - b[0]);
		}
	}
	const names = [
		'Estimate',
		`${r.source} fit`,
		...(hasDb ? [`Databank ${r.source}`] : []),
		...(pin ? ['Table Est Data'] : [])
	];
	return [['T [K]', ...names.map((n) => `${n} [${unit.replace(/³/g, '3').replace(/µ/g, 'u')}]`)], ...rows]
		.map((row) => row.map(cell).join(',') + '\n')
		.join('');
}
// the statistics, with the names and the SI values of FitResults
const STATS = [
	'R2',
	'adj_R2',
	'RMSE',
	'MAE',
	'AAD',
	'max_dev',
	'AIC',
	'BIC',
	'n_points',
	'n_parameters',
	'dof',
	'converged'
];
// the fit as a file: coefficients and statistics in full precision and SI units, null if missing
function jsonOf(r) {
	const { label, smiles, formula, molweight, inchi, inchikey, cas, families, type, groups } = session.result,
		all = { ...r.parameters, ...r.fixed };
	return (
		JSON.stringify(
			{
				program: session.meta.program,
				molecule: {
					name: session.name.trim() || null,
					label,
					smiles,
					formula,
					molweight,
					inchi,
					inchikey,
					cas,
					functional_groups: families,
					chemical_type: type,
					groups
				},
				fit: {
					property: r.key,
					unit: session.meta.properties[r.key].unit,
					source: r.source,
					equation: r.equation,
					T_min: r.T_min,
					T_max: r.T_max,
					estimated_with: r.methods,
					notes: r.notes
				},
				coefficients: Object.fromEntries(
					Object.entries(all).map(([n, value]) => [
						n,
						{
							value,
							std_error: n in r.fixed ? null : r.errors[n],
							interval_95: n in r.fixed ? null : r.intervals[n],
							status: n in r.fixed ? 'fixed' : r.unused.includes(n) ? 'unused' : 'fitted'
						}
					])
				),
				statistics: Object.fromEntries(STATS.map((n) => [n, r[n]]))
			},
			null,
			'\t'
		) + '\n'
	);
}
const textOf = (v) => ({ x0: short(v.x0), x1: short(v.x1), y0: short(v.y0), y1: short(v.y1) });

// what was chosen, kept while another view is open
// typed: the limits of the range as entered, '' for the default; range: both as numbers, null if both are default
// shown: the molecule of the range; another one starts from its default range
const chosen = { key: '', src: '', typed: ['', ''], range: null, shown: 0 };

export class Fitting extends View {
	constructor(props) {
		super(props);
		// q: the search of a property, null when it is closed
		this.state = {
			q: null,
			r: null,
			error: null,
			busy: false,
			quality: {},
			tmin: '',
			tmax: '',
			bad: ['', ''],
			auto: null,
			tv: '',
			value: null,
			sc: 'lin',
			view: null,
			txt: {},
			msg: null,
			copied: false,
			done: '',
			eq: false
		};
		this.serial = -1;
		this.turn = 0;
		if (chosen.shown !== session.shown)
			Object.assign(chosen, { typed: ['', ''], range: null, shown: session.shown });
	}
	mounted() {
		start();
		this.changed();
	}
	// an answer still on its way is for a view that is gone
	componentWillUnmount() {
		super.componentWillUnmount();
		this.turn++;
		clearTimeout(this.timer);
	}
	changed() {
		if (session.meta && !session.busy && this.serial !== session.serial) {
			this.serial = session.serial;
			this.fit(false);
		}
	}
	// the method chosen on the Molecule page for this property, if any
	picked() {
		return picks().find(({ key }) => key === chosen.key) || { method: '' };
	}
	sources() {
		return session.meta && chosen.key ? session.meta.properties[chosen.key].sources : [];
	}

	// the sources by increasing max_dev, the failed ones last; the last order is kept while they are fitted again
	ranked() {
		const { quality, busy, r } = this.state,
			id = `${this.serial} ${chosen.key}`,
			list = this.sources().map((x) => ({ ...x, q: quality[x.name] }));
		const dev = (x) => (x.q.error ? Infinity : x.q.max_dev);
		if (!busy && r && r.key === chosen.key && list.every((x) => x.q)) {
			list.sort((x, y) => (dev(x) < dev(y) ? -1 : dev(x) > dev(y) ? 1 : 0));
			this.order = { id, names: list.map((x) => x.name) };
		} else if (this.order && this.order.id === id)
			list.sort((x, y) => this.order.names.indexOf(x.name) - this.order.names.indexOf(y.name));
		return list;
	}
	// fit the chosen source, then the others for the comparison; an answer to an older choice is dropped
	async fit(redraw) {
		const list = this.sources(),
			turn = ++this.turn;
		if (list.length && !list.some((s) => s.name === chosen.src)) chosen.src = list[0].name;
		if (!described() || !chosen.key) {
			this.setState({ r: null, error: null, busy: false, auto: null });
			return;
		}
		// Python may still hold another molecule: changed() fits once it has this one
		if (session.busy) return;
		const { key, src, typed } = chosen,
			{ method } = this.picked(),
			before = this.state.r,
			limits = (x) => (x.error ? null : [x.T_min.toFixed(2), x.T_max.toFixed(2)]);
		this.setState({ busy: true, error: null, done: '' });
		// an empty limit follows the default one of this source
		let auto = null;
		chosen.range = null;
		if (typed[0] || typed[1]) {
			auto = limits(await call('compare', key, src, 'null', method));
			if (turn !== this.turn) return;
			const both = typed.map((x, i) => num(x || (auto ? auto[i] : '')));
			if (both.some(isNaN)) {
				this.setState({
					r: null,
					error: ['InputError', 'Enter both temperatures of the range.'],
					busy: false,
					quality: {},
					auto
				});
				return;
			}
			chosen.range = both;
		}
		const range = JSON.stringify(chosen.range),
			r = await call('fit', key, src, range, method);
		if (turn !== this.turn) return;
		if (!chosen.range) auto = limits(r);
		if (r.error) {
			this.setState({ r: null, error: r.error, busy: false, quality: {}, auto });
			return;
		}

		const next = {
			r,
			bad: ['', ''],
			busy: false,
			quality: { [src]: r },
			auto,
			tmin: typed[0] && r.T_min.toFixed(2),
			tmax: typed[1] && r.T_max.toFixed(2)
		};
		if (redraw || !before || before.key !== key || !this.state.view) {
			const w = window_(r, this.unit()[1]);
			Object.assign(next, w, { txt: textOf(w.view) });
		}
		// a T inside the range to start from
		if (!(num(this.state.tv) >= r.T_min && num(this.state.tv) <= r.T_max))
			next.tv = String(Math.round((r.T_min + r.T_max) / 2));
		this.setState(next, () => this.valueAt(this.state.tv, 0));
		for (const { name } of list) {
			if (name === src) continue;
			const q = await call('compare', key, name, range, method);
			if (turn !== this.turn) return;
			this.setState({ quality: { ...this.state.quality, [name]: q } });
		}
	}
	// another choice starts from its default range, the first one from the limits already typed
	choose(change) {
		const typed = chosen.key ? ['', ''] : this.typed();
		Object.assign(chosen, change, { typed, range: null });
		this.setState({ tmin: typed[0], tmax: typed[1], bad: ['', ''], auto: null });
		this.fit(!!change.key);
	}
	typed() {
		return [this.state.tmin, this.state.tmax].map((x) => (readT(x).err ? '' : x));
	}
	// why a limit is not a temperature; an empty one is the default
	checkRange() {
		const bad = [this.state.tmin, this.state.tmax].map((x) => (x.trim() ? readT(x).err || '' : ''));
		this.setState({ bad });
		return !bad[0] && !bad[1];
	}
	pick(key) {
		this.setState({ q: null });
		if (key && key !== chosen.key) this.choose({ key, src: '' });
	}
	// the search of a property, among those with a correlation to fit
	search() {
		const { q } = this.state,
			name = (key) => `${PROPERTIES[key].name} · ${key}`,
			open = q !== null && !!session.meta;
		const found = open ? candidates(q, []) : { list: [] },
			hits = found.list.filter((key) => session.meta.properties[key].sources.length);
		return {
			open,
			text: q !== null ? q : chosen.key ? name(chosen.key) : '',
			hits: hits.map((key) => ({ v: key, l: name(key) })),
			why: open && !hits.length ? found.why || 'The databank has no correlation for this property.' : '',
			onFocus: () => this.setState({ q: '' }),
			onInput: (e) => this.setState({ q: e.target.value }),
			onPick: (e) => this.pick(e.target.value),
			onOut: (e) => {
				if (!e.currentTarget.contains(e.relatedTarget)) this.setState({ q: null });
			},
			// Enter takes the first match
			onKey: (e) => {
				if (e.key === 'Enter' && q && q.trim() && hits.length) {
					this.pick(hits[0]);
					e.target.blur();
				}
				if (e.key === 'Escape') e.target.blur();
			}
		};
	}
	refit() {
		if (!this.checkRange()) return;
		const typed = this.typed();
		chosen.typed = typed;
		this.setState({ tmin: typed[0], tmax: typed[1] });
		this.fit(true);
	}
	valueAt(text, delay = 150) {
		clearTimeout(this.timer);
		this.setState({ tv: text });
		this.timer = setTimeout(async () => {
			const T = num(text),
				turn = this.turn;
			if (readT(text).err || !this.state.r || session.busy) {
				this.setState({ value: null });
				return;
			}
			const answer = await call(
				'fit_value',
				chosen.key,
				chosen.src,
				JSON.stringify(chosen.range),
				T,
				this.picked().method
			);
			if (turn === this.turn && num(this.state.tv) === T)
				this.setState({ value: answer.error ? null : { T, y: answer.value } });
		}, delay);
	}
	// the unit on screen and its factor to SI
	unit() {
		if (!chosen.key) return ['', 1];
		const name = PROPERTIES[chosen.key].eng;
		return [name, factor(chosen.key, name)];
	}

	// ---- the plot
	yHi() {
		const v = this.state.view;
		return this.state.sc !== 'lin' && v.y1 <= 0 ? 1 : v.y1;
	}
	yLo(y1) {
		const v = this.state.view;
		return this.state.sc !== 'lin' && v.y0 <= 0 ? y1 / 1e4 : v.y0;
	}
	setView(view) {
		this.setState({ view, txt: textOf(view) });
	}
	// the two axes on screen, y in its scale
	axes() {
		const { sc, view: v } = this.state,
			y1 = this.yHi();
		return { x: [v.x0, v.x1], y: [tf(this.yLo(y1), sc), tf(y1, sc)] };
	}
	setAxes([x0, x1], [a, b]) {
		const sc = this.state.sc,
			view = { x0, x1, y0: itf(a, sc), y1: itf(b, sc) };
		if (Object.values(view).every(isFinite) && view.x0 < view.x1 && view.y0 < view.y1) this.setView(view);
	}
	// around a point of the plot, as fractions from its lower left corner; no T below 0 K
	zoom(f, atX = 0.5, atY = 0.5) {
		const { x, y } = this.axes(),
			sc = this.state.sc,
			all = extent(this.state.r, this.unit()[1], sc);
		const nx = scale(x, f, atX, 0, 5000),
			ny = scale(y, f, atY, sc === 'lin' ? 0 : 0.01, sc === 'lin' ? 100 * (all.y[1] - all.y[0]) : 50);
		if (nx) nx[0] = Math.max(0, nx[0]);
		this.setAxes(nx || x, ny || y);
	}
	onWheel(e) {
		e.preventDefault();
		if (!e.deltaY) return;
		const box = e.currentTarget.getBoundingClientRect(),
			step = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
		this.zoom(
			Math.max(0.5, Math.min(2, Math.exp(step * 0.0015))),
			(e.clientX - box.left) / box.width,
			1 - (e.clientY - box.top) / box.height
		);
	}
	onDown(e) {
		if (e.button !== 0 || !e.isPrimary) return;
		e.currentTarget.setPointerCapture(e.pointerId);
		this.drag = { cx: e.clientX, cy: e.clientY, ...this.axes() };
	}
	onMove(e) {
		const d = this.drag;
		if (!d) return;
		const box = e.currentTarget.getBoundingClientRect(),
			all = extent(this.state.r, this.unit()[1], this.state.sc),
			sx = d.x[1] - d.x[0],
			sy = d.y[1] - d.y[0];
		const x0 = Math.max(0, shift(d.x, (-(e.clientX - d.cx) / box.width) * sx, all.x)),
			y0 = shift(d.y, ((e.clientY - d.cy) / box.height) * sy, all.y);
		this.setAxes([x0, x0 + sx], [y0, y0 + sy]);
	}
	// named as the files of the Molecule page: <molecule>_<property>_<what>_<date and time>
	saveAs(what, type, text) {
		const now = new Date(),
			two = (x) => String(x).padStart(2, '0'),
			day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(two).join(''),
			time = [now.getHours(), now.getMinutes(), now.getSeconds()].map(two).join('');
		save(`${fileName(session.name.trim() || 'molecule')}_${chosen.key}_${what}_${day}_T${time}.${type}`, text);
	}
	// the popup of the equation
	equation(r) {
		const { name, text, list } = describe(r.key, r.source, r.equation, session.meta.properties[r.key].unit),
			close = () => this.setState({ eq: false });
		return {
			name,
			text: inline(text),
			close,
			onKey: (e) => {
				if (e.key === 'Escape') close();
			},
			onOut: (e) => {
				if (e.target === e.currentTarget) close();
			},
			list: list.map((t, i) => ({
				html: math(t, true),
				copy: () => this.copy(`eq${i}`, t),
				label: this.state.done === `eq${i}` ? 'Copied' : 'Copy LaTeX'
			}))
		};
	}
	onTxt(k) {
		return (e) => {
			const text = clean(e, onlyNum),
				n = num(text),
				t = { ...this.state.view, [k]: n };
			const good = isFinite(n) && t.x0 >= 0 && t.x0 < t.x1 && t.y0 < t.y1;
			this.setState({ txt: { ...this.state.txt, [k]: text }, view: good ? t : this.state.view });
		};
	}
	plot(r, unit, k) {
		const { sc, view: v, txt } = this.state,
			y1 = this.yHi(),
			y0 = this.yLo(y1),
			ty0 = tf(y0, sc),
			ty1 = tf(y1, sc);
		const X = (T) => 70 + ((T - v.x0) / (v.x1 - v.x0)) * 500,
			Yt = (t) => 300 - ((t - ty0) / (ty1 - ty0)) * 280,
			Y = (y) => Yt(tf(y / k, sc));
		const seen = (y) => !none(y) && (sc === 'lin' || y > 0);
		const line = (ys) =>
			r.T.map((T, i) => (seen(ys[i]) ? `${cl(X(T))},${cl(Y(ys[i]))}` : ''))
				.filter(Boolean)
				.join(' ');
		let yt;
		if (sc === 'log10') {
			const lo = Math.ceil(ty0 - 1e-9),
				hi = Math.floor(ty1 + 1e-9);
			if (hi - lo >= 1) {
				const step = Math.ceil((hi - lo + 1) / 8);
				yt = [];
				for (let i = lo; i <= hi; i += step) yt.push({ t: i, l: lbl(Math.pow(10, i)) });
			} else
				yt = niceTicks(y0, y1, 4)
					.filter((x) => x > 0)
					.map((x) => ({ t: Math.log10(x), l: lbl(x) }));
		} else yt = niceTicks(ty0, ty1, 4).map((t) => ({ t, l: lbl(t) }));
		return {
			sc,
			fit: line(r.fitted),
			db: line(r.databank),
			// every fifth point of the estimated curve
			est: r.T.map((T, i) =>
				i % 5 === 0 && seen(r.estimated[i])
					? `M${cl(X(T) - 4.5)} ${cl(Y(r.estimated[i]))}a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0 -9 0`
					: ''
			).join(''),
			pin:
				r.row && seen(r.row[1])
					? { x: cl(X(r.row[0])), y: cl(Y(r.row[1])), vis: 'visible' }
					: { x: '-50', y: '-50', vis: 'hidden' },
			yt: yt.map((t) => ({ p: Yt(t.t).toFixed(1), ty: (Yt(t.t) + 4).toFixed(1), l: t.l })),
			xt: niceTicks(v.x0, v.x1, 5).map((T) => ({ p: X(T).toFixed(1), l: lbl(T) })),
			yTitle:
				sc === 'ln' ? `ln(${r.key} / ${unit})` : `${r.key} [${unit}]${sc === 'log10' ? ' - log scale' : ''}`,
			y0Label: `Y min, ${unit}`,
			y1Label: `Y max, ${unit}`,
			aria: `${PROPERTIES[r.key].name} of ${session.result.label} against temperature: molprops estimate, ${r.source} fit to it${r.databank.some(seen) ? ` and databank ${r.source} curve` : ''}`,
			tx0: txt.x0,
			tx1: txt.x1,
			ty0: txt.y0,
			ty1: txt.y1,
			onX0: this.onTxt('x0'),
			onX1: this.onTxt('x1'),
			onY0: this.onTxt('y0'),
			onY1: this.onTxt('y1'),
			setSc: (e) => this.setState({ sc: e.target.value }),
			zoomIn: () => this.zoom(0.5),
			zoomOut: () => this.zoom(2),
			onWheel: (e) => this.onWheel(e),
			onDown: (e) => this.onDown(e),
			onMove: (e) => this.onMove(e),
			onUp: () => {
				this.drag = null;
			},
			reset: () => {
				const w = window_(r, k);
				this.setState({ sc: w.sc });
				this.setView(w.view);
			}
		};
	}

	values() {
		const s = this.state,
			[unit, k] = this.unit(),
			loading = session.boot.phase !== 'ready' || !session.meta,
			ranked = this.ranked();
		const r = s.r && session.result && s.r.key === chosen.key && s.view ? s.r : null,
			waits = s.busy || (session.busy && described());
		const range = r ? `${r.T_min.toFixed(2)}–${r.T_max.toFixed(2)} K` : '',
			value = r && s.value && s.value.T === num(s.tv) ? s.value : null;
		const v = {
			...this.popup(),
			key: chosen.key,
			src: chosen.src,
			unit,
			off: loading || waits || !described() || !chosen.key,
			find: this.search(),
			srcs: ranked.map((x) => ({
				v: x.name,
				l: x.name + equationNote(x.name, x.equation, (name) => ` · ${name}`)
			})),
			byDev: !!this.order && this.order.id === `${this.serial} ${chosen.key}`,
			setSrc: (e) => this.choose({ src: e.target.value }),
			changed:
				!!r
				&& !s.error
				&& !s.bad[0]
				&& !s.bad[1]
				&& (s.tmin !== (chosen.typed[0] && r.T_min.toFixed(2))
					|| s.tmax !== (chosen.typed[1] && r.T_max.toFixed(2))),
			changedNote: 'Range changed. Press Fit to update the results.',
			noExport: loading || waits || !r,
			refit: () => this.refit(),
			msgs: s.error ? [this.message(s.error)] : [],
			shown: !!r,
			waiting: loading || (!r && !s.error) || waits,
			waitMsg: loading
				? bootText(session.boot)
				: !described()
					? 'Enter a molecule on the Molecule page first.'
					: !chosen.key
						? 'Choose a property to fit.'
						: waits
							? 'Fitting…'
							: 'No fit yet.',
			p: {
				tmin: s.tmin,
				tmax: s.tmax,
				auto:
					s.auto || ((described() && session.result && session.result.limits) || []).map((T) => T.toFixed(2)),
				onTmin: (e) => this.setState({ tmin: clean(e, onlyNum), bad: ['', s.bad[1]], error: null }),
				onTmax: (e) => this.setState({ tmax: clean(e, onlyNum), bad: [s.bad[0], ''], error: null }),
				check: () => this.checkRange(),
				lines: s.bad.map(red),
				rangeBad: s.bad
					.map((why, i) => why && `${['T min', 'T max'][i]}: ${why}`)
					.filter(Boolean)
					.concat(r && (s.bad[0] || s.bad[1]) ? ['The fit shown is unchanged.'] : [])
					.join(' '),
				tBad: !!s.tv.trim() && !!readT(s.tv).err,
				tv: s.tv,
				onTv: (e) => this.valueAt(clean(e, onlyNum)),
				fv: value && !none(value.y) ? String(Number((value.y / k).toPrecision(5))) : '—',
				fnote: !r
					? 'Shown once there is a fit.'
					: !s.tv.trim()
						? 'Enter a T in K.'
						: readT(s.tv).err
							? readT(s.tv).err
							: value && none(value.y)
								? `No value (None in Python): outside the fitted range, ${range}.`
								: `From the ${r.source}${equationNote(r.source, r.equation, (name) => ` (${name})`)} coefficients, valid ${range}.`
			}
		};
		if (!r) return v;

		// three digits below 1, as 9.76e-13 and 0.00219, to stay on one line with the unit
		const error = (x) => `${sig(x, x < 1 ? 3 : 5)} ${unit}`;
		const pyT = value && !none(value.y) ? value.T : Math.round((r.T_min + r.T_max) / 2);
		const q = `"${r.key}", "${r.source}"`,
			extra = chosen.range ? `, T_range=(${chosen.range.map(pyFloat).join(', ')})` : '';
		const names = [...Object.keys(r.parameters), ...Object.keys(r.fixed)];
		return {
			...v,
			p: { ...v.p, ...this.plot(r, unit, k) },
			title: session.result.label,
			pick: this.picked(),
			eqName: equationName(r.equation),
			eqNote: equationNote(r.source, r.equation, (name) => ` (${name})`),
			openEq: () => this.setState({ eq: true }),
			eq: s.eq && this.equation(r),
			est: r.methods.join(' / ') || '—',
			hasPin: !!r.row,
			pinT: r.row ? String(r.row[0]) : '',
			hasDb: r.databank.some((y) => !none(y)),
			coefs: names.map((n) => {
				const fixed = n in r.fixed,
					x = fixed ? r.fixed[n] : r.parameters[n],
					e = fixed ? null : r.errors[n],
					ci = fixed ? null : r.intervals[n],
					[lo, hi] = ci ? ends(ci, x) : ['', ''];
				return {
					n,
					v: isSci(x) ? sci(x) : sig(x, 7),
					e: fixed
						? 'fixed'
						: r.unused.includes(n)
							? 'unused'
							: none(e)
								? '—'
								: isSci(x) || isSci(e)
									? sci(e)
									: sig(e, 5),
					lo,
					hi,
					hasCi: !!ci,
					noCi: !ci,
					na: ci ? '' : 'na'
				};
			}),
			coefNote: `Named as the columns of the ${r.source} table.${Object.keys(r.fixed).length ? ' Fixed: taken from the data table, not fitted.' : ''}${r.unused.length ? ' Unused: these terms are not needed.' : ''}${r.uncertainty ? ` No error: ${r.uncertainty}.` : ''}`,
			stats: [
				['R^2', sig(r.R2, 6), 'adj. R^2', sig(r.adj_R2, 6)],
				['RMSE', error(r.RMSE / k), 'MAE', error(r.MAE / k)],
				['AAD', pct(r.AAD, 3), 'max|dev|', pct(r.max_dev, 3)],
				['AIC', fixed2(r.AIC), 'BIC', fixed2(r.BIC)],
				['points', r.n_points, 'params', r.n_parameters],
				['dof', r.dof, 'converged', r.converged ? 'yes' : 'no']
			].map(([a, b, c, d]) => ({ a, b: String(b), c, d: String(d) })),
			cmp: ranked.map(({ name, equation, q: x }) => {
				const kind = !x ? '' : x.error ? x.error[0] : 'FitWarning',
					text = !x
						? ''
						: x.error
							? x.error[1]
							: x.notes.length
								? `${name} fit of '${r.key}': ${x.notes.join('; ')}`
								: '';
				return {
					s: name,
					eq: equationName(equation),
					dev: x && !x.error ? pct(x.max_dev, 2) : '—',
					wait: !x,
					ok: !!x && !text,
					warn: !!text,
					kind,
					cls: name === r.source ? 'is-sel' : '',
					open: () => this.setState({ msg: [kind, text], copied: false })
				};
			}),
			copyDict: () =>
				this.copy(
					'dict',
					dict([
						...Object.entries(r.parameters),
						['Tmin', r.T_min],
						['Tmax', r.T_max],
						['max_dev', r.max_dev]
					])
				),
			dictLabel: s.done === 'dict' ? 'Copied' : 'Copy as dict',
			copyStats: () => this.copy('stats', dict(STATS.map((n) => [n, r[n]]))),
			statsLabel: s.done === 'stats' ? 'Copied' : 'Copy as dict',
			plotCsv: () => this.saveAs('plot', 'csv', csvOf(r, unit, k, r.row)),
			statsJson: () => this.saveAs('stat', 'json', jsonOf(r)),
			lines: [
				...pythonLines(),
				'',
				`c = m.fit.get_coefficients(${q}${extra})`,
				`m.fit.print_results(${q}${extra})`,
				`m.fit.calc(${q}, T=${pyFloat(pyT)}${extra})`,
				'# returns (value in SI units, source)'
			]
		};
	}
	render() {
		return page(this.values());
	}
}

const page = (v) => html`
	<main style="flex: 1 0 auto; width: 100%; max-width: var(--page-max); margin: 0 auto; padding: 28px 32px 40px;
		display: flex; flex-wrap: wrap; gap: 24px; align-items: flex-start; box-sizing: border-box">
		<div style="flex: 0 0 329px; min-width: 0; display: flex; flex-direction: column; gap: 20px">
			<section class="card" style="display: flex; flex-direction: column; gap: 14px">
				<h1 class="h-lg">Fit a correlation</h1>
				<p class="note">
					Fits the coefficients of a databank correlation to the estimated curve, held through the row's own Est Data at its T, so a compound without data gets a row in the same form as the <span class="mono">chemicals</span> tables.
				</p>
				<div
					onfocusout=${v.find.onOut}
					style="position: relative; display: flex; flex-direction: column; gap: 6px"
				>
					<label for="prop" style="font-size: 13px; font-weight: 600; color: #4A5168">Property</label>
					<input
						id="prop" role="combobox" aria-expanded=${String(v.find.open)} aria-controls="prop-list"
						value=${v.find.text} onFocus=${v.find.onFocus} onInput=${v.find.onInput}
						onKeyDown=${v.find.onKey} placeholder="Search by name or key, e.g. P_sat" autocomplete="off"
						spellcheck="false"
						style="min-height: 44px; padding: 0 10px; border: 1px solid #B8C0D6; border-radius: 8px;
							box-sizing: border-box; font: inherit; font-size: 14px"
					/>
					${v.find.open && !v.find.why && html`
						<select
							id="prop-list" size=${Math.max(2, v.find.hits.length)} tabindex="-1"
							aria-label="Properties to fit" value="" onChange=${v.find.onPick}
							style="position: absolute; top: 100%; left: 0; right: 0; z-index: 10; margin-top: 4px;
								height: 148px; min-height: 40px; max-height: max-content; resize: vertical;
								padding: 4px; border: 1px solid #B8C0D6; border-radius: 8px;
								box-shadow: 0 8px 24px rgba(20, 26, 46, 0.16); font: inherit; font-size: 14px;
								background: #FFFFFF"
						>
							<option value="" hidden></option>
							${v.find.hits.map((o) => html`<option value=${o.v} style="padding: 4px 6px">${o.l}</option>`)}
						</select>
					`}
					${v.find.why && html`<span role="alert" class="hint" style="color: #B3261E">${v.find.why}</span>`}
				</div>
				<div style="display: flex; flex-direction: column; gap: 6px">
					<label for="src" style="font-size: 13px; font-weight: 600; color: #4A5168">Source equation</label>
					<select
						id="src" value=${v.src} disabled=${!v.srcs.length} onChange=${v.setSrc}
						style="min-height: 44px; padding: 0 10px; border: 1px solid #B8C0D6; border-radius: 8px;
							font: inherit; font-size: 14px; background: #FFFFFF"
					>
						<option value="" hidden></option>
						${v.srcs.map((o) => html`<option key=${o.v} value=${o.v}>${o.l}</option>`)}
					</select>
					${v.srcs.length > 1 && html`
						<span class="hint" style=${v.byDev ? '' : 'visibility: hidden'}>
							In increasing order of max|dev|.
						</span>
					`}
				</div>
				<fieldset style="border: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px">
					<legend style="font-size: 13px; font-weight: 600; color: #4A5168; margin-bottom: 6px">
						Temperature range [K]
					</legend>
					<div style="display: flex; gap: 8px; align-items: center">
						<input
							name="fit-tmin" aria-label="T min, K" inputmode="decimal" placeholder=${v.p.auto[0] || ''}
							value=${v.p.tmin} onInput=${v.p.onTmin} onBlur=${v.p.check}
							style="width: 100%; text-align: right; min-height: 44px; padding: 0 10px;
								border: 1px solid ${v.p.lines[0]}; border-radius: 8px;
								font-family: 'IBM Plex Mono', monospace; font-size: 14px; box-sizing: border-box"
						/>
						<span aria-hidden="true" style="color: #4A5168">–</span>
						<input
							name="fit-tmax" aria-label="T max, K" inputmode="decimal" placeholder=${v.p.auto[1] || ''}
							value=${v.p.tmax} onInput=${v.p.onTmax} onBlur=${v.p.check}
							style="width: 100%; text-align: right; min-height: 44px; padding: 0 10px;
								border: 1px solid ${v.p.lines[1]}; border-radius: 8px;
								font-family: 'IBM Plex Mono', monospace; font-size: 14px; box-sizing: border-box"
						/>
					</div>
					<span class="hint">
						Default: max(T_m, 0.4 T_c) to 0.98 T_c, within the source's validity, widened to the row's T.
					</span>
					${v.p.rangeBad && html`<span role="alert" class="hint" style="color: #B3261E">${v.p.rangeBad}</span>`}
				</fieldset>
				${v.changed && html`<p class="note" role="status" style="color: #7A4B00">${v.changedNote}</p>`}
				<button type="button" class="btn btn-primary" disabled=${v.off} onClick=${v.refit}>Fit</button>
			</section>
			<section class="card" style="display: flex; flex-direction: column; gap: 14px">
				<h2 class="h-md">Fitted value at T</h2>
				<div style="display: flex; gap: 8px; align-items: center">
					<label for="fit-tq" style="flex: 1; font-family: 'IBM Plex Mono', monospace; font-size: 14px">
						T [K]
					</label>
					<input
						id="fit-tq" inputmode="decimal" value=${v.p.tv} onInput=${v.p.onTv}
						style="width: 110px; min-height: 44px; padding: 0 10px; border: 1px solid ${red(v.p.tBad)};
							border-radius: 8px; font-family: 'IBM Plex Mono', monospace; font-size: 14px;
							text-align: right; box-sizing: border-box"
					/>
				</div>
				<div style="display: flex; gap: 8px; align-items: center">
					<span style="flex: 1; font-family: 'IBM Plex Mono', monospace; font-size: 14px">
						${v.key ? `${v.key} [${v.unit}]` : 'Value'}
					</span>
					<output
						for="fit-tq"
						style="width: 110px; min-height: 44px; padding: 0 10px; display: flex; align-items: center;
							justify-content: flex-end; border-radius: 8px; background: #E8ECF8; color: #001A73;
							font-family: 'IBM Plex Mono', monospace; font-size: 14px; font-weight: 600;
							box-sizing: border-box"
					>
						${v.p.fv}
					</output>
				</div>
				<span class="hint" style=${v.p.tBad ? 'color: #B3261E' : ''}>${v.p.fnote}</span>
			</section>
			<section class="card" style="display: flex; flex-direction: column; gap: 14px">
				<h2 class="h-md">Export fit</h2>
				<p class="note">
					Save the curves of the plot, in the units on screen, as a CSV for a spreadsheet, or the coefficients and statistics, in SI units, as JSON for Python.
				</p>
				<div style="display: flex; gap: 10px; flex-wrap: wrap">
					<button
						type="button" class="btn btn-secondary btn-sm" style="flex: 1 1 140px; white-space: nowrap"
						disabled=${v.noExport} onClick=${v.plotCsv}
					>
						${icon('download')}
						<span>Export plot data as CSV</span>
					</button>
					<button
						type="button" class="btn btn-secondary btn-sm" style="flex: 1 1 140px; white-space: nowrap"
						disabled=${v.noExport} onClick=${v.statsJson}
					>
						${icon('json')}
						<span>Export fit statistics as JSON</span>
					</button>
				</div>
			</section>
		</div>
		<section
			aria-labelledby="fr-h"
			style="flex: 999 1 640px; min-width: 0; display: flex; flex-direction: column; gap: 20px"
		>
			${v.msgs.map(messageBox)}
			${v.waiting && html`<${Status}>${v.waitMsg}</${Status}>`}
			${v.shown && result(v)}
		</section>
	</main>
	${v.eq && equation(v.eq)}
	${messagePopup(v)}
`;

const focus = (el) => el && el.focus();
const equation = (q) => html`
	<div
		role="dialog" aria-modal="true" aria-labelledby="eq-h" tabindex="-1" ref=${focus} onKeyDown=${q.onKey}
		onClick=${q.onOut}
		style="position: fixed; inset: 0; z-index: 60; display: flex; align-items: center; justify-content: center;
			padding: 32px; outline: none; background: rgba(20, 26, 46, 0.45)"
	>
		<div style="width: 100%; max-width: 760px; max-height: 100%; overflow-y: auto; background: #FFFFFF;
			border: 1px solid #D6DBE8; border-radius: 12px; padding: 20px 24px; display: flex; flex-direction: column;
			gap: 16px; box-sizing: border-box">
			<div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
				<h2 id="eq-h" class="h-md">${q.name}</h2>
				<button type="button" onClick=${q.close} aria-label="Close" class="btn btn-secondary btn-icon">
					${icon('close', 18)}
				</button>
			</div>
			<p
				style="margin: 0; font-size: 14px; line-height: 1.6; color: #4A5168"
				dangerouslySetInnerHTML=${{ __html: q.text }}
			></p>
			${q.list.map((e, i) => html`
				${i === 1 && html`<p style="margin: 0; font-size: 13px; font-weight: 600; color: #4A5168">Parameters:</p>`}
				<div class="eq-row">
					<div class="eq-tex" dangerouslySetInnerHTML=${{ __html: e.html }}></div>
					<button type="button" onClick=${e.copy} class="btn btn-secondary btn-sm btn-compact">
						${icon('copy')}
						${e.label}
					</button>
				</div>
			`)}
		</div>
	</div>
`;

const result = (v) => html`
	${v.pick.method && html`
		<${Status}>
			<span>
				Fitted to the <span class="mono">${v.pick.method}</span> estimate, chosen on the Molecule page. The molprops default is <span class="mono">${v.pick.first}</span>: the Python code fits that one.
			</span>
		<//>
	`}
	<div class="card" style="padding: 20px 24px; display: flex; flex-direction: column; gap: 12px">
		<div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
			<h2 id="fr-h" class="h-lg">${v.title} · <span class="mono">${v.key}</span> · ${v.src}${v.eqNote}</h2>
			<button
				type="button" onClick=${v.openEq} class="btn btn-soft btn-sm btn-compact"
				style="white-space: nowrap; flex: none"
			>
				See equation
			</button>
		</div>
		<div style="display: flex; flex-wrap: wrap; gap: 12px 18px; align-items: flex-end; border-top: 1px solid #D6DBE8;
			padding-top: 12px">
			<div style="display: flex; flex-direction: column; gap: 4px">
				<label for="ysc" style="font-size: 12px; font-weight: 600; color: #4A5168">Y axis scale</label>
				<select
					id="ysc" value=${v.p.sc} onChange=${v.p.setSc}
					style="min-height: 34px; padding: 0 10px; border: 1px solid #B8C0D6; border-radius: 8px;
						font: inherit; font-size: 14px; background: #FFFFFF"
				>
					<option value="lin">Linear</option>
					<option value="log10">Log, base 10</option>
					<option value="ln">Natural log (ln)</option>
				</select>
			</div>
			<div style="display: flex; align-items: flex-end; gap: 12px">
				<fieldset class="fld">
					<legend>X min [K]</legend>
					<input
						name="plot-x0" aria-label="X min, K" inputmode="decimal" value=${v.p.tx0} onInput=${v.p.onX0}
						class="in-sm" style="width: 80px"
					/>
				</fieldset>
				<span aria-hidden="true" style="display: flex; align-items: center; height: 34px; color: #4A5168">
					–
				</span>
				<fieldset class="fld">
					<legend>X max [K]</legend>
					<input
						name="plot-x1" aria-label="X max, K" inputmode="decimal" value=${v.p.tx1} onInput=${v.p.onX1}
						class="in-sm" style="width: 80px"
					/>
				</fieldset>
			</div>
			<div style="display: flex; align-items: flex-end; gap: 12px">
				<fieldset class="fld">
					<legend>Y min</legend>
					<input
						name="plot-y0" aria-label=${v.p.y0Label} value=${v.p.ty0} onInput=${v.p.onY0} class="in-sm"
						style="width: 90px"
					/>
				</fieldset>
				<span aria-hidden="true" style="display: flex; align-items: center; height: 34px; color: #4A5168">
					–
				</span>
				<fieldset class="fld">
					<legend>Y max</legend>
					<input
						name="plot-y1" aria-label=${v.p.y1Label} value=${v.p.ty1} onInput=${v.p.onY1} class="in-sm"
						style="width: 90px"
					/>
				</fieldset>
			</div>
			<div style="margin-left: auto; display: flex; gap: 6px">
				<button
					type="button" aria-label="Zoom in" title="Zoom in" onClick=${v.p.zoomIn}
					class="btn btn-secondary btn-icon btn-compact"
				>
					<svg
						aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
						stroke-width="2" stroke-linecap="round"
					>
						<circle cx="10.5" cy="10.5" r="6.5"></circle>
						<path d="m20 20-4.5-4.5M10.5 7.5v6M7.5 10.5h6"></path>
					</svg>
				</button>
				<button
					type="button" aria-label="Zoom out" title="Zoom out" onClick=${v.p.zoomOut}
					class="btn btn-secondary btn-icon btn-compact"
				>
					<svg
						aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
						stroke-width="2" stroke-linecap="round"
					>
						<circle cx="10.5" cy="10.5" r="6.5"></circle>
						<path d="m20 20-4.5-4.5M7.5 10.5h6"></path>
					</svg>
				</button>
				<button type="button" onClick=${v.p.reset} class="btn btn-secondary btn-sm btn-compact">
					<svg
						aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
						stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
					>
						<path d="M3 12a9 9 0 1 0 3-6.7L3 8"></path>
						<path d="M3 3v5h5"></path>
					</svg>
					Reset
				</button>
			</div>
		</div>
		<svg
			role="img" aria-label=${v.p.aria} viewBox="0 0 600 340"
			style="user-select: none; width: 100%; height: auto; max-height: 400px"
		>
			<defs><clipPath id="fit-plot-clip"><rect x="70" y="20" width="500" height="280"></rect></clipPath></defs>
			<g stroke="#E7EAF2" stroke-width="1" aria-hidden="true">
				${v.p.yt.map((t) => html`<line x1="70" x2="570" y1=${t.p} y2=${t.p}></line>`)}
			</g>
			<rect x="70" y="20" width="500" height="280" fill="none" stroke="#D6DBE8" aria-hidden="true"></rect>
			<g font-family="IBM Plex Mono, monospace" font-size="12" fill="#4A5168" aria-hidden="true">
				${v.p.yt.map((t) => html`<text x="60" y=${t.ty} text-anchor="end">${t.l}</text>`)}
				${v.p.xt.map((t) => html`<text x=${t.p} y="320" text-anchor="middle">${t.l}</text>`)}
				<text x="320" y="338" text-anchor="middle">T [K]</text>
				<text x="14" y="160" text-anchor="middle" transform="rotate(-90 14 160)">${v.p.yTitle}</text>
			</g>
			<g clip-path="url(#fit-plot-clip)" aria-hidden="true">
				<polyline points=${v.p.db} fill="none" stroke="#7F8AA8" stroke-width="2" stroke-dasharray="6 5"></polyline>
				<polyline points=${v.p.fit} fill="none" stroke="#0027A4" stroke-width="2.5"></polyline>
				<path d=${v.p.est} fill="#0027A4" stroke="#0027A4" stroke-width="1.5"></path>
				<circle
					cx=${v.p.pin.x} cy=${v.p.pin.y} visibility=${v.p.pin.vis} r="5" fill="#FFFFFF" stroke="#D2691E"
					stroke-width="2"
				></circle>
			</g>
			<rect
				class="plot-area" x="70" y="20" width="500" height="280" fill="transparent" aria-hidden="true"
				onWheel=${v.p.onWheel} onPointerDown=${v.p.onDown} onPointerMove=${v.p.onMove} onPointerUp=${v.p.onUp}
				onPointerCancel=${v.p.onUp}
			></rect>
		</svg>
		<div style="display: flex; gap: 18px; flex-wrap: wrap; justify-content: center; font-size: 13px; color: #4A5168">
			<span style="display: flex; align-items: center; gap: 6px">
				<svg aria-hidden="true" width="14" height="14">
					<circle cx="7" cy="7" r="4.5" fill="#0027A4" stroke="#0027A4" stroke-width="1.5"></circle>
				</svg>
				<span>Estimate (${v.est})</span>
			</span>
			${v.hasPin && html`
				<span style="display: flex; align-items: center; gap: 6px">
					<svg aria-hidden="true" width="14" height="14">
						<circle cx="7" cy="7" r="5" fill="#FFFFFF" stroke="#D2691E" stroke-width="2"></circle>
					</svg>
					<span>Table Est Data at ${v.pinT} K</span>
				</span>
			`}
			<span style="display: flex; align-items: center; gap: 6px">
				<svg aria-hidden="true" width="22" height="14">
					<line x1="0" y1="7" x2="22" y2="7" stroke="#0027A4" stroke-width="2.5"></line>
				</svg>
				<span>${v.src} fitted to estimate</span>
			</span>
			${v.hasDb && html`
				<span style="display: flex; align-items: center; gap: 6px">
					<svg aria-hidden="true" width="22" height="14">
						<line x1="0" y1="7" x2="22" y2="7" stroke="#7F8AA8" stroke-width="2" stroke-dasharray="5 4"></line>
					</svg>
					<span>Databank ${v.src}</span>
				</span>
			`}
		</div>
	</div>
	<div class="quad">
		<div>
			<div class="quad-h">
				<h3 class="h-md">Coefficients</h3>
				<div style="display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px">
					<button type="button" class="btn btn-secondary btn-sm" onClick=${v.copyDict}>${v.dictLabel}</button>
				</div>
			</div>
			<table class="t stat">
				<thead>
					<tr>
						<th scope="col" style="width: 19%; text-align: left">Column</th>
						<th scope="col" style="width: 21%; text-align: right">Value</th>
						<th scope="col" style="width: 20%; text-align: right">Std error</th>
						<th scope="col" style="width: 40%; text-align: center">95% interval</th>
					</tr>
				</thead>
				<tbody>
					${v.coefs.map((c) => html`
						<tr>
							<th scope="row" class="m-th">${c.n}</th>
							<td class="m-num">${c.v}</td>
							<td class="m-num"><span class=${c.na}>${c.e}</span></td>
							<td class="m-num" style="text-align: center">
								${c.hasCi && html`
									<span style="display: flex; white-space: nowrap">
										<span>[</span>
										<span style="flex: 1 1 0; text-align: right">${c.lo}</span>
										<span style="padding: 0 4px">,</span>
										<span style="flex: 1 1 0; text-align: left">${c.hi}</span>
										<span>]</span>
									</span>
								`}
								${c.noCi && html`<span class="na">—</span>`}
							</td>
						</tr>
					`)}
				</tbody>
			</table>
			<span class="hint">${v.coefNote}</span>
		</div>
		<div>
			<div class="quad-h">
				<h3 class="h-md">Statistics</h3>
				<button type="button" class="btn btn-secondary btn-sm" onClick=${v.copyStats}>${v.statsLabel}</button>
			</div>
			<table class="t stat auto">
				<thead>
					<tr>
						<th scope="col" style="text-align: left">Stat</th>
						<th scope="col" style="text-align: right">Value</th>
						<th scope="col" style="text-align: left">Stat</th>
						<th scope="col" style="text-align: right">Value</th>
					</tr>
				</thead>
				<tbody>
					${v.stats.map((q) => html`
						<tr>
							<th scope="row" class="m-th">${q.a}</th>
							<td class="m-num">${q.b}</td>
							<th scope="row" class="m-th">${q.c}</th>
							<td class="m-num">${q.d}</td>
						</tr>
					`)}
				</tbody>
			</table>
			<span class="hint">
				How well ${v.eqName} follows the estimate, not how accurate the estimate is. AIC and BIC are on SI values.
			</span>
		</div>
		<div
			class="card fill"
			style="align-self: stretch; min-width: 0; box-sizing: border-box; display: flex; flex-direction: column;
				gap: 12px"
		>
			<${Code} lines=${v.lines}><h3 class="h-md">Python code</h3><//>
		</div>
		<div
			class="card"
			style="align-self: start; min-width: 0; box-sizing: border-box; display: flex; flex-direction: column;
				gap: 12px"
		>
			<h3 class="h-md">Source comparison</h3>
			<table class="t stat cmp">
				<thead>
					<tr>
						<th scope="col" style="text-align: left">Source</th>
						<th scope="col" style="text-align: left">Equation</th>
						<th scope="col" style="text-align: right">max|dev|</th>
						<th scope="col" style="text-align: left">Status</th>
					</tr>
				</thead>
				<tbody>
					${v.cmp.map((c) => html`
						<tr class=${c.cls}>
							<th scope="row" class="m-th">${c.s}</th>
							<td>${c.eq}</td>
							<td class="m-num">${c.dev}</td>
							<td>
								${c.ok && html`<span class="badge badge-ok">OK</span>`}
								${c.warn && html`
									<button type="button" class="badge badge-warn tip" onClick=${c.open}>
										${c.kind}
									</button>
								`}
								${c.wait && html`<span class="na">fitting…</span>`}
							</td>
						</tr>
					`)}
				</tbody>
			</table>
		</div>
	</div>
`;
